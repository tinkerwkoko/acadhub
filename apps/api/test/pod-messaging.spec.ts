import 'reflect-metadata';
import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
  PayloadTooLargeException
} from '@nestjs/common';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../src/app.module';
import { configureApiApp } from '../src/app.factory';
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
import {
  inspectAndValidatePodMessageMediaBuffer,
  MAX_POD_MESSAGE_IMAGE_BYTES,
  MAX_POD_MESSAGE_VOICE_BYTES,
  PodFilesStorageService
} from '../src/modules/pods/pod-files-storage.service';
import { PodWorkspaceService } from '../src/modules/pods/pod-workspace.service';
import { PodsService } from '../src/modules/pods/pods.service';
import { editPodMessageSchema, sendPodMessageSchema } from '../src/modules/pods/pod-workspace.types';

const MEMBER_A = '11111111-1111-4111-8111-111111111111';
const MEMBER_B = '22222222-2222-4222-8222-222222222222';
const NON_MEMBER = '33333333-3333-4333-8333-333333333333';
const POD_ID = '44444444-4444-4444-8444-444444444444';
const THREAD_ID = '55555555-5555-4555-8555-555555555555';
const CANONICAL_ID = '66666666-6666-4666-8666-666666666666';
const OFFERING_ID = '77777777-7777-4777-8777-777777777777';
const MSG_A_ID = '88888888-8888-4888-8888-888888888888';
const ATT_IMG_ID = '99999999-9999-4999-8999-999999999999';
const ATT_VOICE_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x01]);
const JPEG_MAGIC = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const WEBP_MAGIC = Buffer.from('RIFF\x24\x00\x00\x00WEBPVP8 ', 'binary');
const WEBM_MAGIC = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86, 0x81]);
const OGG_MAGIC = Buffer.from('OggS\x00\x02\x00\x00', 'binary');
const M4A_MAGIC = Buffer.from('\x00\x00\x00\x18ftypM4A \x00\x00\x00\x00', 'binary');
const WAV_MAGIC = Buffer.from('RIFF\x24\x00\x00\x00WAVEfmt ', 'binary');
const MP3_MAGIC = Buffer.from('ID3\x03\x00\x00\x00\x00\x00\x00', 'binary');

