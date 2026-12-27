import { integer, pgTable, primaryKey, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { courseOfferings, courseTopics } from './academic';
import { courseMaterials } from './library';
import { profiles } from './profiles';

// Mirrors public.course_pods in supabase/migrations/0003_pods_matching_messaging.sql
export const coursePods = pgTable('course_pods', {
  id: uuid('id').primaryKey().defaultRandom(),
  courseOfferingId: uuid('course_offering_id')
    .notNull()
    .references(() => courseOfferings.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  checkInSlot: text('check_in_slot').notNull(),
  agenda: text('agenda'),
  joinPolicy: text('join_policy').$type<'open' | 'approval_required'>().notNull().default('open'),
  maxMembers: integer('max_members').notNull().default(5),
  createdBy: uuid('created_by')
    .notNull()
    .references(() => profiles.id, { onDelete: 'cascade' }),
  status: text('status').$type<'active' | 'inactive'>().notNull().default('active'),
  lastActivityAt: timestamp('last_activity_at', { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
});

// Mirrors public.course_pod_members in supabase/migrations/0003_pods_matching_messaging.sql
export const coursePodMembers = pgTable(
  'course_pod_members',
  {
    podId: uuid('pod_id')
      .notNull()
      .references(() => coursePods.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    role: text('role').$type<'leader' | 'member'>().notNull().default('member'),
    joinedAt: timestamp('joined_at', { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [primaryKey({ name: 'course_pod_members_pkey', columns: [table.podId, table.userId] })]
);

// Mirrors public.chat_threads in supabase/migrations/0003_pods_matching_messaging.sql
export const chatThreads = pgTable('chat_threads', {
  id: uuid('id').primaryKey().defaultRandom(),
  kind: text('kind').$type<'pod' | 'partner_dm'>().notNull(),
  podId: uuid('pod_id')
    .unique()
    .references(() => coursePods.id, { onDelete: 'cascade' }),
  matchRequestId: uuid('match_request_id').unique(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
});

// Mirrors public.chat_messages in supabase/migrations/0003_pods_matching_messaging.sql
// and 0015_pod_messaging_attachments_edit_delete.sql
export const chatMessages = pgTable('chat_messages', {
  id: uuid('id').primaryKey().defaultRandom(),
  threadId: uuid('thread_id')
    .notNull()
    .references(() => chatThreads.id, { onDelete: 'cascade' }),
  senderId: uuid('sender_id')
    .notNull()
    .references(() => profiles.id, { onDelete: 'cascade' }),
  kind: text('kind').$type<'text' | 'voice_note' | 'image'>().notNull().default('text'),
  body: text('body'),
  voiceNoteR2Key: text('voice_note_r2_key'),
  voiceDurationSec: integer('voice_duration_sec'),
  replyToMessageId: uuid('reply_to_message_id'),
  clientMutationId: text('client_mutation_id'),
  editedAt: timestamp('edited_at', { withTimezone: true }),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
});

// Mirrors public.chat_message_attachments in supabase/migrations/0015_pod_messaging_attachments_edit_delete.sql
export const chatMessageAttachments = pgTable('chat_message_attachments', {
  id: uuid('id').primaryKey().defaultRandom(),
  podId: uuid('pod_id')
    .notNull()
    .references(() => coursePods.id, { onDelete: 'cascade' }),
  threadId: uuid('thread_id')
    .notNull()
    .references(() => chatThreads.id, { onDelete: 'cascade' }),
  messageId: uuid('message_id').references(() => chatMessages.id, { onDelete: 'cascade' }),
  uploaderId: uuid('uploader_id')
    .notNull()
    .references(() => profiles.id, { onDelete: 'cascade' }),
  kind: text('kind').$type<'image' | 'voice_note'>().notNull(),
  storageObjectKey: text('storage_object_key').notNull().unique(),
  originalFilename: text('original_filename').notNull(),
  mimeType: text('mime_type')
    .$type<
      | 'image/png'
      | 'image/jpeg'
      | 'image/webp'
      | 'audio/webm'
      | 'audio/ogg'
      | 'audio/mp4'
      | 'audio/mpeg'
      | 'audio/wav'
    >()
    .notNull(),
  fileSizeBytes: integer('file_size_bytes').notNull(),
  sha256Hex: text('sha256_hex').notNull(),
  durationSec: integer('duration_sec'),
  width: integer('width'),
  height: integer('height'),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
});

// Mirrors public.pod_shared_links in supabase/migrations/0010_library_bookmarks_notes_and_pod_workspace.sql
export const podSharedLinks = pgTable('pod_shared_links', {
  id: uuid('id').primaryKey().defaultRandom(),
  podId: uuid('pod_id')
    .notNull()
    .references(() => coursePods.id, { onDelete: 'cascade' }),
  sharedBy: uuid('shared_by')
    .notNull()
    .references(() => profiles.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  url: text('url').notNull(),
  description: text('description'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
});

// Mirrors public.pod_shared_notes in supabase/migrations/0010_library_bookmarks_notes_and_pod_workspace.sql
export const podSharedNotes = pgTable('pod_shared_notes', {
  id: uuid('id').primaryKey().defaultRandom(),
  podId: uuid('pod_id')
    .notNull()
    .references(() => coursePods.id, { onDelete: 'cascade' }),
  authorId: uuid('author_id')
    .notNull()
    .references(() => profiles.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  content: text('content').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
});

// Mirrors public.pod_shared_materials in supabase/migrations/0010_library_bookmarks_notes_and_pod_workspace.sql
export const podSharedMaterials = pgTable('pod_shared_materials', {
  id: uuid('id').primaryKey().defaultRandom(),
  podId: uuid('pod_id')
    .notNull()
    .references(() => coursePods.id, { onDelete: 'cascade' }),
  materialId: uuid('material_id')
    .notNull()
    .references(() => courseMaterials.id, { onDelete: 'cascade' }),
  topicId: uuid('topic_id').references(() => courseTopics.id, { onDelete: 'set null' }),
  sharedBy: uuid('shared_by')
    .notNull()
    .references(() => profiles.id, { onDelete: 'cascade' }),
  note: text('note'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
});

// Mirrors public.pod_shared_files in supabase/migrations/0011_grant_library_pod_workspace_and_pod_files.sql
export const podSharedFiles = pgTable('pod_shared_files', {
  id: uuid('id').primaryKey().defaultRandom(),
  podId: uuid('pod_id')
    .notNull()
    .references(() => coursePods.id, { onDelete: 'cascade' }),
  uploadedBy: uuid('uploaded_by')
    .notNull()
    .references(() => profiles.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  originalFilename: text('original_filename').notNull(),
  storageObjectKey: text('storage_object_key').notNull().unique(),
  mimeType: text('mime_type')
    .$type<'application/pdf' | 'image/png' | 'image/jpeg' | 'image/webp' | 'text/plain'>()
    .notNull(),
  fileSizeBytes: integer('file_size_bytes').notNull(),
  sha256Hex: text('sha256_hex').notNull(),
  description: text('description'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
});
