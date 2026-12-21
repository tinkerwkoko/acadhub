import 'reflect-metadata';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
  PayloadTooLargeException,
  ServiceUnavailableException
} from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApiApp } from '../src/app.factory';
import {
  DEFAULT_API_HOST,
  DEFAULT_API_PORT,
  DEFAULT_CORS_ORIGIN,
  DEFAULT_DATABASE_POOL_MAX,
  DEFAULT_SUPABASE_JWT_AUDIENCE,
  parseApiEnv,
  type ApiEnvConfig
} from '../src/config/env';
import { DatabaseService } from '../src/database/database.service';
import { SupabaseAuthGuard } from '../src/modules/auth/supabase-auth.guard';
import { LibraryService } from '../src/modules/library/library.service';
import {
  MAX_POD_FILE_SIZE_BYTES,
  POD_FILE_INLINE_VIEW_TTL_SECONDS,
  POD_FILE_SIGNED_URL_TTL_SECONDS,
  PodFilesStorageService,
  inspectAndValidatePodFileBuffer,
  sanitizePodFilename
} from '../src/modules/pods/pod-files-storage.service';
import { PodWorkspaceService } from '../src/modules/pods/pod-workspace.service';

const TEST_SUPABASE_URL = 'https://library-workspace-test.supabase.co';

const TEST_ENV: ApiEnvConfig = {
  nodeEnv: 'test',
  host: DEFAULT_API_HOST,
  port: DEFAULT_API_PORT,
  corsOrigins: [DEFAULT_CORS_ORIGIN],
  enableApiDocs: false,
  supabaseUrl: TEST_SUPABASE_URL,
  supabaseIssuer: `${TEST_SUPABASE_URL}/auth/v1`,
  supabaseJwksUrl: `${TEST_SUPABASE_URL}/auth/v1/.well-known/jwks.json`,
  supabaseJwtAudience: DEFAULT_SUPABASE_JWT_AUDIENCE,
  database: {
    host: '127.0.0.1',
    port: 5432,
    database: 'postgres',
    user: 'postgres',
    password: 'test-only-password',
    poolMax: DEFAULT_DATABASE_POOL_MAX,
    sslMode: 'disable'
  }
};

const USER_ID = '11111111-1111-4111-8111-111111111111';
const POD_ID = '22222222-2222-4222-8222-222222222222';
const TOPIC_ID = '33333333-3333-4333-8333-333333333333';
const NOTE_ID = '44444444-4444-4444-8444-444444444444';
const LINK_ID = '55555555-5555-4555-8555-555555555555';
const MATERIAL_ID = '66666666-6666-4666-8666-666666666666';

describe('Migration 0010 RLS & Schema Verification', () => {
  it('enables strict RLS, owner/member policies, auto pod chat threads, and safe author directory helper', () => {
    const sqlPath = resolve(
      process.cwd(),
      '../../supabase/migrations/0010_library_bookmarks_notes_and_pod_workspace.sql'
    );
    const sqlText = readFileSync(sqlPath, 'utf8');

    expect(sqlText).toContain('create table if not exists public.student_topic_bookmarks');
    expect(sqlText).toContain('create table if not exists public.student_topic_notes');
    expect(sqlText).toContain('create table if not exists public.pod_shared_links');
    expect(sqlText).toContain('create table if not exists public.pod_shared_notes');
    expect(sqlText).toContain('create table if not exists public.pod_shared_materials');

    // Every new table enables RLS
    expect(sqlText).toContain('alter table public.student_topic_bookmarks enable row level security');
    expect(sqlText).toContain('alter table public.student_topic_notes enable row level security');
    expect(sqlText).toContain('alter table public.pod_shared_links enable row level security');
    expect(sqlText).toContain('alter table public.pod_shared_notes enable row level security');
    expect(sqlText).toContain('alter table public.pod_shared_materials enable row level security');

    // Owner-only private Library policies
    expect(sqlText).toContain('student_topic_notes_select_own');
    expect(sqlText).toContain('using (auth.uid() = user_id)');

    // Member-only Pod workspace policies & URL scheme check
    expect(sqlText).toContain("url ~* '^https?://'");
    expect(sqlText).toContain('private.is_pod_member(pod_id)');
    expect(sqlText).toContain('private.is_pod_creator(pod_id)');
    expect(sqlText).toContain('cm.is_published = true');

    // Auto pod chat thread trigger & backfill + pagination index
    expect(sqlText).toContain('trg_ensure_pod_chat_thread');
    expect(sqlText).toContain('idx_chat_messages_thread_desc');

    // Safe display-only author helper (never selects email or contact_handle)
    expect(sqlText).toContain('create or replace function public.get_pod_author_profiles');
    expect(sqlText).not.toContain('p.email');
    expect(sqlText).not.toContain('p.contact_handle');
  });
});