const TEST_ENV: ApiEnvConfig = {
  nodeEnv: 'test',
  host: DEFAULT_API_HOST,
  port: DEFAULT_API_PORT,
  corsOrigins: [DEFAULT_CORS_ORIGIN],
  enableApiDocs: false,
  mediaStorage: {
    baseUrl: 'https://staging.acadhub.study',
    signingSecret: 's'.repeat(48)
  },
  supabaseUrl: 'https://pod-msg-test.supabase.co',
  supabaseIssuer: 'https://pod-msg-test.supabase.co/auth/v1',
  supabaseJwksUrl: 'https://pod-msg-test.supabase.co/auth/v1/.well-known/jwks.json',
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

describe('Module 4: Course Pod Messaging Media Validation, Schemas & Authorization', () => {
  it('validates image and voice-note magic bytes and enforces 5 MB size caps', () => {
    expect(inspectAndValidatePodMessageMediaBuffer(PNG_MAGIC, 'board.png', 'image').mimeType).toBe(
      'image/png'
    );
    expect(inspectAndValidatePodMessageMediaBuffer(JPEG_MAGIC, 'notes.jpg', 'image').mimeType).toBe(
      'image/jpeg'
    );
    expect(inspectAndValidatePodMessageMediaBuffer(WEBP_MAGIC, 'shot.webp', 'image').mimeType).toBe(
      'image/webp'
    );

    expect(
      inspectAndValidatePodMessageMediaBuffer(WEBM_MAGIC, 'voice.webm', 'voice_note').mimeType
    ).toBe('audio/webm');
    expect(
      inspectAndValidatePodMessageMediaBuffer(OGG_MAGIC, 'voice.ogg', 'voice_note').mimeType
    ).toBe('audio/ogg');
    expect(
      inspectAndValidatePodMessageMediaBuffer(M4A_MAGIC, 'voice.m4a', 'voice_note').mimeType
    ).toBe('audio/mp4');
    expect(
      inspectAndValidatePodMessageMediaBuffer(WAV_MAGIC, 'voice.wav', 'voice_note').mimeType
    ).toBe('audio/wav');
    expect(
      inspectAndValidatePodMessageMediaBuffer(MP3_MAGIC, 'voice.mp3', 'voice_note').mimeType
    ).toBe('audio/mpeg');

    // Reject HTML/SVG disguised as image or audio
    const evilSvg = Buffer.from('<svg onload="alert(1)"></svg>', 'utf8');
    expect(() => inspectAndValidatePodMessageMediaBuffer(evilSvg, 'fake.png', 'image')).toThrow(
      BadRequestException
    );
    expect(() =>
      inspectAndValidatePodMessageMediaBuffer(evilSvg, 'fake.webm', 'voice_note')
    ).toThrow(BadRequestException);

    // Reject empty and > 5 MB payloads
    expect(() =>
      inspectAndValidatePodMessageMediaBuffer(Buffer.alloc(0), 'empty.png', 'image')
    ).toThrow(BadRequestException);
    expect(() =>
      inspectAndValidatePodMessageMediaBuffer(
        Buffer.concat([PNG_MAGIC, Buffer.alloc(MAX_POD_MESSAGE_IMAGE_BYTES)]),
        'huge.png',
        'image'
      )
    ).toThrow(PayloadTooLargeException);
    expect(() =>
      inspectAndValidatePodMessageMediaBuffer(
        Buffer.concat([WEBM_MAGIC, Buffer.alloc(MAX_POD_MESSAGE_VOICE_BYTES)]),
        'huge.webm',
        'voice_note'
      )
    ).toThrow(PayloadTooLargeException);
  });

  it('validates sendPodMessageSchema and editPodMessageSchema constraints', () => {
    expect(sendPodMessageSchema.safeParse({ body: 'Hello pod' }).success).toBe(true);
    expect(
      sendPodMessageSchema.safeParse({ body: '', attachmentIds: [ATT_IMG_ID] }).success
    ).toBe(true);
    expect(
      sendPodMessageSchema.safeParse({
        body: 'Check this',
        attachmentIds: [ATT_IMG_ID],
        clientMutationId: 'msg_12345678'
      }).success
    ).toBe(true);

    // Reject empty message without attachments
    expect(sendPodMessageSchema.safeParse({ body: '   ', attachmentIds: [] }).success).toBe(false);
    // Reject > 4 attachments
    expect(
      sendPodMessageSchema.safeParse({
        body: '',
        attachmentIds: [
          ATT_IMG_ID,
          ATT_VOICE_ID,
          MSG_A_ID,
          POD_ID,
          THREAD_ID
        ]
      }).success
    ).toBe(false);

    expect(editPodMessageSchema.safeParse({ body: 'Updated text' }).success).toBe(true);
    expect(editPodMessageSchema.safeParse({ body: '   ' }).success).toBe(false);
  });

  it('rejects non-member access, cross-user edit/delete, voice-note editing, and cross-pod media streaming', async () => {
    const members = new Set([MEMBER_A, MEMBER_B]);

    const buildDb = (handlers: {
      existingMessage?: {
        id: string;
        threadId: string;
        senderId: string;
        kind: 'text' | 'voice_note' | 'image';
        body: string | null;
        voiceNoteR2Key?: string | null;
        voiceDurationSec: number | null;
        replyToMessageId: string | null;
        editedAt: Date | null;
        deletedAt: Date | null;
        createdAt: Date;
      } | null;
      attachmentRow?: {
        id: string;
        messageId: string | null;
        uploaderId: string;
        storageObjectKey: string;
        originalFilename: string;
        mimeType: string;
      } | null;
    }): DatabaseService => {
      const withUserContext = vi.fn(
        async (user: AuthenticatedUser, fn: (tx: unknown) => Promise<unknown>) => {
          let selectCall = 0;
          const tx = {
            select: () => {
              selectCall += 1;
              const idx = selectCall;
              const chain = {
                from: () => chain,
                innerJoin: () => chain,
                where: () => chain,
                orderBy: () => Promise.resolve([]),
                limit: () => {
                  if (idx === 1) {
                    return Promise.resolve([
                      {
                        id: POD_ID,
                        courseOfferingId: OFFERING_ID,
                        canonicalCourseId: CANONICAL_ID,
                        status: 'active',
                        createdBy: MEMBER_A
                      }
                    ]);
                  }
                  if (idx === 2) {
                    return Promise.resolve(members.has(user.id) ? [{ userId: user.id }] : []);
                  }
                  if (idx === 3) {
                    if (handlers.attachmentRow !== undefined) {
                      return Promise.resolve(handlers.attachmentRow ? [handlers.attachmentRow] : []);
                    }
                    return Promise.resolve([{ id: THREAD_ID }]);
                  }
                  if (idx === 4) {
                    return Promise.resolve(handlers.existingMessage ? [handlers.existingMessage] : []);
                  }
                  return Promise.resolve([]);
                }
              };
              return chain;
            },
            update: () => ({
              set: () => ({
                where: () => ({
                  returning: () => Promise.resolve([])
                })
              })
            }),
            delete: () => ({ where: () => Promise.resolve([]) })
          };
          return fn(tx);
        }
      );
      return { withUserContext } as unknown as DatabaseService;
    };

    const storage = new PodFilesStorageService(TEST_ENV);

    // 1. Non-member cannot edit, delete, or stream media -> 403
    const nonMemberService = new PodWorkspaceService(buildDb({ existingMessage: null }), storage);
    await expect(
      nonMemberService.editMessage(makeUser(NON_MEMBER), POD_ID, MSG_A_ID, { body: 'hack' })
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      nonMemberService.deleteMessage(makeUser(NON_MEMBER), POD_ID, MSG_A_ID)
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      nonMemberService.streamMessageMedia(makeUser(NON_MEMBER), POD_ID, ATT_VOICE_ID)
    ).rejects.toBeInstanceOf(ForbiddenException);

    // 2. Member B cannot edit or delete Member A's message -> 403
    const existingTextMsg = {
      id: MSG_A_ID,
      threadId: THREAD_ID,
      senderId: MEMBER_A,
      kind: 'text' as const,
      body: 'Original message from A',
      voiceNoteR2Key: null,
      voiceDurationSec: null,
      replyToMessageId: null,
      editedAt: null,
      deletedAt: null,
      createdAt: new Date('2026-12-21T18:00:00.000Z')
    };
    const crossUserService = new PodWorkspaceService(
      buildDb({ existingMessage: existingTextMsg }),
      storage
    );
    await expect(
      crossUserService.editMessage(makeUser(MEMBER_B), POD_ID, MSG_A_ID, { body: 'Tampered' })
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      crossUserService.deleteMessage(makeUser(MEMBER_B), POD_ID, MSG_A_ID)
    ).rejects.toBeInstanceOf(ForbiddenException);

    // 3. Sender cannot edit a voice note or an already-deleted message -> 400
    const voiceMsgService = new PodWorkspaceService(
      buildDb({ existingMessage: { ...existingTextMsg, kind: 'voice_note' } }),
      storage
    );
    await expect(
      voiceMsgService.editMessage(makeUser(MEMBER_A), POD_ID, MSG_A_ID, { body: 'nope' })
    ).rejects.toBeInstanceOf(BadRequestException);

    const deletedMsgService = new PodWorkspaceService(
      buildDb({ existingMessage: { ...existingTextMsg, deletedAt: new Date() } }),
      storage
    );
    await expect(
      deletedMsgService.editMessage(makeUser(MEMBER_A), POD_ID, MSG_A_ID, { body: 'nope' })
    ).rejects.toBeInstanceOf(BadRequestException);

    // 4. Cross-pod / missing attachment returns 404; unsent staged attachment owned by A is 403 for B
    const missingAttService = new PodWorkspaceService(buildDb({ attachmentRow: null }), storage);
    await expect(
      missingAttService.streamMessageMedia(makeUser(MEMBER_A), POD_ID, ATT_IMG_ID)
    ).rejects.toBeInstanceOf(NotFoundException);

    const stagedAttService = new PodWorkspaceService(
      buildDb({
        attachmentRow: {
          id: ATT_IMG_ID,
          messageId: null,
          uploaderId: MEMBER_A,
          storageObjectKey: `pods/${POD_ID}/messages/${ATT_IMG_ID}.png`,
          originalFilename: 'draft.png',
          mimeType: 'image/png'
        }
      }),
      storage
    );
    await expect(
      stagedAttService.streamMessageMedia(makeUser(MEMBER_B), POD_ID, ATT_IMG_ID)
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('cleans up uploaded R2 object if message media metadata DB insert fails', async () => {
    const storage = new PodFilesStorageService(TEST_ENV);
    const uploadSpy = vi.spyOn(storage, 'uploadObject').mockResolvedValue(undefined);
    const deleteSpy = vi.spyOn(storage, 'deleteObject').mockResolvedValue(undefined);

    let ctxCall = 0;
    const dbStub = {
      withUserContext: vi.fn(async (_user: AuthenticatedUser, fn: (tx: unknown) => Promise<unknown>) => {
        ctxCall += 1;
        let selectCall = 0;
        const tx = {
          select: () => {
            selectCall += 1;
            const idx = selectCall;
            const chain = {
              from: () => chain,
              innerJoin: () => chain,
              where: () => chain,
              limit: () => {
                if (idx === 1) {
                  return Promise.resolve([
                    {
                      id: POD_ID,
                      courseOfferingId: OFFERING_ID,
                      canonicalCourseId: CANONICAL_ID,
                      status: 'active',
                      createdBy: MEMBER_A
                    }
                  ]);
                }
                if (idx === 2) return Promise.resolve([{ userId: MEMBER_A }]);
                return Promise.resolve([{ id: THREAD_ID }]);
              }
            };
            return chain;
          },
          insert: () => ({
            values: () => ({
              returning: () => Promise.reject(new Error('Simulated DB write failure'))
            })
          })
        };
        if (ctxCall === 1) {
          return fn(tx);
        }
        return fn(tx);
      })
    } as unknown as DatabaseService;

    const service = new PodWorkspaceService(dbStub, storage);
    await expect(
      service.uploadMessageMedia(makeUser(MEMBER_A), POD_ID, {
        buffer: WEBM_MAGIC,
        rawFilename: 'note.webm',
        mediaKind: 'voice_note',
        durationSec: 12
      })
    ).rejects.toThrow('Simulated DB write failure');

    expect(uploadSpy).toHaveBeenCalledTimes(1);
    expect(deleteSpy).toHaveBeenCalledTimes(1);
    expect(deleteSpy.mock.calls[0]?.[0]).toMatch(
      new RegExp(`^pods/${POD_ID}/messages/[0-9a-f-]+\\.webm$`)
    );

    uploadSpy.mockRestore();
    deleteSpy.mockRestore();
  });

  it('enriches My Pods list with latestMessage previews and sorts active conversations by most recent message', async () => {
    const POD_OLDER = '44444444-4444-4444-8444-444444444441';
    const POD_NEWER = '44444444-4444-4444-8444-444444444442';

    const dbStub = {
      withUserContext: vi.fn(async (_user: AuthenticatedUser, fn: (tx: unknown) => Promise<unknown>) => {
        let selectCall = 0;
        let executeCall = 0;
        const tx = {
          select: () => {
            selectCall += 1;
            const idx = selectCall;
            const chain = {
              from: () => chain,
              innerJoin: () => chain,
              where: () => {
                if (idx === 1) {
                  return Promise.resolve([
                    { podId: POD_OLDER, role: 'leader' },
                    { podId: POD_NEWER, role: 'member' }
                  ]);
                }
                return chain;
              },
              orderBy: () => chain,
              limit: () =>
                Promise.resolve([
                  {
                    id: POD_OLDER,
                    courseOfferingId: OFFERING_ID,
                    name: 'CSC 301 Morning Pod',
                    agenda: 'DSA',
                    checkInSlot: 'Tue 10am',
                    joinPolicy: 'open',
                    maxMembers: 5,
                    createdBy: MEMBER_A,
                    status: 'active',
                    lastActivityAt: new Date('2026-12-21T10:00:00.000Z'),
                    createdAt: new Date('2026-12-20T10:00:00.000Z'),
                    courseCode: 'CSC 301',
                    courseTitle: 'Data Structures & Algorithms',
                    academicLevel: '300L',
                    semester: 'first'
                  },
                  {
                    id: POD_NEWER,
                    courseOfferingId: OFFERING_ID,
                    name: 'CSC 305 Evening Pod',
                    agenda: 'OS',
                    checkInSlot: 'Wed 6pm',
                    joinPolicy: 'open',
                    maxMembers: 5,
                    createdBy: MEMBER_B,
                    status: 'active',
                    lastActivityAt: new Date('2026-12-21T09:00:00.000Z'),
                    createdAt: new Date('2026-12-20T09:00:00.000Z'),
                    courseCode: 'CSC 305',
                    courseTitle: 'Operating Systems',
                    academicLevel: '300L',
                    semester: 'first'
                  }
                ])
            };
            return chain;
          },
          execute: () => {
            executeCall += 1;
            if (executeCall === 1) {
              return Promise.resolve({
                rows: [
                  { pod_id: POD_OLDER, member_count: 2 },
                  { pod_id: POD_NEWER, member_count: 3 }
                ]
              });
            }
            if (executeCall === 2) {
              return Promise.resolve({
                rows: [
                  {
                    pod_id: POD_OLDER,
                    creator_id: MEMBER_A,
                    full_name: 'Adaeze Okafor',
                    first_name: 'Adaeze',
                    study_tier: 'Silver'
                  },
                  {
                    pod_id: POD_NEWER,
                    creator_id: MEMBER_B,
                    full_name: 'Tunde Bello',
                    first_name: 'Tunde',
                    study_tier: 'Bronze'
                  }
                ]
              });
            }
            if (executeCall === 3) {
              return Promise.resolve({
                rows: [
                  {
                    pod_id: POD_OLDER,
                    message_id: '88888888-8888-4888-8888-888888888801',
                    sender_id: MEMBER_A,
                    kind: 'text',
                    body: 'See you at 10am',
                    voice_duration_sec: null,
                    deleted_at: null,
                    created_at: new Date('2026-12-21T11:00:00.000Z')
                  },
                  {
                    pod_id: POD_NEWER,
                    message_id: '88888888-8888-4888-8888-888888888802',
                    sender_id: MEMBER_B,
                    kind: 'voice_note',
                    body: null,
                    voice_duration_sec: 14,
                    deleted_at: null,
                    created_at: new Date('2026-12-21T15:30:00.000Z')
                  }
                ]
              });
            }
            // Directory lookup for POD_NEWER sender name
            return Promise.resolve({
              rows: [
                {
                  user_id: MEMBER_B,
                  full_name: 'Tunde Bello',
                  first_name: 'Tunde',
                  study_tier: 'Bronze',
                  role: 'leader',
                  joined_at: new Date('2026-12-20T09:00:00.000Z'),
                  is_creator: true
                }
              ]
            });
          }
        };
        return fn(tx);
      })
    } as unknown as DatabaseService;

    const podsService = new PodsService(dbStub);
    const res = await podsService.listPods(makeUser(MEMBER_A), {
      scope: 'mine',
      limit: 50
    });

    expect(res.items.map((p) => p.id)).toEqual([POD_NEWER, POD_OLDER]);
    expect(res.items[0]?.latestMessage).toMatchObject({
      kind: 'voice_note',
      bodyPreview: 'Voice note (0:14)',
      senderFirstName: 'Tunde',
      isMine: false,
      isDeleted: false
    });
    expect(res.items[1]?.latestMessage).toMatchObject({
      kind: 'text',
      bodyPreview: 'See you at 10am',
      senderFirstName: 'You',
      isMine: true,
      isDeleted: false
    });
  });
});

describe('Module 4: Unauthenticated Protection Across Pod Messaging HTTP Endpoints', () => {
  let app: NestFastifyApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule.forRoot(TEST_ENV)]
    })
      .overrideProvider(DatabaseService)
      .useValue({ withUserContext: vi.fn(), withAnonymousContext: vi.fn(), checkConnection: vi.fn() })
      .compile();

    app = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
    configureApiApp(app, TEST_ENV);
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
  });

  afterAll(async () => {
    await app?.close();
  });

  it('rejects unauthenticated requests with 401 across all Pod messaging and media routes', async () => {
    const checks = [
      { method: 'GET' as const, url: `/api/v1/pods/${POD_ID}/messages` },
      { method: 'POST' as const, url: `/api/v1/pods/${POD_ID}/messages`, payload: { body: 'Hi' } },
      {
        method: 'PATCH' as const,
        url: `/api/v1/pods/${POD_ID}/messages/${MSG_A_ID}`,
        payload: { body: 'Edit' }
      },
      { method: 'DELETE' as const, url: `/api/v1/pods/${POD_ID}/messages/${MSG_A_ID}` },
      {
        method: 'GET' as const,
        url: `/api/v1/pods/${POD_ID}/messages/media/${ATT_VOICE_ID}/stream`
      },
      {
        method: 'DELETE' as const,
        url: `/api/v1/pods/${POD_ID}/messages/media/${ATT_IMG_ID}`
      }
    ];

    for (const req of checks) {
      const res = await app.inject(req);
      expect(res.statusCode).toBe(401);
    }
  });
});
