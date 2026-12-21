import type { PodFileAccessResponse } from '../../lib/apiClient';

export const ALLOWED_POD_FILE_EXTENSIONS = ['pdf', 'png', 'jpg', 'jpeg', 'webp', 'txt'] as const;
export type AllowedPodFileExtension = (typeof ALLOWED_POD_FILE_EXTENSIONS)[number];

export type PodFileViewerKind = 'pdf' | 'image' | 'text' | 'unsupported';

export type PodFileViewErrorCode =
  | 'ACCESS_REVOKED'
  | 'SIGNED_URL_EXPIRED'
  | 'NOT_FOUND'
  | 'UNAVAILABLE'
  | 'LOAD_FAILED';

export class PodFileAccessError extends Error {
  readonly code: PodFileViewErrorCode;

  constructor(code: PodFileViewErrorCode, message: string) {
    super(message);
    this.name = 'PodFileAccessError';
    this.code = code;
  }
}

export function buildPodOfflinePrefix(podId: string): string {
  return `pod-file:${podId}:`;
}

export function buildPodOfflineMaterialId(podId: string, fileId: string): string {
  return `${buildPodOfflinePrefix(podId)}${fileId}`;
}

export function shouldEnablePodFileUploads(params: {
  canPostToPod: boolean;
  uploadConfigured: boolean;
}): boolean {
  return params.canPostToPod && params.uploadConfigured;
}

export type PodViewerEscapeAction = 'exit_fullscreen' | 'close_viewer';

/**
 * Resolves the Escape-key action for the in-app pod file viewer:
 * exits full-screen mode first while keeping the document open, or closes
 * the viewer when already in the normal modal layout.
 */
export function resolvePodViewerEscapeAction(isFullScreen: boolean): PodViewerEscapeAction {
  return isFullScreen ? 'exit_fullscreen' : 'close_viewer';
}

export function classifyPodFileViewerKind(mimeType: string): PodFileViewerKind {
  const normalized = mimeType.trim().toLowerCase();
  if (normalized === 'application/pdf' || normalized.includes('application/pdf')) {
    return 'pdf';
  }
  if (
    normalized === 'image/png' ||
    normalized === 'image/jpeg' ||
    normalized === 'image/webp'
  ) {
    return 'image';
  }
  if (normalized === 'text/plain' || normalized.startsWith('text/plain;')) {
    return 'text';
  }
  return 'unsupported';
}

export function formatPodFileTypeLabel(mimeType: string): string {
  const kind = classifyPodFileViewerKind(mimeType);
  if (kind === 'pdf') return 'PDF';
  if (kind === 'text') return 'TXT';
  if (kind === 'image') {
    const sub = mimeType.toLowerCase().split('/')[1]?.split(';')[0]?.toUpperCase();
    return sub === 'JPEG' ? 'JPG' : sub || 'Image';
  }
  return 'File';
}

function extractFileExtension(filename: string): string {
  const trimmed = filename.trim();
  const dot = trimmed.lastIndexOf('.');
  if (dot <= 0 || dot === trimmed.length - 1) return '';
  return trimmed.slice(dot + 1).toLowerCase();
}

export function validateSelectedPodFile(
  file: { name: string; size: number },
  maxBytes: number
):
  | { ok: true; extension: AllowedPodFileExtension; defaultTitle: string }
  | { ok: false; error: string } {
  if (file.size <= 0) {
    return { ok: false, error: 'The selected file is empty. Please choose another file.' };
  }
  if (file.size > maxBytes) {
    const maxMb = (maxBytes / (1024 * 1024)).toFixed(0);
    return {
      ok: false,
      error: `This file exceeds the ${maxMb} MB pod upload limit. Choose a smaller file and retry.`
    };
  }

  const ext = extractFileExtension(file.name);
  if (!(ALLOWED_POD_FILE_EXTENSIONS as readonly string[]).includes(ext)) {
    return {
      ok: false,
      error: 'Unsupported file type. Upload a PDF, PNG, JPEG, WebP, or plain text (.txt) file.'
    };
  }

  const baseName = file.name.replace(/\.[^.]+$/, '').trim() || file.name.trim();
  return {
    ok: true,
    extension: ext as AllowedPodFileExtension,
    defaultTitle: baseName.slice(0, 140)
  };
}