describe('Migration 0011 Authenticated Grants & Pod Shared Files Schema Verification', () => {
  it('grants least-privilege authenticated access on all 5 migration-0010 tables and pod_shared_files while revoking anon', () => {
    const sqlPath = resolve(
      process.cwd(),
      '../../supabase/migrations/0011_grant_library_pod_workspace_and_pod_files.sql'
    );
    const sqlText = readFileSync(sqlPath, 'utf8');

    for (const table of [
      'public.student_topic_bookmarks',
      'public.student_topic_notes',
      'public.pod_shared_links',
      'public.pod_shared_notes',
      'public.pod_shared_materials',
      'public.pod_shared_files'
    ]) {
      expect(sqlText).toContain(`revoke all on table ${table} from public, anon`);
      expect(sqlText).toMatch(new RegExp(`grant select, insert.* on table ${table.replace('.', '\\.')} to authenticated`));
    }

    expect(sqlText).toContain('create table if not exists public.pod_shared_files');
    expect(sqlText).toContain('alter table public.pod_shared_files enable row level security');
    expect(sqlText).toContain('file_size_bytes > 0 and file_size_bytes <= 10485760');
    expect(sqlText).toContain("storage_object_key ~ '^pods/[0-9a-f-]+/[0-9a-f-]+\\.(pdf|png|jpg|webp|txt)$'");
    expect(sqlText).toContain('private.is_pod_member(pod_id)');
    expect(sqlText).toContain('private.is_pod_creator(pod_id)');
  });
});

describe('Pod-Only File Upload Magic-Byte Validation & Sanitization', () => {
  it('accepts verified PDF, PNG, JPEG, WebP, and clean plain-text files', () => {
    const pdf = inspectAndValidatePodFileBuffer(
      Buffer.from('%PDF-1.7\n1 0 obj\n<<>>\nendobj\n', 'ascii'),
      '../nested/CSC 301 Week 4.pdf'
    );
    expect(pdf.mimeType).toBe('application/pdf');
    expect(pdf.extension).toBe('pdf');
    expect(pdf.sanitizedFilename).toBe('CSC 301 Week 4.pdf');
    expect(pdf.sha256Hex).toMatch(/^[0-9a-f]{64}$/);

    const png = inspectAndValidatePodFileBuffer(
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x01]),
      'whiteboard.png'
    );
    expect(png.mimeType).toBe('image/png');
    expect(png.extension).toBe('png');

    const jpg = inspectAndValidatePodFileBuffer(
      Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]),
      'diagram.jpeg'
    );
    expect(jpg.mimeType).toBe('image/jpeg');
    expect(jpg.extension).toBe('jpg');

    const webp = inspectAndValidatePodFileBuffer(
      Buffer.from('RIFF\x10\x00\x00\x00WEBPextra', 'latin1'),
      'slide.webp'
    );
    expect(webp.mimeType).toBe('image/webp');
    expect(webp.extension).toBe('webp');

    const txt = inspectAndValidatePodFileBuffer(
      Buffer.from('Week 4 recurrence summary:\nT(n) = 2T(n/2) + n\n', 'utf8'),
      'summary.txt'
    );
    expect(txt.mimeType).toBe('text/plain');
    expect(txt.extension).toBe('txt');
  });

  it('rejects executables, HTML/SVG/script payloads, spoofed extensions, empty files, and >10MB uploads', () => {
    // Empty buffer
    expect(() => inspectAndValidatePodFileBuffer(Buffer.alloc(0), 'empty.pdf')).toThrow(
      BadRequestException
    );

    // Oversized buffer (> 10 MiB)
    expect(() =>
      inspectAndValidatePodFileBuffer(
        Buffer.alloc(MAX_POD_FILE_SIZE_BYTES + 1, 0x25),
        'huge.pdf'
      )
    ).toThrow(PayloadTooLargeException);

    // Windows MZ executable disguised as .pdf
    expect(() =>
      inspectAndValidatePodFileBuffer(Buffer.from('MZ\x90\x00\x03\x00\x00\x00', 'latin1'), 'malware.pdf')
    ).toThrow(BadRequestException);

    // HTML / script disguised as .txt
    expect(() =>
      inspectAndValidatePodFileBuffer(
        Buffer.from('<html><body><script>alert(1)</script></body></html>', 'utf8'),
        'notes.txt'
      )
    ).toThrow(BadRequestException);

    // SVG disguised as .txt
    expect(() =>
      inspectAndValidatePodFileBuffer(
        Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>', 'utf8'),
        'vector.txt'
      )
    ).toThrow(BadRequestException);

    // Spoofed extension (real PDF bytes named .png)
    expect(() =>
      inspectAndValidatePodFileBuffer(Buffer.from('%PDF-1.7\nhello', 'ascii'), 'fake.png')
    ).toThrow(BadRequestException);

    // Path traversal filename is stripped cleanly
    expect(sanitizePodFilename('..\\..\\etc\\passwd.pdf')).toBe('passwd.pdf');
    expect(() => sanitizePodFilename('..')).toThrow(BadRequestException);
  });
});

