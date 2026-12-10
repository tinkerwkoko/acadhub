-- =============================================================================
-- 0003_pods_matching_messaging.sql
-- 1-to-1 Partner Matching, Course Pods (Max 5 Members + 30-Day Inactivity),
-- Dedicated Group & 1-to-1 Messaging (Swipe-to-Reply + Voice Notes in R2),
-- Subscriptions (₦500/mo Flexible Renewal), Feature Flags & First-Party Analytics.
-- =============================================================================

create table public.course_pods (
  id uuid primary key default gen_random_uuid(),
  course_offering_id uuid not null references public.course_offerings(id) on delete cascade,
  name text not null,
  check_in_slot text not null,
  agenda text,
  join_policy text not null default 'open' check (join_policy in ('open', 'approval_required')),
  max_members integer not null default 5 check (max_members between 2 and 5),
  created_by uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'active' check (status in ('active', 'inactive')),
  last_activity_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table public.course_pod_members (
  pod_id uuid not null references public.course_pods(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'member' check (role in ('leader', 'member')),
  joined_at timestamptz not null default now(),
  primary key (pod_id, user_id)
);

-- Enforce max 5 active members per Course Pod at database level
create or replace function public.enforce_pod_member_cap()
returns trigger language plpgsql as $$
declare
  curr_count integer;
  pod_cap integer;
begin
  select count(*) into curr_count from public.course_pod_members where pod_id = new.pod_id;
  select max_members into pod_cap from public.course_pods where id = new.pod_id;
  if curr_count >= pod_cap then
    raise exception 'Course Pod has reached its maximum capacity of % members', pod_cap;
  end if;
  return new;
end;
$$;

create trigger trg_enforce_pod_member_cap
  before insert on public.course_pod_members
  for each row execute function public.enforce_pod_member_cap();

create table public.partner_match_requests (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references public.profiles(id) on delete cascade,
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  course_offering_id uuid references public.course_offerings(id) on delete set null,
  intro_note text check (char_length(intro_note) <= 140),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'expired', 'unmatched')),
  expires_at timestamptz not null default (now() + interval '7 days'),
  created_at timestamptz not null default now(),
  check (requester_id <> recipient_id)
);

create table public.user_blocks (
  blocker_id uuid not null references public.profiles(id) on delete cascade,
  blocked_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id)
);

-- Unified Messaging Threads (Pod Group Chats + 1-to-1 Partner DMs)
create table public.chat_threads (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('pod', 'partner_dm')),
  pod_id uuid unique references public.course_pods(id) on delete cascade,
  match_request_id uuid unique references public.partner_match_requests(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid not null references public.chat_threads(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null default 'text' check (kind in ('text', 'voice_note')),
  body text,
  voice_note_r2_key text,
  voice_duration_sec integer check (voice_duration_sec is null or (voice_duration_sec between 1 and 300)),
  reply_to_message_id uuid references public.chat_messages(id) on delete set null,
  created_at timestamptz not null default now()
);

create index idx_chat_messages_thread on public.chat_messages (thread_id, created_at asc);

-- Flexible Monthly Subscriptions (₦500/month, auto-renew optional)
create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  plan_code text not null default 'student_plus_monthly',
  amount_kobo integer not null default 50000,
  auto_renew boolean not null default false,
  status text not null check (status in ('active', 'cancelled', 'expired')),
  paystack_reference text unique,
  paystack_subscription_code text,
  current_period_start timestamptz not null default now(),
  current_period_end timestamptz not null,
  created_at timestamptz not null default now()
);

create table public.feature_flags (
  key text primary key,
  enabled boolean not null default false,
  description text,
  updated_at timestamptz not null default now()
);

create table public.analytics_events (
  event_id uuid primary key,
  user_id uuid references public.profiles(id) on delete set null,
  anonymous_id text,
  event_name text not null,
  properties jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index idx_analytics_events_created on public.analytics_events (created_at desc);
