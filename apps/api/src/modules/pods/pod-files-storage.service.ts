import { createHash, createHmac, randomUUID } from 'node:crypto';
import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  PayloadTooLargeException,
  ServiceUnavailableException
} from '@nestjs/common';
import { API_ERROR_CODES } from '../../common/api-errors';
import { API_ENV_CONFIG, type ApiEnvConfig } from '../../config/env';

export const MAX_POD_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MiB
export const POD_FILE_SIGNED_URL_TTL_SECONDS = 300; // 5 minutes for explicit downloads & offline saves
export const POD_FILE_INLINE_VIEW_TTL_SECONDS = 90; // 90 seconds for immediate in-app preview fetches
export const ALLOWED_POD_FILE_EXTENSIONS = ['pdf', 'png', 'jpg', 'jpeg', 'webp', 'txt'] as const;

export type VerifiedPodFileMimeType =
  | 'application/pdf'
  | 'image/png'
  | 'image/jpeg'
  | 'image/webp'
  | 'text/plain';

export interface FetchedMediaObject {
  status: 200 | 206 | 416;
  buffer: Buffer;
  contentType: string;
  contentLength: number;
  contentRange: string | null;
  acceptRanges: string;
}

const SAFE_BYTE_RANGE_REGEX = /^bytes=(\d*-\d*)$/i;

export function sanitizeHeaderFilename(raw: string): string {
  const clean = raw
    .replace(/[\r\n"\\/:*?<>|]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 140);
  return clean || 'document.pdf';
}

export interface ValidatedPodFilePayload {
  sanitizedFilename: string;
  extension: 'pdf' | 'png' | 'jpg' | 'webp' | 'txt';
  mimeType: VerifiedPodFileMimeType;
  sizeBytes: number;
  sha256Hex: string;
}

const DISALLOWED_TEXT_SIGNATURES = [
  /<script[\s>]/i,
  /<!doctype\s+html/i,
  /<html[\s>]/i,
  /<svg[\s>]/i,
  /<iframe[\s>]/i,
  /javascript:/i
];

export function sanitizePodFilename(raw: string | undefined | null): string {
  const base = (raw ?? '')
    .split(/[/\\]/)
    .pop()
    ?.replace(/[\x00-\x1f\x7f"<>|:*?]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!base || base === '.' || base === '..') {
    throw new BadRequestException('A valid filename is required.');
  }

  return base.slice(0, 180);
}

function isCleanPlainText(buffer: Buffer): boolean {
  // Reject NUL bytes or binary control characters (allow tab, LF, CR)
  for (let i = 0; i < buffer.length; i += 1) {
    const byte = buffer[i] ?? 0;
    if (byte === 0) return false;
    if (byte < 0x20 && byte !== 0x09 && byte !== 0x0a && byte !== 0x0d) {
      return false;
    }
  }

  const decoded = buffer.toString('utf8');
  if (decoded.includes('\uFFFD')) {
    return false;
  }

  for (const pattern of DISALLOWED_TEXT_SIGNATURES) {
    if (pattern.test(decoded)) {
      return false;
    }
  }
  return true;
}

/**
 * Validates file size, filename, and actual binary magic bytes (never trusts
 * client-supplied MIME types). Rejects executables, archives, HTML/SVG/scripts,
 * and spoofed extensions before storage.
 */
export function inspectAndValidatePodFileBuffer(
  buffer: Buffer,
  rawFilename: string | undefined | null
): ValidatedPodFilePayload {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new BadRequestException('Select a non-empty file to upload.');
  }
  if (buffer.length > MAX_POD_FILE_SIZE_BYTES) {
    throw new PayloadTooLargeException(
      'File exceeds the 10 MB pod upload limit. Compress or split the file and retry.'
    );
  }

  const sanitizedFilename = sanitizePodFilename(rawFilename);
  const lowerName = sanitizedFilename.toLowerCase();

  let detected: { mimeType: VerifiedPodFileMimeType; extension: ValidatedPodFilePayload['extension'] } | null =
    null;

  // 1. PDF (%PDF-)
  if (
    buffer.length >= 5 &&
    buffer[0] === 0x25 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x44 &&
    buffer[3] === 0x46 &&
    buffer[4] === 0x2d
  ) {
    detected = { mimeType: 'application/pdf', extension: 'pdf' };
  }
  // 2. PNG (\x89PNG\r\n\x1a\n)
  else if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    detected = { mimeType: 'image/png', extension: 'png' };
  }
  // 3. JPEG (\xff\xd8\xff)
  else if (
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  ) {
    detected = { mimeType: 'image/jpeg', extension: 'jpg' };
  }
  // 4. WebP (RIFF....WEBP)
  else if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    detected = { mimeType: 'image/webp', extension: 'webp' };
  }
  // 5. Plain text (.txt only, strict UTF-8 without NUL or HTML/script payloads)
  else if (lowerName.endsWith('.txt') && isCleanPlainText(buffer)) {
    detected = { mimeType: 'text/plain', extension: 'txt' };
  }

  if (!detected) {
    throw new BadRequestException(
      'Unsupported or unsafe file type. Only verified PDF, PNG, JPEG, WebP, and plain text (.txt) files up to 10 MB are allowed.'
    );
  }

  // Ensure filename extension does not blatantly contradict detected binary type
  const expectedExts: Record<ValidatedPodFilePayload['extension'], string[]> = {
    pdf: ['.pdf'],
    png: ['.png'],
    jpg: ['.jpg', '.jpeg'],
    webp: ['.webp'],
    txt: ['.txt']
  };
  if (!expectedExts[detected.extension].some((ext) => lowerName.endsWith(ext))) {
    throw new BadRequestException(
      `Filename extension does not match the detected ${detected.extension.toUpperCase()} file content.`
    );
  }

  const sha256Hex = createHash('sha256').update(buffer).digest('hex');

  return {
    sanitizedFilename,
    extension: detected.extension,
    mimeType: detected.mimeType,
    sizeBytes: buffer.length,
    sha256Hex
  };
}

