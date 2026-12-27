import 'reflect-metadata';
import { ForbiddenException } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_API_HOST,
  DEFAULT_API_PORT,
  DEFAULT_CORS_ORIGIN,
  DEFAULT_DATABASE_POOL_MAX,
  DEFAULT_SUPABASE_JWT_AUDIENCE,
  type ApiEnvConfig
} from '../src/config/env';
import { DatabaseService } from '../src/database/database.service';
import type { AuthenticatedUser } from '../src/modules/auth/auth.types';
import { SupabaseAuthGuard } from '../src/modules/auth/supabase-auth.guard';
import { isVerifiedMaterialOwner, LibraryService } from '../src/modules/library/library.service';
import { PodFilesStorageService } from '../src/modules/pods/pod-files-storage.service';
import { PodWorkspaceService } from '../src/modules/pods/pod-workspace.service';

const OWNER_ID = '11111111-1111-4111-8111-111111111111';
const NON_OWNER_ENROLLED_ID = '22222222-2222-4222-8222-222222222222';
const UNENROLLED_ID = '33333333-3333-4333-8333-333333333333';
const CANONICAL_ID = '44444444-4444-4444-8444-444444444444';
const OFFERING_ID = '55555555-5555-4555-8555-555555555555';
const MATERIAL_OWNED_ID = '66666666-6666-4666-8666-666666666666';
const MATERIAL_NULL_OWNER_ID = '77777777-7777-4777-8777-777777777777';
const POD_ID = '88888888-8888-4888-8888-888888888888';
const POD_FILE_ID = '99999999-9999-4999-8999-999999999999';

const SAMPLE_PDF_BYTES = Buffer.from('%PDF-1.7\n1 0 obj\n<<>>\nendobj\n%%EOF\n', 'ascii');
const MEDIA_SECRET = 'z'.repeat(48);

