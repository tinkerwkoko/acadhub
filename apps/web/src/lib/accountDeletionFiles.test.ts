import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  POD_FILE_SOURCES,
  removePodFilesForAccount,
  type PodFileRecord,
  type PodFileStore
} from '../../../../supabase/functions/_shared/podFileCleanup';
import worker from '../../worker/index';

const SECRET = 'test-signing-secret-with-at-least-32-chars';
const POD_ID = '11111111-1111-4111-8111-111111111111';

function makeFiles(count: number): PodFileRecord[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `file-${i}`,
    // Alternate shared files and chat voice notes, which use different key layouts.
    storageObjectKey:
      i % 2 === 0
        ? `pods/${POD_ID}/22222222-2222-4222-8222-${String(i).padStart(12, '0')}.pdf`
        : `pods/${POD_ID}/messages/22222222-2222-4222-8222-${String(i).padStart(12, '0')}.webm`
  }));
}

function makeStore(rows: PodFileRecord[], batchSize = 100): PodFileStore {
  return {
    listRemaining: async () => rows.slice(0, batchSize),
    deleteRecords: async (ids) => {
      for (const id of ids) rows.splice(rows.findIndex((r) => r.id === id), 1);
    }
  };
}

/** Routes requests to the real Cloudflare Worker with an in-memory bucket. */
function makeWorkerFetch(objects: Set<string>, secret = SECRET): typeof fetch {
  const env = {
    ASSETS: { fetch: async () => new Response('<html></html>') },
    MEDIA_BUCKET: {
      get: async () => null,
      put: async () => undefined,
      delete: async (key: string) => void objects.delete(key)
    },
    R2_MEDIA_SIGNING_SECRET: secret
  };
  return (input, init) => worker.fetch(new Request(String(input), init), env);
}

const baseUrl = 'https://staging.acadhub.study/';

describe('account deletion removes private pod files', () => {
  it('deletes every object and row across batches using signatures the Worker accepts', async () => {
    const rows = makeFiles(23);
    const objects = new Set([...rows.map((r) => r.storageObjectKey), 'pods/other/keep.pdf']);

    const removed = await removePodFilesForAccount(makeStore(rows, 10), {
      baseUrl,
      signingSecret: SECRET,
      fetchImpl: makeWorkerFetch(objects)
    });

    expect(removed).toBe(23);
    expect(rows).toHaveLength(0);
    expect([...objects]).toEqual(['pods/other/keep.pdf']);
  });

  it('fails and keeps the rows when storage rejects the delete', async () => {
    const rows = makeFiles(2);
    const objects = new Set(rows.map((r) => r.storageObjectKey));

    await expect(
      removePodFilesForAccount(makeStore(rows), {
        baseUrl,
        signingSecret: SECRET,
        fetchImpl: makeWorkerFetch(objects, 'a-different-secret-with-at-least-32-chars')
      })
    ).rejects.toThrow('HTTP 403');
    expect(rows).toHaveLength(2);
    expect(objects.size).toBe(2);
  });

  it('does not treat an unrelated HTTP 200 page as a successful delete', async () => {
    const rows = makeFiles(1);
    await expect(
      removePodFilesForAccount(makeStore(rows), {
        baseUrl,
        signingSecret: SECRET,
        fetchImpl: async () => new Response('<html></html>', { status: 200 })
      })
    ).rejects.toThrow();
    expect(rows).toHaveLength(1);
  });

  it('requires storage configuration only when there are files to remove', async () => {
    await expect(removePodFilesForAccount(makeStore([]), null)).resolves.toBe(0);
    await expect(removePodFilesForAccount(makeStore(makeFiles(1)), null)).rejects.toThrow('not configured');
  });

  it('stops instead of looping when rows are not removed', async () => {
    const files = makeFiles(1);
    const deleteRecords = vi.fn(async () => undefined);
    await expect(
      removePodFilesForAccount(
        { listRemaining: async () => files, deleteRecords },
        { baseUrl, signingSecret: SECRET, fetchImpl: makeWorkerFetch(new Set()) }
      )
    ).rejects.toThrow('not removed');
    expect(deleteRecords).toHaveBeenCalledTimes(1);
  });

  it('removes files before deleting the auth user, including files in pods the user created', () => {
    const source = readFileSync(
      resolve(process.cwd(), '../../supabase/functions/delete-account/index.ts'),
      'utf8'
    );
    expect(source.indexOf('await removePodFilesForAccount(')).toBeGreaterThan(-1);
    expect(source.indexOf('await removePodFilesForAccount(')).toBeLessThan(
      source.indexOf('auth.admin.deleteUser(')
    );
    expect(source).toContain('of POD_FILE_SOURCES');
  });

  it('covers every table that stores private object keys for pods', () => {
    const migrationsDir = resolve(process.cwd(), '../../supabase/migrations');
    const sql = readdirSync(migrationsDir)
      .map((name) => readFileSync(resolve(migrationsDir, name), 'utf8'))
      .join('\n');
    const tables = [...sql.matchAll(/create table (?:if not exists )?public\.(\w+) \(([\s\S]*?)\n\);/g)]
      .filter(([, , body]) => body?.includes('storage_object_key'))
      .map(([, name]) => name);

    expect(tables.length).toBeGreaterThan(0);
    expect([...new Set(POD_FILE_SOURCES.map((s) => s.table))].sort()).toEqual([...tables].sort());
  });
});