describe('Library & Course Pod Workspace API Contracts and Authorization', () => {
  let app: NestFastifyApplication;

  const libraryServiceMock = {
    getOverview: vi.fn(),
    getMaterialAccessUrl: vi.fn(),
    addBookmark: vi.fn(),
    removeBookmark: vi.fn(),
    listNotes: vi.fn(),
    createNote: vi.fn(),
    updateNote: vi.fn(),
    deleteNote: vi.fn()
  };

  const podWorkspaceServiceMock = {
    listMaterials: vi.fn(),
    shareMaterial: vi.fn(),
    removeSharedMaterial: vi.fn(),
    listFiles: vi.fn(),
    uploadFile: vi.fn(),
    getFileAccessUrl: vi.fn(),
    deleteFile: vi.fn(),
    listLinks: vi.fn(),
    createLink: vi.fn(),
    updateLink: vi.fn(),
    deleteLink: vi.fn(),
    listNotes: vi.fn(),
    createNote: vi.fn(),
    updateNote: vi.fn(),
    deleteNote: vi.fn(),
    listMessages: vi.fn(),
    sendMessage: vi.fn()
  };

  beforeAll(async () => {
    const mockGuard = {
      canActivate: (ctx: { switchToHttp: () => { getRequest: () => Record<string, unknown> } }) => {
        const req = ctx.switchToHttp().getRequest();
        const headers = (req.headers ?? {}) as Record<string, string | undefined>;
        if (headers.authorization !== 'Bearer valid-test-token') {
          return false;
        }
        req.user = {
          id: USER_ID,
          email: 'student@acadhub.study',
          role: 'authenticated',
          amr: ['pwd']
        };
        return true;
      }
    };

    const { Test } = await import('@nestjs/testing');
    const { FastifyAdapter } = await import('@nestjs/platform-fastify');
    const { AppModule } = await import('../src/app.module');
    const { configureApiApp } = await import('../src/app.factory');

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule.forRoot(TEST_ENV)]
    })
      .overrideGuard(SupabaseAuthGuard)
      .useValue(mockGuard)
      .overrideProvider(DatabaseService)
      .useValue({ withUserContext: vi.fn(), withAnonymousContext: vi.fn(), checkConnection: vi.fn() })
      .overrideProvider(LibraryService)
      .useValue(libraryServiceMock)
      .overrideProvider(PodWorkspaceService)
      .useValue(podWorkspaceServiceMock)
      .compile();

    app = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
    configureApiApp(app, TEST_ENV);
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
  });

  afterAll(async () => {
    await app.close();
  });

  it('rejects unauthenticated requests to Library and Pod Workspace endpoints', async () => {
    const libRes = await app.inject({ method: 'GET', url: '/api/v1/library/overview' });
    expect(libRes.statusCode).toBe(403);

    const msgRes = await app.inject({ method: 'GET', url: `/api/v1/pods/${POD_ID}/messages` });
    expect(msgRes.statusCode).toBe(403);
  });

  it('handles Library overview, bookmarks, and private topic note CRUD with strict validation', async () => {
    libraryServiceMock.getOverview.mockResolvedValueOnce({
      summary: {
        bookmarkedTopicCount: 1,
        personalNoteCount: 1,
        availableMaterialCount: 0,
        enrolledCourseCount: 2
      },
      bookmarks: [
        {
          topicId: TOPIC_ID,
          topicTitle: 'Asymptotic Complexity',
          topicSortOrder: 1,
          canonicalCourseId: '77777777-7777-4777-8777-777777777777',
          courseCode: 'CSC 301',
          courseTitle: 'Data Structures & Algorithms',
          courseSlug: 'csc-301',
          createdAt: '2026-12-20T12:00:00.000Z'
        }
      ],
      notes: [],
      materials: []
    });

    const overviewRes = await app.inject({
      method: 'GET',
      url: '/api/v1/library/overview',
      headers: { authorization: 'Bearer valid-test-token' }
    });
    expect(overviewRes.statusCode).toBe(200);
    expect(overviewRes.json().summary.bookmarkedTopicCount).toBe(1);

    // Reject invalid topic UUID on bookmark creation
    const badBookmark = await app.inject({
      method: 'POST',
      url: '/api/v1/library/bookmarks',
      headers: { authorization: 'Bearer valid-test-token' },
      payload: { topicId: 'not-a-uuid' }
    });
    expect(badBookmark.statusCode).toBe(400);

    // Reject blank personal note
    const badNote = await app.inject({
      method: 'POST',
      url: '/api/v1/library/notes',
      headers: { authorization: 'Bearer valid-test-token' },
      payload: { topicId: TOPIC_ID, title: '   ', content: 'Valid content' }
    });
    expect(badNote.statusCode).toBe(400);

    // Create valid personal note
    libraryServiceMock.createNote.mockResolvedValueOnce({
      id: NOTE_ID,
      topicId: TOPIC_ID,
      topicTitle: 'Asymptotic Complexity',
      topicSortOrder: 1,
      canonicalCourseId: '77777777-7777-4777-8777-777777777777',
      courseCode: 'CSC 301',
      courseTitle: 'Data Structures & Algorithms',
      courseSlug: 'csc-301',
      title: 'Big-O Cheat Sheet',
      content: 'Merge sort is O(n log n) worst case.',
      createdAt: '2026-12-20T12:00:00.000Z',
      updatedAt: '2026-12-20T12:00:00.000Z'
    });

    const createNoteRes = await app.inject({
      method: 'POST',
      url: '/api/v1/library/notes',
      headers: { authorization: 'Bearer valid-test-token' },
      payload: {
        topicId: TOPIC_ID,
        title: 'Big-O Cheat Sheet',
        content: 'Merge sort is O(n log n) worst case.'
      }
    });
    expect(createNoteRes.statusCode).toBe(201);
    expect(createNoteRes.json().id).toBe(NOTE_ID);

    // Update requires at least title or content
    const emptyPatch = await app.inject({
      method: 'PATCH',
      url: `/api/v1/library/notes/${NOTE_ID}`,
      headers: { authorization: 'Bearer valid-test-token' },
      payload: {}
    });
    expect(emptyPatch.statusCode).toBe(400);
  });

  it('validates Pod shared links (blocking javascript: URLs), enforces member-only 403, and paginates pod messages', async () => {
    // Reject unsafe javascript: URL
    const unsafeLinkRes = await app.inject({
      method: 'POST',
      url: `/api/v1/pods/${POD_ID}/links`,
      headers: { authorization: 'Bearer valid-test-token' },
      payload: {
        title: 'Bad link',
        url: 'javascript:alert(1)'
      }
    });
    expect(unsafeLinkRes.statusCode).toBe(400);

    // Accept valid https:// URL
    podWorkspaceServiceMock.createLink.mockResolvedValueOnce({
      id: LINK_ID,
      podId: POD_ID,
      title: 'Visualgo BST',
      url: 'https://visualgo.net/en/bst',
      description: 'Interactive tree visualizer',
      sharedBy: { id: USER_ID, fullName: 'Ada Student', firstName: 'Ada', studyTier: 'New' },
      canEdit: true,
      canDelete: true,
      createdAt: '2026-12-20T12:00:00.000Z',
      updatedAt: '2026-12-20T12:00:00.000Z'
    });

    const okLinkRes = await app.inject({
      method: 'POST',
      url: `/api/v1/pods/${POD_ID}/links`,
      headers: { authorization: 'Bearer valid-test-token' },
      payload: {
        title: 'Visualgo BST',
        url: 'https://visualgo.net/en/bst',
        description: 'Interactive tree visualizer'
      }
    });
    expect(okLinkRes.statusCode).toBe(201);
    expect(okLinkRes.json().url).toBe('https://visualgo.net/en/bst');

    // Non-member receives 403 Forbidden on pod messages
    podWorkspaceServiceMock.listMessages.mockRejectedValueOnce(
      new ForbiddenException('Only current members of this Course Pod can access its workspace and messages.')
    );
    const nonMemberRes = await app.inject({
      method: 'GET',
      url: `/api/v1/pods/${POD_ID}/messages`,
      headers: { authorization: 'Bearer valid-test-token' }
    });
    expect(nonMemberRes.statusCode).toBe(403);

    // Reject empty pod message and over-limit page size
    const emptyMsgRes = await app.inject({
      method: 'POST',
      url: `/api/v1/pods/${POD_ID}/messages`,
      headers: { authorization: 'Bearer valid-test-token' },
      payload: { body: '   ' }
    });
    expect(emptyMsgRes.statusCode).toBe(400);

    const overLimitRes = await app.inject({
      method: 'GET',
      url: `/api/v1/pods/${POD_ID}/messages?limit=200`,
      headers: { authorization: 'Bearer valid-test-token' }
    });
    expect(overLimitRes.statusCode).toBe(400);

    // Share material validates UUID
    podWorkspaceServiceMock.shareMaterial.mockResolvedValueOnce({
      id: '88888888-8888-4888-8888-888888888888',
      podId: POD_ID,
      materialId: MATERIAL_ID,
      title: 'CSC 301 Past Questions',
      kind: 'past_question',
      academicSession: '2024/2025',
      mimeType: 'application/pdf',
      fileSizeBytes: 512000,
      offlineTtlDays: 60,
      downloadAvailable: false,
      topicId: null,
      topicTitle: null,
      note: 'Review Q2',
      sharedBy: { id: USER_ID, fullName: 'Ada Student', firstName: 'Ada', studyTier: 'New' },
      canRemove: true,
      createdAt: '2026-12-20T12:00:00.000Z'
    });

    const shareMatRes = await app.inject({
      method: 'POST',
      url: `/api/v1/pods/${POD_ID}/materials`,
      headers: { authorization: 'Bearer valid-test-token' },
      payload: { materialId: MATERIAL_ID, note: 'Review Q2' }
    });
    expect(shareMatRes.statusCode).toBe(201);
  });

  it('handles pod-restricted file listing, octet-stream upload, short-lived signed access, and deletion', async () => {
    const fileId = '99999999-9999-4999-8999-999999999999';

    podWorkspaceServiceMock.listFiles.mockResolvedValueOnce({
      podId: POD_ID,
      uploadConfigured: true,
      maxFileSizeBytes: MAX_POD_FILE_SIZE_BYTES,
      items: []
    });

    const listRes = await app.inject({
      method: 'GET',
      url: `/api/v1/pods/${POD_ID}/files`,
      headers: { authorization: 'Bearer valid-test-token' }
    });
    expect(listRes.statusCode).toBe(200);
    expect(listRes.json().uploadConfigured).toBe(true);

    podWorkspaceServiceMock.uploadFile.mockResolvedValueOnce({
      id: fileId,
      podId: POD_ID,
      title: 'Week 4 Revision Sheet',
      description: 'Annotated past question',
      originalFilename: 'week4.pdf',
      mimeType: 'application/pdf',
      fileSizeBytes: 12,
      uploadedBy: { id: USER_ID, fullName: 'Ada Student', firstName: 'Ada', studyTier: 'New' },
      canDelete: true,
      createdAt: '2026-12-21T07:00:00.000Z'
    });

    const uploadRes = await app.inject({
      method: 'POST',
      url: `/api/v1/pods/${POD_ID}/files`,
      headers: {
        authorization: 'Bearer valid-test-token',
        'content-type': 'application/octet-stream',
        'x-acadhub-filename': encodeURIComponent('week4.pdf'),
        'x-acadhub-title': encodeURIComponent('Week 4 Revision Sheet'),
        'x-acadhub-description': encodeURIComponent('Annotated past question')
      },
      payload: Buffer.from('%PDF-1.7\nok!', 'ascii')
    });
    expect(uploadRes.statusCode).toBe(201);
    expect(uploadRes.json().id).toBe(fileId);

    podWorkspaceServiceMock.getFileAccessUrl.mockResolvedValueOnce({
      fileId,
      podId: POD_ID,
      originalFilename: 'week4.pdf',
      mimeType: 'application/pdf',
      fileSizeBytes: 12,
      signedUrl: 'https://staging.acadhub.study/api/media/pods/pod/file.pdf?exp=123&sig=abc',
      expiresAt: '2026-12-21T07:05:00.000Z',
      ttlSeconds: 300
    });

    const accessRes = await app.inject({
      method: 'GET',
      url: `/api/v1/pods/${POD_ID}/files/${fileId}/access`,
      headers: { authorization: 'Bearer valid-test-token' }
    });
    expect(accessRes.statusCode).toBe(200);
    expect(accessRes.json().ttlSeconds).toBe(300);

    // Storage not configured fails cleanly with 503 (never raw 500)
    podWorkspaceServiceMock.uploadFile.mockRejectedValueOnce(
      new ServiceUnavailableException('Pod file uploads are temporarily unavailable.')
    );
    const unavailableRes = await app.inject({
      method: 'POST',
      url: `/api/v1/pods/${POD_ID}/files`,
      headers: {
        authorization: 'Bearer valid-test-token',
        'content-type': 'application/octet-stream',
        'x-acadhub-filename': 'week4.pdf'
      },
      payload: Buffer.from('%PDF-1.7\nok!', 'ascii')
    });
    expect(unavailableRes.statusCode).toBe(503);

    podWorkspaceServiceMock.deleteFile.mockResolvedValueOnce({ deleted: true, fileId });
    const delRes = await app.inject({
      method: 'DELETE',
      url: `/api/v1/pods/${POD_ID}/files/${fileId}`,
      headers: { authorization: 'Bearer valid-test-token' }
    });
    expect(delRes.statusCode).toBe(200);
    expect(delRes.json().deleted).toBe(true);

    // Non-member upload, non-member download, and cross-pod isolation return 403/404
    podWorkspaceServiceMock.uploadFile.mockRejectedValueOnce(
      new ForbiddenException('Only current members of this Course Pod can upload files.')
    );
    const nonMemberUpload = await app.inject({
      method: 'POST',
      url: `/api/v1/pods/${POD_ID}/files`,
      headers: {
        authorization: 'Bearer valid-test-token',
        'content-type': 'application/octet-stream',
        'x-acadhub-filename': 'week4.pdf'
      },
      payload: Buffer.from('%PDF-1.7\nok!', 'ascii')
    });
    expect(nonMemberUpload.statusCode).toBe(403);

    podWorkspaceServiceMock.getFileAccessUrl.mockRejectedValueOnce(
      new ForbiddenException('Only current members of this Course Pod can access shared files.')
    );
    const revokedDownload = await app.inject({
      method: 'GET',
      url: `/api/v1/pods/${POD_ID}/files/${fileId}/access`,
      headers: { authorization: 'Bearer valid-test-token' }
    });
    expect(revokedDownload.statusCode).toBe(403);

    const otherPodId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    podWorkspaceServiceMock.getFileAccessUrl.mockRejectedValueOnce(
      new NotFoundException('Shared pod file not found.')
    );
    const crossPodDownload = await app.inject({
      method: 'GET',
      url: `/api/v1/pods/${otherPodId}/files/${fileId}/access`,
      headers: { authorization: 'Bearer valid-test-token' }
    });
    expect(crossPodDownload.statusCode).toBe(404);
  });

  it('supports bounded aroundMessageId lookup for quoted messages and handles unavailable originals gracefully', async () => {
    const quotedId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

    // Invalid UUID rejected with 400
    const badAround = await app.inject({
      method: 'GET',
      url: `/api/v1/pods/${POD_ID}/messages?aroundMessageId=not-a-uuid`,
      headers: { authorization: 'Bearer valid-test-token' }
    });
    expect(badAround.statusCode).toBe(400);

    // Valid aroundMessageId returns bounded window
    podWorkspaceServiceMock.listMessages.mockResolvedValueOnce({
      podId: POD_ID,
      threadId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
      items: [
        {
          id: quotedId,
          body: 'Earlier explanation of Big-O',
          replyToMessageId: null,
          replyTo: null,
          sender: { id: USER_ID, fullName: 'Ada Student', firstName: 'Ada', studyTier: 'New' },
          isOwnMessage: true,
          createdAt: '2026-12-20T09:00:00.000Z'
        }
      ],
      hasMoreOlder: true,
      nextBeforeCursor: '2026-12-20T09:00:00.000Z'
    });

    const aroundRes = await app.inject({
      method: 'GET',
      url: `/api/v1/pods/${POD_ID}/messages?aroundMessageId=${quotedId}&limit=30`,
      headers: { authorization: 'Bearer valid-test-token' }
    });
    expect(aroundRes.statusCode).toBe(200);
    expect(aroundRes.json().items[0].id).toBe(quotedId);
    expect(podWorkspaceServiceMock.listMessages).toHaveBeenCalledWith(
      expect.anything(),
      POD_ID,
      expect.objectContaining({ aroundMessageId: quotedId, limit: 30 })
    );

    // Deleted/missing original message returns 404
    podWorkspaceServiceMock.listMessages.mockRejectedValueOnce(
      new NotFoundException('The original message is no longer available in this pod.')
    );
    const missingOriginal = await app.inject({
      method: 'GET',
      url: `/api/v1/pods/${POD_ID}/messages?aroundMessageId=${quotedId}`,
      headers: { authorization: 'Bearer valid-test-token' }
    });
    expect(missingOriginal.statusCode).toBe(404);
  });

  it('issues short-lived signed access URLs for authorized published Library materials and blocks unauthorized or unconfigured access', async () => {
    libraryServiceMock.getMaterialAccessUrl.mockResolvedValueOnce({
      materialId: MATERIAL_ID,
      courseCode: 'CSC 301',
      courseSlug: 'csc-301',
      title: 'CSC 301 Past Questions 2024/2025',
      kind: 'past_question',
      mimeType: 'application/pdf',
      fileSizeBytes: 512000,
      offlineTtlDays: 60,
      signedUrl: 'https://staging.acadhub.study/api/media/courses/csc-301/pq.pdf?exp=123&sig=xyz',
      expiresAt: '2026-12-21T07:05:00.000Z',
      ttlSeconds: 300
    });

    const okAccess = await app.inject({
      method: 'GET',
      url: `/api/v1/library/materials/${MATERIAL_ID}/access`,
      headers: { authorization: 'Bearer valid-test-token' }
    });
    expect(okAccess.statusCode).toBe(200);
    expect(okAccess.json().ttlSeconds).toBe(300);

    // Unenrolled / revoked student receives 403
    libraryServiceMock.getMaterialAccessUrl.mockRejectedValueOnce(
      new ForbiddenException('You must be enrolled in this course to download its materials.')
    );
    const forbiddenAccess = await app.inject({
      method: 'GET',
      url: `/api/v1/library/materials/${MATERIAL_ID}/access`,
      headers: { authorization: 'Bearer valid-test-token' }
    });
    expect(forbiddenAccess.statusCode).toBe(403);

    // Unconfigured R2 media storage fails cleanly with 503
    libraryServiceMock.getMaterialAccessUrl.mockRejectedValueOnce(
      new ServiceUnavailableException('Offline material downloads are temporarily unavailable.')
    );
    const unconfiguredAccess = await app.inject({
      method: 'GET',
      url: `/api/v1/library/materials/${MATERIAL_ID}/access`,
      headers: { authorization: 'Bearer valid-test-token' }
    });
    expect(unconfiguredAccess.statusCode).toBe(503);
  });

  it('keeps createApiApp factory import valid', () => {
    expect(typeof createApiApp).toBe('function');
  });
});