const TEST_ENV: ApiEnvConfig = {
  nodeEnv: 'test',
  host: DEFAULT_API_HOST,
  port: DEFAULT_API_PORT,
  corsOrigins: [DEFAULT_CORS_ORIGIN],
  enableApiDocs: false,
  mediaStorage: {
    baseUrl: 'https://staging.acadhub.study',
    signingSecret: MEDIA_SECRET
  },
  supabaseUrl: 'https://perm-test.supabase.co',
  supabaseIssuer: 'https://perm-test.supabase.co/auth/v1',
  supabaseJwksUrl: 'https://perm-test.supabase.co/auth/v1/.well-known/jwks.json',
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

function makeUser(id: string): AuthenticatedUser {
  return {
    id,
    email: `${id.slice(0, 8)}@acadhub.study`,
    role: 'authenticated',
    algorithm: 'ES256',
    expiresAt: Math.floor(Date.now() / 1000) + 3600
  };
}

/**
 * Builds a minimal in-memory Drizzle-like chain stub for `LibraryService.authorizeCourseMaterial`
 * so tests exercise the REAL ownership, enrollment, null-uploader, and range-streaming code paths.
 */
function buildLibraryDbStub(params: {
  materialRow: {
    id: string;
    canonicalCourseId: string;
    courseOfferingId: string | null;
    title: string;
    r2ObjectKey: string;
    mimeType: string;
    fileSizeBytes: number;
    offlineTtlDays: number;
    uploadedBy: string | null;
    isPublished: boolean;
  } | null;
  enrolledUserIds: Set<string>;
}): DatabaseService {
  const withUserContext = vi.fn(async (user: AuthenticatedUser, fn: (tx: unknown) => Promise<unknown>) => {
    let selectCall = 0;
    const tx = {
      select: () => {
        selectCall += 1;
        const callIndex = selectCall;
        const chain = {
          from: () => chain,
          innerJoin: () => chain,
          where: () => {
            if (callIndex === 2) {
              // Second select in authorizeCourseMaterial: student_courses enrollment lookup
              return Promise.resolve(
                params.enrolledUserIds.has(user.id)
                  ? [{ courseOfferingId: OFFERING_ID, canonicalCourseId: CANONICAL_ID }]
                  : []
              );
            }
            return chain;
          },
          limit: () => Promise.resolve(params.materialRow ? [params.materialRow] : [])
        };
        return chain;
      }
    };
    return fn(tx);
  });

  return { withUserContext } as unknown as DatabaseService;
}

describe('Course Material Ownership, Protected Inline Reading & Controlled Offline Access', () => {
  it('enforces exact ownership & enrollment rules across /view, /offline, /download, and /access (including null uploaded_by)', async () => {
    const storage = new PodFilesStorageService(TEST_ENV);
    const fetchBytesSpy = vi.spyOn(storage, 'fetchObjectBytes').mockImplementation(async (args) => {
      if (args.rangeHeader === 'bytes=0-7') {
        const slice = SAMPLE_PDF_BYTES.subarray(0, 8);
        return {
          status: 206,
          buffer: slice,
          contentType: 'application/pdf',
          contentLength: slice.byteLength,
          contentRange: `bytes 0-7/${SAMPLE_PDF_BYTES.byteLength}`,
          acceptRanges: 'bytes'
        };
      }
      return {
        status: 200,
        buffer: SAMPLE_PDF_BYTES,
        contentType: 'application/pdf',
        contentLength: SAMPLE_PDF_BYTES.byteLength,
        contentRange: null,
        acceptRanges: 'bytes'
      };
    });

    const ownedMaterialRow = {
      id: MATERIAL_OWNED_ID,
      canonicalCourseId: CANONICAL_ID,
      courseOfferingId: OFFERING_ID,
      title: 'CSC 301 Sample Study Guide',
      r2ObjectKey: 'courses/csc-301/staging-sample-study-guide.pdf',
      mimeType: 'application/pdf',
      fileSizeBytes: SAMPLE_PDF_BYTES.byteLength,
      offlineTtlDays: 60,
      uploadedBy: OWNER_ID,
      isPublished: true
    };

    const enrolledSet = new Set([OWNER_ID, NON_OWNER_ENROLLED_ID]);
    const service = new LibraryService(
      buildLibraryDbStub({ materialRow: ownedMaterialRow, enrolledUserIds: enrolledSet }),
      storage
    );

    const owner = makeUser(OWNER_ID);
    const enrolledNonOwner = makeUser(NON_OWNER_ENROLLED_ID);
    const unenrolled = makeUser(UNENROLLED_ID);

    // 1. Owner reads own material (full + authorized Range request)
    const ownerView = await service.streamMaterialForView(owner, MATERIAL_OWNED_ID);
    expect(ownerView.accessMode).toBe('view');
    expect(ownerView.media.status).toBe(200);
    expect(ownerView.media.buffer.equals(SAMPLE_PDF_BYTES)).toBe(true);

    const ownerRange = await service.streamMaterialForView(owner, MATERIAL_OWNED_ID, 'bytes=0-7');
    expect(ownerRange.media.status).toBe(206);
    expect(ownerRange.media.contentRange).toBe(`bytes 0-7/${SAMPLE_PDF_BYTES.byteLength}`);

    // 2. Owner downloads original PDF & can use /access
    const ownerDownload = await service.streamMaterialForOwnerDownload(owner, MATERIAL_OWNED_ID);
    expect(ownerDownload.accessMode).toBe('download');
    expect(ownerDownload.filename).toContain('.pdf');

    const ownerAccess = await service.getMaterialAccessUrl(owner, MATERIAL_OWNED_ID, true);
    expect(ownerAccess.url).toContain('/api/media/');

    // 3. Owner saves own material offline
    const ownerOffline = await service.streamMaterialForOffline(owner, MATERIAL_OWNED_ID);
    expect(ownerOffline.accessMode).toBe('offline');

    // 4. Enrolled non-owner reads material in-app (no signed R2 URL returned)
    const nonOwnerView = await service.streamMaterialForView(enrolledNonOwner, MATERIAL_OWNED_ID);
    expect(nonOwnerView.accessMode).toBe('view');
    expect(nonOwnerView.media.status).toBe(200);

    // 5. Enrolled non-owner saves material offline (Revised Offline Access Rule)
    const nonOwnerOffline = await service.streamMaterialForOffline(
      enrolledNonOwner,
      MATERIAL_OWNED_ID
    );
    expect(nonOwnerOffline.accessMode).toBe('offline');

    // 6. Enrolled non-owner CANNOT download original OR request signed /access URL -> 403
    await expect(
      service.streamMaterialForOwnerDownload(enrolledNonOwner, MATERIAL_OWNED_ID)
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      service.getMaterialAccessUrl(enrolledNonOwner, MATERIAL_OWNED_ID, true)
    ).rejects.toBeInstanceOf(ForbiddenException);

    // 7. Unenrolled student CANNOT read, save offline, or download -> 403
    await expect(service.streamMaterialForView(unenrolled, MATERIAL_OWNED_ID)).rejects.toBeInstanceOf(
      ForbiddenException
    );
    await expect(
      service.streamMaterialForOffline(unenrolled, MATERIAL_OWNED_ID)
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      service.streamMaterialForOwnerDownload(unenrolled, MATERIAL_OWNED_ID)
    ).rejects.toBeInstanceOf(ForbiddenException);

    // 8. Material with uploaded_by = NULL: NO ONE can download original (/download & /access -> 403),
    //    while enrolled students can still read in-app and save offline.
    const nullOwnerService = new LibraryService(
      buildLibraryDbStub({
        materialRow: { ...ownedMaterialRow, id: MATERIAL_NULL_OWNER_ID, uploadedBy: null },
        enrolledUserIds: enrolledSet
      }),
      storage
    );

    const nullOwnerView = await nullOwnerService.streamMaterialForView(owner, MATERIAL_NULL_OWNER_ID);
    expect(nullOwnerView.media.status).toBe(200);
    const nullOwnerOffline = await nullOwnerService.streamMaterialForOffline(
      enrolledNonOwner,
      MATERIAL_NULL_OWNER_ID
    );
    expect(nullOwnerOffline.accessMode).toBe('offline');

    await expect(
      nullOwnerService.streamMaterialForOwnerDownload(owner, MATERIAL_NULL_OWNER_ID)
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      nullOwnerService.getMaterialAccessUrl(owner, MATERIAL_NULL_OWNER_ID, true)
    ).rejects.toBeInstanceOf(ForbiddenException);

    fetchBytesSpy.mockRestore();
  });

  it('returns accurate isOwner and canDownloadOriginal flags from LibraryService.getOverview for owner, enrolled non-owner, and null-uploader records', async () => {
    expect(isVerifiedMaterialOwner(OWNER_ID, OWNER_ID)).toBe(true);
    expect(isVerifiedMaterialOwner(OWNER_ID.toUpperCase(), OWNER_ID)).toBe(true);
    expect(isVerifiedMaterialOwner(OWNER_ID, NON_OWNER_ENROLLED_ID)).toBe(false);
    expect(isVerifiedMaterialOwner(null, OWNER_ID)).toBe(false);
    expect(isVerifiedMaterialOwner(undefined, OWNER_ID)).toBe(false);
    expect(isVerifiedMaterialOwner('', '')).toBe(false);

    const materialRows = [
      {
        id: MATERIAL_OWNED_ID,
        canonicalCourseId: CANONICAL_ID,
        courseOfferingId: OFFERING_ID,
        title: 'CSC 301 Staging Sample Study Guide',
        kind: 'handout' as const,
        academicSession: '2025/2026',
        r2ObjectKey: 'courses/csc-301/staging-sample-study-guide.pdf',
        mimeType: 'application/pdf',
        fileSizeBytes: SAMPLE_PDF_BYTES.byteLength,
        uploadedBy: OWNER_ID,
        offlineTtlDays: 60,
        createdAt: new Date('2026-12-21T12:00:00.000Z')
      },
      {
        id: MATERIAL_NULL_OWNER_ID,
        canonicalCourseId: CANONICAL_ID,
        courseOfferingId: OFFERING_ID,
        title: 'Legacy Unowned Handout',
        kind: 'handout' as const,
        academicSession: '2025/2026',
        r2ObjectKey: 'courses/csc-301/legacy-handout.pdf',
        mimeType: 'application/pdf',
        fileSizeBytes: SAMPLE_PDF_BYTES.byteLength,
        uploadedBy: null,
        offlineTtlDays: 60,
        createdAt: new Date('2026-12-20T12:00:00.000Z')
      }
    ];

    const overviewDbStub = {
      withUserContext: vi.fn(async (_user: AuthenticatedUser, fn: (tx: unknown) => Promise<unknown>) => {
        let selectCall = 0;
        const tx = {
          execute: vi.fn(async () => ({ rows: [] })),
          select: () => {
            selectCall += 1;
            const callIndex = selectCall;
            const chain = {
              from: () => chain,
              innerJoin: () => chain,
              leftJoin: () => chain,
              where: () => {
                if (callIndex === 1) {
                  return Promise.resolve([
                    {
                      courseOfferingId: OFFERING_ID,
                      canonicalCourseId: CANONICAL_ID,
                      courseCode: 'CSC 301',
                      courseTitle: 'Data Structures & Algorithms',
                      canonicalCode: 'CSC 301'
                    }
                  ]);
                }
                return chain;
              },
              orderBy: () => {
                if (callIndex === 2 || callIndex === 3) return Promise.resolve([]);
                if (callIndex === 4) return Promise.resolve(materialRows);
                return Promise.resolve([]);
              }
            };
            return chain;
          }
        };
        return fn(tx);
      })
    } as unknown as DatabaseService;

    const service = new LibraryService(overviewDbStub, new PodFilesStorageService(TEST_ENV));

    const ownerOverview = await service.getOverview(makeUser(OWNER_ID));
    expect(ownerOverview.materials).toHaveLength(2);
    const ownerOwnedMat = ownerOverview.materials.find((m) => m.id === MATERIAL_OWNED_ID);
    const ownerNullMat = ownerOverview.materials.find((m) => m.id === MATERIAL_NULL_OWNER_ID);
    expect(ownerOwnedMat).toMatchObject({
      isOwner: true,
      canView: true,
      canSaveOffline: true,
      canDownloadOriginal: true,
      downloadAvailable: true
    });
    expect(ownerNullMat).toMatchObject({
      isOwner: false,
      canView: true,
      canSaveOffline: true,
      canDownloadOriginal: false,
      downloadAvailable: false
    });

    const nonOwnerOverview = await service.getOverview(makeUser(NON_OWNER_ENROLLED_ID));
    expect(nonOwnerOverview.materials).toHaveLength(2);
    for (const mat of nonOwnerOverview.materials) {
      expect(mat).toMatchObject({
        isOwner: false,
        canView: true,
        canSaveOffline: true,
        canDownloadOriginal: false,
        downloadAvailable: false
      });
    }
  });

  it('enforces uploader-only original download on Course Pod uploaded files while allowing members to view and save PDFs offline', async () => {
    const storage = new PodFilesStorageService(TEST_ENV);
    const fetchBytesSpy = vi.spyOn(storage, 'fetchObjectBytes').mockResolvedValue({
      status: 200,
      buffer: SAMPLE_PDF_BYTES,
      contentType: 'application/pdf',
      contentLength: SAMPLE_PDF_BYTES.byteLength,
      contentRange: null,
      acceptRanges: 'bytes'
    });

    const members = new Set([OWNER_ID, NON_OWNER_ENROLLED_ID]);
    const fakeDb = {
      withUserContext: vi.fn(async (_user: AuthenticatedUser, fn: (tx: unknown) => Promise<unknown>) => {
        const tx = {
          select: () => ({
            from: () => ({
              where: () => ({
                limit: () =>
                  Promise.resolve([
                    {
                      id: POD_FILE_ID,
                      originalFilename: 'week4.pdf',
                      storageObjectKey: `pods/${POD_ID}/${POD_FILE_ID}.pdf`,
                      mimeType: 'application/pdf',
                      fileSizeBytes: SAMPLE_PDF_BYTES.byteLength,
                      uploadedBy: OWNER_ID
                    }
                  ])
              })
            })
          })
        };
        return fn(tx);
      })
    };

    const podService = new PodWorkspaceService(fakeDb as unknown as DatabaseService, storage);
    const memberSpy = vi
      .spyOn(
        podService as unknown as { requirePodMember: (tx: unknown, uid: string) => Promise<unknown> },
        'requirePodMember'
      )
      .mockImplementation(async (_tx, uid: string) => {
        if (!members.has(uid)) {
          throw new ForbiddenException('Only current members of this Course Pod can access files.');
        }
        return {
          podId: POD_ID,
          courseOfferingId: OFFERING_ID,
          canonicalCourseId: CANONICAL_ID,
          status: 'active',
          isCreator: uid === OWNER_ID
        };
      });

    const owner = makeUser(OWNER_ID);
    const otherMember = makeUser(NON_OWNER_ENROLLED_ID);
    const outsider = makeUser(UNENROLLED_ID);

    // Other pod member can view & save PDF offline, but CANNOT download original or call /access
    expect((await podService.streamFileForView(otherMember, POD_ID, POD_FILE_ID)).accessMode).toBe(
      'view'
    );
    expect(
      (await podService.streamFileForOffline(otherMember, POD_ID, POD_FILE_ID)).accessMode
    ).toBe('offline');
    await expect(
      podService.streamFileForOwnerDownload(otherMember, POD_ID, POD_FILE_ID)
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      podService.getFileAccessUrl(otherMember, POD_ID, POD_FILE_ID, true)
    ).rejects.toBeInstanceOf(ForbiddenException);

    // Uploader can download original
    expect(
      (await podService.streamFileForOwnerDownload(owner, POD_ID, POD_FILE_ID)).accessMode
    ).toBe('download');

    // Non-member / revoked member blocked everywhere
    await expect(podService.streamFileForView(outsider, POD_ID, POD_FILE_ID)).rejects.toBeInstanceOf(
      ForbiddenException
    );

    memberSpy.mockRestore();
    fetchBytesSpy.mockRestore();
  });
});

describe('HTTP Endpoint Security: Unauthenticated 401, Forged Owner IDs, Inline Headers & Range Auth', () => {
  let app: NestFastifyApplication;
  let realAuthApp: NestFastifyApplication;

  const storage = new PodFilesStorageService(TEST_ENV);
  const enrolledSet = new Set([OWNER_ID, NON_OWNER_ENROLLED_ID]);

  beforeAll(async () => {
    vi.spyOn(storage, 'fetchObjectBytes').mockImplementation(async (args) => {
      if (args.rangeHeader === 'bytes=0-3') {
        return {
          status: 206,
          buffer: SAMPLE_PDF_BYTES.subarray(0, 4),
          contentType: 'application/pdf',
          contentLength: 4,
          contentRange: `bytes 0-3/${SAMPLE_PDF_BYTES.byteLength}`,
          acceptRanges: 'bytes'
        };
      }
      return {
        status: 200,
        buffer: SAMPLE_PDF_BYTES,
        contentType: 'application/pdf',
        contentLength: SAMPLE_PDF_BYTES.byteLength,
        contentRange: null,
        acceptRanges: 'bytes'
      };
    });

    const ownedMaterialRow = {
      id: MATERIAL_OWNED_ID,
      canonicalCourseId: CANONICAL_ID,
      courseOfferingId: OFFERING_ID,
      title: 'CSC 301 Sample Study Guide',
      r2ObjectKey: 'courses/csc-301/staging-sample-study-guide.pdf',
      mimeType: 'application/pdf',
      fileSizeBytes: SAMPLE_PDF_BYTES.byteLength,
      offlineTtlDays: 60,
      uploadedBy: OWNER_ID,
      isPublished: true
    };

    const libraryService = new LibraryService(
      buildLibraryDbStub({ materialRow: ownedMaterialRow, enrolledUserIds: enrolledSet }),
      storage
    );

    const { Test } = await import('@nestjs/testing');
    const { FastifyAdapter } = await import('@nestjs/platform-fastify');
    const { AppModule } = await import('../src/app.module');
    const { configureApiApp } = await import('../src/app.factory');

    // App 1: Multi-user token guard testing owner, enrolled non-owner, and unenrolled callers
    const multiUserGuard = {
      canActivate: (ctx: { switchToHttp: () => { getRequest: () => Record<string, unknown> } }) => {
        const req = ctx.switchToHttp().getRequest();
        const auth = ((req.headers ?? {}) as Record<string, string | undefined>).authorization;
        if (auth === 'Bearer owner-token') {
          req.user = makeUser(OWNER_ID);
          return true;
        }
        if (auth === 'Bearer non-owner-token') {
          req.user = makeUser(NON_OWNER_ENROLLED_ID);
          return true;
        }
        if (auth === 'Bearer unenrolled-token') {
          req.user = makeUser(UNENROLLED_ID);
          return true;
        }
        return false;
      }
    };

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule.forRoot(TEST_ENV)]
    })
      .overrideGuard(SupabaseAuthGuard)
      .useValue(multiUserGuard)
      .overrideProvider(DatabaseService)
      .useValue({ withUserContext: vi.fn(), withAnonymousContext: vi.fn(), checkConnection: vi.fn() })
      .overrideProvider(LibraryService)
      .useValue(libraryService)
      .compile();

    app = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
    configureApiApp(app, TEST_ENV);
    await app.init();
    await app.getHttpAdapter().getInstance().ready();

    // App 2: REAL SupabaseAuthGuard proving missing/expired/invalid JWTs return HTTP 401
    const realAuthModule = await Test.createTestingModule({
      imports: [AppModule.forRoot(TEST_ENV)]
    })
      .overrideProvider(DatabaseService)
      .useValue({ withUserContext: vi.fn(), withAnonymousContext: vi.fn(), checkConnection: vi.fn() })
      .compile();

    realAuthApp = realAuthModule.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
    configureApiApp(realAuthApp, TEST_ENV);
    await realAuthApp.init();
    await realAuthApp.getHttpAdapter().getInstance().ready();
  });

  afterAll(async () => {
    await Promise.all([app?.close(), realAuthApp?.close()]);
  });

  it('returns 401 Unauthorized for unauthenticated or expired/invalid JWT requests across all material endpoints', async () => {
    for (const suffix of ['view', 'offline', 'download', 'access']) {
      const noAuth = await realAuthApp.inject({
        method: 'GET',
        url: `/api/v1/library/materials/${MATERIAL_OWNED_ID}/${suffix}`
      });
      expect(noAuth.statusCode).toBe(401);

      const badJwt = await realAuthApp.inject({
        method: 'GET',
        url: `/api/v1/library/materials/${MATERIAL_OWNED_ID}/${suffix}`,
        headers: { authorization: 'Bearer invalid.expired.jwt' }
      });
      expect(badJwt.statusCode).toBe(401);
    }
  });

  it('enforces inline headers, authorized Range requests, uploader-only download, and ignores forged owner IDs', async () => {
    // Enrolled non-owner reads inline (no R2 object key or signed URL in response/headers)
    const viewRes = await app.inject({
      method: 'GET',
      url: `/api/v1/library/materials/${MATERIAL_OWNED_ID}/view`,
      headers: { authorization: 'Bearer non-owner-token' }
    });
    expect(viewRes.statusCode).toBe(200);
    expect(viewRes.headers['content-disposition']).toBe('inline');
    expect(String(viewRes.headers['cache-control'])).toContain('no-store');
    expect(String(viewRes.headers['vary']).toLowerCase()).toContain('authorization');
    expect(viewRes.headers['x-acadhub-access-mode']).toBe('view');
    expect(JSON.stringify(viewRes.headers)).not.toContain('courses/csc-301/');
    expect(JSON.stringify(viewRes.headers)).not.toContain('/api/media/');

    // Enrolled non-owner authorized Range request succeeds (206), unenrolled Range request fails (403)
    const rangeOk = await app.inject({
      method: 'GET',
      url: `/api/v1/library/materials/${MATERIAL_OWNED_ID}/view`,
      headers: { authorization: 'Bearer non-owner-token', range: 'bytes=0-3' }
    });
    expect(rangeOk.statusCode).toBe(206);
    expect(rangeOk.headers['content-range']).toBe(`bytes 0-3/${SAMPLE_PDF_BYTES.byteLength}`);

    const rangeDenied = await app.inject({
      method: 'GET',
      url: `/api/v1/library/materials/${MATERIAL_OWNED_ID}/view`,
      headers: { authorization: 'Bearer unenrolled-token', range: 'bytes=0-3' }
    });
    expect(rangeDenied.statusCode).toBe(403);

    // Enrolled non-owner saves offline (200 inline, NOT attachment)
    const offlineOk = await app.inject({
      method: 'GET',
      url: `/api/v1/library/materials/${MATERIAL_OWNED_ID}/offline`,
      headers: { authorization: 'Bearer non-owner-token' }
    });
    expect(offlineOk.statusCode).toBe(200);
    expect(offlineOk.headers['content-disposition']).toBe('inline');
    expect(offlineOk.headers['x-acadhub-access-mode']).toBe('offline');

    // Enrolled non-owner with forged owner query params & headers is STILL rejected with 403 on /download & /access
    const forgedDownload = await app.inject({
      method: 'GET',
      url: `/api/v1/library/materials/${MATERIAL_OWNED_ID}/download?uploadedBy=${OWNER_ID}&userId=${OWNER_ID}`,
      headers: {
        authorization: 'Bearer non-owner-token',
        'x-owner-id': OWNER_ID,
        'x-user-id': OWNER_ID
      }
    });
    expect(forgedDownload.statusCode).toBe(403);

    const forgedAccess = await app.inject({
      method: 'GET',
      url: `/api/v1/library/materials/${MATERIAL_OWNED_ID}/access?uploadedBy=${OWNER_ID}`,
      headers: { authorization: 'Bearer non-owner-token' }
    });
    expect(forgedAccess.statusCode).toBe(403);

    // Actual verified owner downloads original PDF with attachment disposition
    const ownerDownload = await app.inject({
      method: 'GET',
      url: `/api/v1/library/materials/${MATERIAL_OWNED_ID}/download`,
      headers: { authorization: 'Bearer owner-token' }
    });
    expect(ownerDownload.statusCode).toBe(200);
    expect(String(ownerDownload.headers['content-disposition'])).toContain('attachment; filename=');
    expect(ownerDownload.headers['x-acadhub-access-mode']).toBe('download');
  });
});