@Injectable()
export class PodFilesStorageService {
  private readonly logger = new Logger(PodFilesStorageService.name);

  constructor(@Inject(API_ENV_CONFIG) private readonly config: ApiEnvConfig) {
    if (this.config.nodeEnv !== 'test') {
      if (this.isConfigured()) {
        this.logger.log(
          `Private R2 media storage enabled (proxy origin: ${this.config.mediaStorage!.baseUrl}).`
        );
      } else {
        this.logger.warn(
          'Private R2 media storage is not configured; pod file uploads and offline material downloads will fail closed with HTTP 503.'
        );
      }
    }
  }

  isConfigured(): boolean {
    return Boolean(this.config.mediaStorage?.baseUrl && this.config.mediaStorage?.signingSecret);
  }

  buildPodObjectKey(podId: string, extension: ValidatedPodFilePayload['extension']): string {
    return `pods/${podId}/${randomUUID()}.${extension}`;
  }

  private signPayload(payload: string): string {
    const secret = this.config.mediaStorage?.signingSecret;
    if (!secret) {
      throw new ServiceUnavailableException({
        code: API_ERROR_CODES.SERVICE_UNAVAILABLE,
        message: 'Private pod file storage is not configured on this server yet.'
      });
    }
    return createHmac('sha256', secret).update(payload).digest('hex');
  }

  private requireStorageConfig(): { baseUrl: string; signingSecret: string } {
    if (!this.config.mediaStorage) {
      throw new ServiceUnavailableException({
        code: API_ERROR_CODES.SERVICE_UNAVAILABLE,
        message: 'Private pod file storage is temporarily unavailable. Please try again later.'
      });
    }
    return this.config.mediaStorage;
  }

  async uploadObject(params: {
    objectKey: string;
    buffer: Buffer;
    mimeType: VerifiedPodFileMimeType;
  }): Promise<void> {
    const { baseUrl } = this.requireStorageConfig();
    const exp = Math.floor(Date.now() / 1000) + 120;
    const token = this.signPayload(`PUT:${params.objectKey}:${exp}`);
    const encodedKey = encodeURIComponent(params.objectKey);
    const url = `${baseUrl}/api/media/${encodedKey}?exp=${exp}&token=${token}`;

    let response: Response;
    try {
      response = await fetch(url, {
        method: 'PUT',
        headers: {
          'Content-Type': params.mimeType
        },
        body: new Uint8Array(params.buffer)
      });
    } catch {
      this.logger.error(`Failed to reach private storage endpoint while uploading ${params.objectKey}`);
      throw new ServiceUnavailableException({
        code: API_ERROR_CODES.SERVICE_UNAVAILABLE,
        message: 'Unable to reach private file storage. Your file was not saved; please retry.'
      });
    }

    if (!response.ok) {
      this.logger.error(
        `Private storage upload failed with HTTP ${response.status} for ${params.objectKey}`
      );
      throw new ServiceUnavailableException({
        code: API_ERROR_CODES.SERVICE_UNAVAILABLE,
        message: 'Private file storage could not store this file right now. Please try again.'
      });
    }
  }

