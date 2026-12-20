import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { coursePodMembers, coursePods } from '../src/database/schema';

const REPO_ROOT = path.resolve(__dirname, '../../..');
const MIGRATION_PATH = path.join(
  REPO_ROOT,
  'supabase/migrations/0008_course_pods_rls_and_helpers.sql'
);
const MIGRATION_0009_PATH = path.join(
  REPO_ROOT,
  'supabase/migrations/0009_enforce_single_active_pod_per_course.sql'
);

describe('Migration 0008 and Drizzle Course Pods schema', () => {
  it('aligns Drizzle coursePods and coursePodMembers columns with SQL migrations', () => {
    expect(coursePods.courseOfferingId.name).toBe('course_offering_id');
    expect(coursePods.checkInSlot.name).toBe('check_in_slot');
    expect(coursePods.agenda.name).toBe('agenda');
    expect(coursePods.joinPolicy.name).toBe('join_policy');
    expect(coursePods.maxMembers.name).toBe('max_members');
    expect(coursePods.createdBy.name).toBe('created_by');
    expect(coursePods.status.name).toBe('status');
    expect(coursePods.lastActivityAt.name).toBe('last_activity_at');
    expect(coursePods.createdAt.name).toBe('created_at');

    expect(coursePodMembers.podId.name).toBe('pod_id');
    expect(coursePodMembers.userId.name).toBe('user_id');
    expect(coursePodMembers.role.name).toBe('role');
    expect(coursePodMembers.joinedAt.name).toBe('joined_at');
  });

  it('enforces enrollment checks, update immutability, and least-privilege SECURITY DEFINER helpers in 0008', () => {
    const sql = fs.readFileSync(MIGRATION_PATH, 'utf8');

    // Enrollment checks in RLS policies
    expect(sql).toContain('create or replace function private.is_enrolled_in_course');
    expect(sql).toContain('create or replace function private.is_enrolled_in_pod_course');
    expect(sql).toContain('create policy "course_pods_insert" on public.course_pods');
    expect(sql).toContain('private.is_enrolled_in_course(course_offering_id)');
    expect(sql).toContain('create policy "pod_members_insert" on public.course_pod_members');
    expect(sql).toContain('private.is_enrolled_in_pod_course(pod_id)');
    expect(sql).toContain('create policy "pod_members_delete" on public.course_pod_members');

    // Update integrity trigger prevents mutating course_offering_id, created_by, or shrinking max_members below count
    expect(sql).toContain('create or replace function private.validate_course_pod_update()');
    expect(sql).toContain('new.course_offering_id is distinct from old.course_offering_id');
    expect(sql).toContain('new.created_by is distinct from old.created_by');
    expect(sql).toContain('new.max_members < curr_count');
    expect(sql).toContain('create trigger trg_validate_course_pod_update');

    // Safe read helpers use security definer + empty search_path + revoke from public/anon
    for (const fnName of [
      'public.get_course_pod_member_counts(uuid[])',
      'public.get_course_pod_creators(uuid[])',
      'public.get_course_pod_members_directory(uuid)'
    ]) {
      expect(sql).toContain(`alter function ${fnName} owner to postgres;`);
      expect(sql).toContain(`revoke all on function ${fnName} from public, anon, authenticated;`);
      expect(sql).toContain(`grant execute on function ${fnName} to authenticated, service_role;`);
    }

    // Never expose sensitive profile columns in executable SQL statements
    const sqlWithoutComments = sql.replace(/--.*$/gm, '');
    expect(sqlWithoutComments).not.toMatch(/contact_handle|quiet_hours|ndpa_analytics_consent/);

    // Indexes
    expect(sql).toContain('idx_course_pods_offering_status');
    expect(sql).toContain('idx_course_pods_created_by');
    expect(sql).toContain('idx_course_pod_members_user_id');
  });

  it('enforces concurrent single-active-pod-per-course invariants in migration 0009 without weakening RLS', () => {
    const sql = fs.readFileSync(MIGRATION_0009_PATH, 'utf8');
    const sqlWithoutComments = sql.replace(/--.*$/gm, '');

    // Trigger functions exist, use SECURITY DEFINER, empty search_path, postgres owner, and least-privilege grants
    for (const fnName of [
      'private.enforce_single_active_pod_per_course_on_member_insert()',
      'private.enforce_single_active_pod_per_course_on_pod_reactivate()'
    ]) {
      expect(sql).toContain(`create or replace function ${fnName}`);
      expect(sql).toContain(`alter function ${fnName} owner to postgres;`);
      expect(sql).toContain(`revoke all on function ${fnName} from public, anon, authenticated;`);
      expect(sql).toContain(`grant execute on function ${fnName} to service_role;`);
    }

    // Advisory lock serialization for concurrent inserts and deterministic lock ordering on reactivate
    expect(sqlWithoutComments).toContain('pg_catalog.pg_advisory_xact_lock');
    expect(sqlWithoutComments).toContain('pg_catalog.hashtextextended');
    expect(sqlWithoutComments).toContain('order by cpm.user_id asc');
    expect(sqlWithoutComments).toContain("hint = 'ACADHUB_ACTIVE_POD_PER_COURSE_CONFLICT'");
    expect(sqlWithoutComments).toContain('trg_enforce_single_active_pod_per_course_insert');
    expect(sqlWithoutComments).toContain('trg_enforce_single_active_pod_per_course_reactivate');

    // Never weakens RLS or drops existing capacity/enrollment protections
    expect(sqlWithoutComments).not.toMatch(/disable row level security/i);
    expect(sqlWithoutComments).not.toMatch(/drop policy/i);
    expect(sqlWithoutComments).not.toMatch(/trg_enforce_pod_member_cap/i);
  });
});
