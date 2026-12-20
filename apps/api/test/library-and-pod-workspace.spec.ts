import 'reflect-metadata';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ForbiddenException } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApiApp } from '../src/app.factory';
import {
  DEFAULT_API_HOST,
  DEFAULT_API_PORT,
  DEFAULT_CORS_ORIGIN,
  DEFAULT_DATABASE_POOL_MAX,
  DEFAULT_SUPABASE_JWT_AUDIENCE,
  type ApiEnvConfig
} from '../src/config/env';
import { DatabaseService } from '../src/database/database.service';
import { SupabaseAuthGuard } from '../src/modules/auth/supabase-auth.guard';
import { LibraryService } from '../src/modules/library/library.service';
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

describe('Library & Course Pod Workspace API Contracts and Authorization', () => {
  let app: NestFastifyApplication;

  const libraryServiceMock = {
    getOverview: vi.fn(),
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

  it('keeps createApiApp factory import valid', () => {
    expect(typeof createApiApp).toBe('function');
  });
});