  async deleteObject(objectKey: string): Promise<void> {
    if (!this.isConfigured()) {
      return;
    }
    const { baseUrl } = this.requireStorageConfig();
    const exp = Math.floor(Date.now() / 1000) + 120;
    const token = this.signPayload(`DELETE:${objectKey}:${exp}`);
    const encodedKey = encodeURIComponent(objectKey);
    const url = `${baseUrl}/api/media/${encodedKey}?exp=${exp}&token=${token}`;

    try {
      const response = await fetch(url, { method: 'DELETE' });
      if (!response.ok && response.status !== 404) {
        this.logger.warn(
          `Private storage cleanup returned HTTP ${response.status} for ${objectKey}`
        );
      }
    } catch {
      this.logger.warn(`Private storage cleanup failed for ${objectKey}`);
    }
  }

  /**
   * Fetches private object bytes server-to-server from the Cloudflare Worker R2
   * proxy using a short-lived internal HMAC signature. Never exposes signed R2
   * URLs or object keys to browsers. Supports authorized HTTP Range requests.
   */
  async fetchObjectBytes(params: {
    objectKey: string;
    rangeHeader?: string | undefined;
    fallbackContentType?: string;
  }): Promise<FetchedMediaObject> {
    const { baseUrl } = this.requireStorageConfig();
    const exp = Math.floor(Date.now() / 1000) + 60;
    const token = this.signPayload(`${params.objectKey}:${exp}`);
    const encodedKey = encodeURIComponent(params.objectKey);
    const url = `${baseUrl}/api/media/${encodedKey}?exp=${exp}&token=${token}`;

    const headers: Record<string, string> = {};
    const trimmedRange = params.rangeHeader?.trim();
    if (trimmedRange && SAFE_BYTE_RANGE_REGEX.test(trimmedRange)) {
      headers.Range = trimmedRange;
    }

    let response: Response;
    try {
      response = await fetch(url, {
        method: 'GET',
        headers
      });
    } catch {
      this.logger.error('Failed to reach private storage endpoint while streaming media object.');
      throw new ServiceUnavailableException({
        code: API_ERROR_CODES.SERVICE_UNAVAILABLE,
        message: 'Private file storage is temporarily unavailable. Please try again later.'
      });
    }

    if (response.status === 404) {
      throw new NotFoundException('The requested document file is currently unavailable.');
    }

    if (response.status === 416) {
      return {
        status: 416,
        buffer: Buffer.alloc(0),
        contentType: params.fallbackContentType ?? 'application/octet-stream',
        contentLength: 0,
        contentRange: response.headers.get('content-range'),
        acceptRanges: 'bytes'
      };
    }

    if (!response.ok) {
      this.logger.error(`Private storage stream returned HTTP ${response.status}.`);
      throw new ServiceUnavailableException({
        code: API_ERROR_CODES.SERVICE_UNAVAILABLE,
        message: 'Private file storage could not serve this file right now. Please try again.'
      });
    }

    const arrayBuf = await response.arrayBuffer();
    const buffer = Buffer.from(arrayBuf);
    const contentType =
      response.headers.get('content-type') ??
      params.fallbackContentType ??
      'application/octet-stream';

    return {
      status: response.status === 206 ? 206 : 200,
      buffer,
      contentType,
      contentLength: buffer.byteLength,
      contentRange: response.headers.get('content-range'),
      acceptRanges: response.headers.get('accept-ranges') ?? 'bytes'
    };
  }

  createSignedDownloadUrl(params: {
    objectKey: string;
    filename: string;
    download?: boolean;
    ttlSeconds?: number;
  }): { url: string; expiresAt: string } {
    const { baseUrl } = this.requireStorageConfig();
    const ttl =
      params.ttlSeconds ??
      (params.download === false ? POD_FILE_INLINE_VIEW_TTL_SECONDS : POD_FILE_SIGNED_URL_TTL_SECONDS);
    const exp = Math.floor(Date.now() / 1000) + ttl;
    const token = this.signPayload(`${params.objectKey}:${exp}`);
    const encodedKey = encodeURIComponent(params.objectKey);
    const search = new URLSearchParams({
      exp: String(exp),
      token
    });
    if (params.download !== false) {
      search.set('download', '1');
      search.set('filename', params.filename);
    }
    return {
      url: `${baseUrl}/api/media/${encodedKey}?${search.toString()}`,
      expiresAt: new Date(exp * 1000).toISOString()
    };
  }
}
