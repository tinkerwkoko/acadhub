-- =============================================================================
-- 0004_rls_policies.sql
-- Strict Row Level Security on every user and course table.
-- =============================================================================

alter table public.profiles enable row level security;
alter table public.student_courses enable row level security;
alter table public.student_topic_progress enable row level security;
alter table public.course_materials enable row level security;
alter table public.exam_timetable_entries enable row level security;
alter table public.course_timers enable row level security;
alter table public.study_sessions enable row level security;
alter table public.course_pods enable row level security;
alter table public.course_pod_members enable row level security;
alter table public.partner_match_requests enable row level security;
alter table public.chat_threads enable row level security;
alter table public.chat_messages enable row level security;
alter table public.subscriptions enable row level security;

-- Profiles: users read & update their own profile
create policy "profiles_select_own" on public.profiles
  for select using (auth.uid() = id);
create policy "profiles_update_own" on public.profiles
  for update using (auth.uid() = id);

-- Student courses, topic progress, exam timetable, timers, study sessions: strictly own records
create policy "student_courses_own" on public.student_courses
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "topic_progress_own" on public.student_topic_progress
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "exam_timetable_own" on public.exam_timetable_entries
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "course_timers_own" on public.course_timers
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "study_sessions_own" on public.study_sessions
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "subscriptions_select_own" on public.subscriptions
  for select using (auth.uid() = user_id);

-- Published materials readable by authenticated students; scoped Course Reps can insert for assigned offerings
create policy "materials_read_published" on public.course_materials
  for select to authenticated using (is_published = true);

create policy "materials_insert_scoped_rep" on public.course_materials
  for insert to authenticated with check (
    exists (
      select 1 from public.role_assignments ra
      where ra.user_id = auth.uid()
        and ra.course_offering_id = course_materials.course_offering_id
        and ra.is_active = true
    )
    or exists (
      select 1 from public.profiles p where p.id = auth.uid() and p.role = 'owner'
    )
  );

-- Course Pods: readable by authenticated students, creator manages own pod
create policy "pods_read_active" on public.course_pods
  for select to authenticated using (status = 'active');

create policy "pods_insert_student" on public.course_pods
  for insert to authenticated with check (auth.uid() = created_by);

create policy "pod_members_read" on public.course_pod_members
  for select to authenticated using (true);

create policy "pod_members_join_leave_own" on public.course_pod_members
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- 1-to-1 Partner Requests: only requester or recipient can see/update
create policy "partner_requests_participants" on public.partner_match_requests
  for all to authenticated
  using (auth.uid() = requester_id or auth.uid() = recipient_id)
  with check (auth.uid() = requester_id or auth.uid() = recipient_id);

-- Chat Messages: ONLY pod members or accepted 1-to-1 participants can read/send
create policy "chat_messages_member_access" on public.chat_messages
  for select to authenticated using (
    exists (
      select 1 from public.chat_threads ct
      left join public.course_pod_members cpm on cpm.pod_id = ct.pod_id and cpm.user_id = auth.uid()
      left join public.partner_match_requests pmr on pmr.id = ct.match_request_id
        and pmr.status = 'accepted'
        and (pmr.requester_id = auth.uid() or pmr.recipient_id = auth.uid())
      where ct.id = chat_messages.thread_id
        and (cpm.user_id is not null or pmr.id is not null)
    )
  );

create policy "chat_messages_send_member" on public.chat_messages
  for insert to authenticated with check (
    auth.uid() = sender_id
    and exists (
      select 1 from public.chat_threads ct
      left join public.course_pod_members cpm on cpm.pod_id = ct.pod_id and cpm.user_id = auth.uid()
      left join public.partner_match_requests pmr on pmr.id = ct.match_request_id
        and pmr.status = 'accepted'
        and (pmr.requester_id = auth.uid() or pmr.recipient_id = auth.uid())
      where ct.id = chat_messages.thread_id
        and (cpm.user_id is not null or pmr.id is not null)
    )
  );