describe('Private R2 Media Storage Config, Short-Lived Signed TTLs, and R2 Cleanup', () => {
  const BASE_ENV = {
    NODE_ENV: 'development',
    SUPABASE_URL: 'https://dev-example.supabase.co',
    DATABASE_URL: 'postgresql://postgres:testpass@127.0.0.1:5432/postgres'
  };
  const VALID_SECRET = 'a'.repeat(48);

  it('parses explicit MEDIA_STORAGE_BASE_URL, strips trailing /api/media, and derives single HTTPS CORS origin when omitted', () => {
    const explicit = parseApiEnv({
      ...BASE_ENV,
      MEDIA_STORAGE_BASE_URL: 'https://staging.acadhub.study/api/media/',
      R2_MEDIA_SIGNING_SECRET: VALID_SECRET
    });
    expect(explicit.mediaStorage).toEqual({
      baseUrl: 'https://staging.acadhub.study',
      signingSecret: VALID_SECRET
    });

    // Safe fallback to single unambiguous HTTPS CORS_ORIGIN when only R2_MEDIA_SIGNING_SECRET is set
    const derived = parseApiEnv({
      ...BASE_ENV,
      CORS_ORIGIN: 'https://staging.acadhub.study',
      R2_MEDIA_SIGNING_SECRET: VALID_SECRET
    });
    expect(derived.mediaStorage).toEqual({
      baseUrl: 'https://staging.acadhub.study',
      signingSecret: VALID_SECRET
    });

    // Rejects short signing secret even when MEDIA_STORAGE_BASE_URL is omitted
    expect(() =>
      parseApiEnv({
        ...BASE_ENV,
        CORS_ORIGIN: 'https://staging.acadhub.study',
        R2_MEDIA_SIGNING_SECRET: 'too-short'
      })
    ).toThrow(/R2_MEDIA_SIGNING_SECRET/);

    // Rejects ambiguous multiple HTTPS CORS origins without explicit MEDIA_STORAGE_BASE_URL
    expect(() =>
      parseApiEnv({
        ...BASE_ENV,
        CORS_ORIGIN: 'https://staging.acadhub.study,https://other.acadhub.study',
        R2_MEDIA_SIGNING_SECRET: VALID_SECRET
      })
    ).toThrow(/MEDIA_STORAGE_BASE_URL/);
  });

  it('uses tighter 90s TTL for inline in-app viewing (download=false) vs 300s for downloads and performs R2 cleanup on delete or failed insert', async () => {
    const storage = new PodFilesStorageService({
      ...TEST_ENV,
      mediaStorage: {
        baseUrl: 'https://staging.acadhub.study',
        signingSecret: VALID_SECRET
      }
    });
    expect(storage.isConfigured()).toBe(true);

    const beforeMs = Date.now();
    const inlineSigned = storage.createSignedDownloadUrl({
      objectKey: `pods/${POD_ID}/00000000-0000-4000-8000-000000000001.pdf`,
      filename: 'notes.pdf',
      download: false
    });
    const downloadSigned = storage.createSignedDownloadUrl({
      objectKey: `pods/${POD_ID}/00000000-0000-4000-8000-000000000001.pdf`,
      filename: 'notes.pdf',
      download: true
    });

    expect(inlineSigned.url).not.toContain('download=1');
    expect(downloadSigned.url).toContain('download=1');

    const inlineDeltaSec = Math.round((Date.parse(inlineSigned.expiresAt) - beforeMs) / 1000);
    const downloadDeltaSec = Math.round((Date.parse(downloadSigned.expiresAt) - beforeMs) / 1000);
    expect(inlineDeltaSec).toBeGreaterThanOrEqual(POD_FILE_INLINE_VIEW_TTL_SECONDS - 2);
    expect(inlineDeltaSec).toBeLessThanOrEqual(POD_FILE_INLINE_VIEW_TTL_SECONDS + 2);
    expect(downloadDeltaSec).toBeGreaterThanOrEqual(POD_FILE_SIGNED_URL_TTL_SECONDS - 2);
    expect(downloadDeltaSec).toBeLessThanOrEqual(POD_FILE_SIGNED_URL_TTL_SECONDS + 2);

    // Verify PodWorkspaceService cleans up R2 object when DB metadata insert fails (no orphans)
    const uploadObjectSpy = vi.spyOn(storage, 'uploadObject').mockResolvedValue(undefined);
    const deleteObjectSpy = vi.spyOn(storage, 'deleteObject').mockResolvedValue(undefined);

    let callNum = 0;
    const fakeDb = {
      withUserContext: vi.fn(async (_user: unknown, _fn: unknown): Promise<unknown> => {
        callNum += 1;
        if (callNum === 1) {
          // Membership pre-check succeeds
          return {
            podId: POD_ID,
            courseOfferingId: '11111111-1111-4111-8111-111111111112',
            canonicalCourseId: '11111111-1111-4111-8111-111111111113',
            status: 'active',
            isCreator: true
          };
        }
        // Second transaction (DB insert) fails -> must trigger compensating R2 deleteObject
        throw new Error('simulated DB insert failure');
      })
    };

    const workspaceService = new PodWorkspaceService(
      fakeDb as unknown as DatabaseService,
      storage
    );
    const fakeUser = {
      id: USER_ID,
      email: 'student@acadhub.study',
      role: 'authenticated' as const,
      amr: ['pwd'],
      algorithm: 'ES256' as const,
      expiresAt: Math.floor(Date.now() / 1000) + 3600
    };

    // Stub requireActivePodMember via spy on prototype-accessible private check by having tx return member + pod
    const requireActiveSpy = vi
      .spyOn(workspaceService as unknown as { requireActivePodMember: () => Promise<unknown> }, 'requireActivePodMember')
      .mockResolvedValue({
        podId: POD_ID,
        courseOfferingId: '11111111-1111-4111-8111-111111111112',
        canonicalCourseId: '11111111-1111-4111-8111-111111111113',
        status: 'active',
        isCreator: true
      });

    await expect(
      workspaceService.uploadFile(fakeUser, POD_ID, {
        buffer: Buffer.from('%PDF-1.7\n1 0 obj\n<<>>\nendobj\n', 'ascii'),
        rawFilename: 'week4.pdf',
        rawTitle: 'Week 4 Notes'
      })
    ).rejects.toThrow('simulated DB insert failure');

    expect(uploadObjectSpy).toHaveBeenCalledTimes(1);
    const uploadedKey = uploadObjectSpy.mock.calls[0]?.[0]?.objectKey;
    expect(uploadedKey).toMatch(new RegExp(`^pods/${POD_ID}/[0-9a-f-]+\\.pdf$`));
    expect(deleteObjectSpy).toHaveBeenCalledWith(uploadedKey);

    // Verify deleteFile deletes metadata and invokes deleteObject on the stored private R2 key
    deleteObjectSpy.mockClear();
    const storedKey = `pods/${POD_ID}/99999999-9999-4999-8999-999999999999.pdf`;
    fakeDb.withUserContext.mockImplementationOnce(async () => storedKey);
    const deleted = await workspaceService.deleteFile(
      fakeUser,
      POD_ID,
      '99999999-9999-4999-8999-999999999999'
    );
    expect(deleted).toEqual({
      id: '99999999-9999-4999-8999-999999999999',
      removed: true
    });
    expect(deleteObjectSpy).toHaveBeenCalledWith(storedKey);

    requireActiveSpy.mockRestore();
    uploadObjectSpy.mockRestore();
    deleteObjectSpy.mockRestore();
  });
});
