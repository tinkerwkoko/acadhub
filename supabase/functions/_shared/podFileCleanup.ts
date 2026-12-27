// Removes a departing user's pod uploads from private R2 before their account is deleted.
//
// Deleting the auth user cascades through the tables below, which would discard the only record
// of the R2 object keys. Every object whose row is about to cascade must be removed first:
// anything the user uploaded, and everything in pods the user created.

export const POD_FILE_SOURCES = [
  { table: 'pod_shared_files', userColumn: 'uploaded_by' },
  { table: 'pod_shared_files', userColumn: 'course_pods.created_by' },
  { table: 'chat_message_attachments', userColumn: 'uploader_id' },
  { table: 'chat_message_attachments', userColumn: 'course_pods.created_by' }
] as const;

export interface PodFileRecord {
  id: string;
  storageObjectKey: string;
}

export interface PodFileStore {
  /** Returns one batch of remaining files that would cascade with this account. */
  listRemaining(): Promise<PodFileRecord[]>;
  deleteRecords(ids: string[]): Promise<void>;
}

export interface MediaDeleteConfig {
  baseUrl: string;
  signingSecret: string;
  fetchImpl?: typeof fetch;
}

const DELETE_CONCURRENCY = 5;
const SIGNATURE_TTL_SECONDS = 120;

export class PodFileCleanupError extends Error {}

async function signPayload(secret: string, payload: string): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(payload));
  return Array.from(new Uint8Array(signature))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/** Deletes one private object through the Cloudflare Worker. R2 deletes are idempotent. */
async function deletePodObject(objectKey: string, config: MediaDeleteConfig): Promise<void> {
  const exp = Math.floor(Date.now() / 1000) + SIGNATURE_TTL_SECONDS;
  const token = await signPayload(config.signingSecret, `DELETE:${objectKey}:${exp}`);
  const url = `${config.baseUrl.replace(/\/+$/, '')}/api/media/${encodeURIComponent(objectKey)}?exp=${exp}&token=${token}`;

  const response = await (config.fetchImpl ?? fetch)(url, { method: 'DELETE' });
  // Require the Worker's own confirmation so an unrelated 200 page never counts as deleted.
  const result = (await response.json().catch(() => null)) as { deleted?: boolean } | null;
  if (!response.ok || result?.deleted !== true) {
    throw new PodFileCleanupError(`Private storage delete failed with HTTP ${response.status}`);
  }
}

/**
 * Deletes objects, then their rows, batch by batch until none remain. Throws on any failure so
 * the caller keeps the account (and the remaining object keys) and the student can retry.
 */
export async function removePodFilesForAccount(
  store: PodFileStore,
  config: MediaDeleteConfig | null
): Promise<number> {
  let removed = 0;
  let previousBatch = '';

  for (;;) {
    const files = await store.listRemaining();
    if (files.length === 0) return removed;
    if (!config) {
      throw new PodFileCleanupError('Private media storage is not configured');
    }

    const batch = files.map((file) => file.id).sort().join(',');
    if (batch === previousBatch) {
      throw new PodFileCleanupError('Pod file records were not removed');
    }
    previousBatch = batch;

    for (let i = 0; i < files.length; i += DELETE_CONCURRENCY) {
      const chunk = files.slice(i, i + DELETE_CONCURRENCY);
      await Promise.all(chunk.map((file) => deletePodObject(file.storageObjectKey, config)));
      await store.deleteRecords(chunk.map((file) => file.id));
      removed += chunk.length;
    }
  }
}
