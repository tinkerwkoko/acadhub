-- =============================================================================
-- 0006_rls_trigger_and_chat_thread_fixes.sql
-- Narrowly scoped forward fixes following the first live acadhub-dev RLS run:
--   1. Move trg_max_five_course_timers from BEFORE INSERT to AFTER INSERT (> 5)
--      so RLS WITH CHECK (auth.uid() = user_id) rejects spoofed user_id inserts
--      with 42501 before the SECURITY DEFINER trigger or advisory lock runs,
--      while preserving concurrency serialization via pg_advisory_xact_lock.
--   2. Fix chat_threads_select so INSERT ... RETURNING does not fail MVCC
--      snapshot visibility by re-querying public.chat_threads inside a STABLE
--      SECURITY DEFINER function. Evaluates the row's own columns (kind,
--      pod_id, match_request_id) using least-privilege private.* helpers.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 1. Course Timers 5-Timer Cap: AFTER INSERT Trigger (Post-RLS, Serialized)
-- -----------------------------------------------------------------------------
create or replace function public.enforce_max_five_course_timers()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  timer_count integer;
begin
  -- Serialize concurrent inserts for the same student across transactions.
  -- Under PostgreSQL READ COMMITTED, the COUNT query below takes a fresh
  -- snapshot after the advisory lock is acquired and sees both committed rows
  -- from earlier transactions and the row inserted by this statement.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('course_timers:' || new.user_id::text));

  select count(*) into timer_count
  from public.course_timers
  where user_id = new.user_id;

  if timer_count > 5 then
    raise exception 'Maximum of 5 allocated course timers per student';
  end if;

  return null;
end;
$$;
alter function public.enforce_max_five_course_timers() owner to postgres;
revoke all on function public.enforce_max_five_course_timers() from public, anon, authenticated;
grant execute on function public.enforce_max_five_course_timers() to service_role;

drop trigger if exists trg_max_five_course_timers on public.course_timers;
create trigger trg_max_five_course_timers
  after insert on public.course_timers
  for each row execute function public.enforce_max_five_course_timers();

-- -----------------------------------------------------------------------------
-- 2. Chat Threads SELECT Policy: Direct Row-Column Evaluation (No Self-Query)
-- -----------------------------------------------------------------------------
create or replace function private.is_accepted_match_participant(p_match_request_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_match_request_id is not null and exists (
    select 1
    from public.partner_match_requests pmr
    where pmr.id = p_match_request_id
      and pmr.status = 'accepted'
      and (pmr.requester_id = auth.uid() or pmr.recipient_id = auth.uid())
  );
$$;
alter function private.is_accepted_match_participant(uuid) owner to postgres;
revoke all on function private.is_accepted_match_participant(uuid) from public, anon, authenticated;
grant execute on function private.is_accepted_match_participant(uuid) to authenticated, service_role;

drop policy if exists "chat_threads_select" on public.chat_threads;
create policy "chat_threads_select" on public.chat_threads
  for select to authenticated
  using (
    private.is_platform_owner()
    or (
      kind = 'pod'
      and pod_id is not null
      and (
        private.is_pod_member(pod_id)
        or (private.is_pod_creator(pod_id) and private.is_active_pod(pod_id))
      )
    )
    or (
      kind = 'partner_dm'
      and match_request_id is not null
      and private.is_accepted_match_participant(match_request_id)
    )
  );

commit;