export interface LoadedPodFileContent {
  kind: PodFileViewerKind;
  blob: Blob;
  textContent: string | null;
  filename: string;
  mimeType: string;
  fileSizeBytes: number;
}

/**
 * Fetches an authenticated, short-lived pod file into memory for in-app viewing.
 * Never persists or exposes a public/permanent URL; classifies 401/403 as revoked
 * pod membership so the UI can close the viewer cleanly.
 */
export async function fetchAuthenticatedPodFileContent(params: {
  requestAccessUrl: () => Promise<PodFileAccessResponse>;
  fetchImpl?: typeof fetch;
  now?: Date;
}): Promise<LoadedPodFileContent> {
  const fetchFn = params.fetchImpl ?? globalThis.fetch.bind(globalThis);
  const now = params.now ?? new Date();

  let access: PodFileAccessResponse;
  try {
    access = await params.requestAccessUrl();
  } catch (err) {
    const status =
      typeof err === 'object' && err !== null && 'statusCode' in err
        ? Number((err as { statusCode?: unknown }).statusCode)
        : 0;
    const message = err instanceof Error && err.message ? err.message : '';
    if (status === 401 || status === 403) {
      throw new PodFileAccessError(
        'ACCESS_REVOKED',
        message || 'Only current members of this Course Pod can view this file.'
      );
    }
    if (status === 404) {
      throw new PodFileAccessError(
        'NOT_FOUND',
        message || 'This file is no longer available in this pod.'
      );
    }
    if (status === 503) {
      throw new PodFileAccessError(
        'UNAVAILABLE',
        message || 'Private file storage is temporarily unavailable. Please try again shortly.'
      );
    }
    throw new PodFileAccessError(
      'LOAD_FAILED',
      message || 'Unable to authorize access to this file. Please retry.'
    );
  }

  const expMs = Date.parse(access.expiresAt);
  if (!access.url || !Number.isFinite(expMs) || expMs <= now.getTime()) {
    throw new PodFileAccessError(
      'SIGNED_URL_EXPIRED',
      'Your temporary viewing link expired. Please reopen the file.'
    );
  }

  let response: Response;
  try {
    response = await fetchFn(access.url, { method: 'GET', cache: 'no-store' });
  } catch {
    throw new PodFileAccessError(
      'LOAD_FAILED',
      'Unable to load this file right now. Check your connection and try again.'
    );
  }

  if (response.status === 401 || response.status === 403) {
    throw new PodFileAccessError(
      'ACCESS_REVOKED',
      'Access to this file has expired or been revoked.'
    );
  }
  if (response.status === 404) {
    throw new PodFileAccessError('NOT_FOUND', 'This file could not be found in private storage.');
  }
  if (response.status === 503) {
    throw new PodFileAccessError(
      'UNAVAILABLE',
      'Private file storage is temporarily unavailable. Please try again shortly.'
    );
  }
  if (!response.ok) {
    throw new PodFileAccessError(
      'LOAD_FAILED',
      `Unable to open this file right now (HTTP ${response.status}).`
    );
  }

  const blob = await response.blob();
  const effectiveMime = (access.mimeType || response.headers.get('content-type') || blob.type || '').trim();
  const kind = classifyPodFileViewerKind(effectiveMime);

  let textContent: string | null = null;
  if (kind === 'text') {
    textContent = await blob.text();
  }

  return {
    kind,
    blob,
    textContent,
    filename: access.filename,
    mimeType: effectiveMime,
    fileSizeBytes: access.fileSizeBytes
  };
}
