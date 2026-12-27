-- 0026: Public contact form messages
--
-- Saves messages from the FAQ & Contact page as support tickets, so they appear in the
-- existing admin Support inbox. Additive only.
--
--   1. Adds the sender's name and email to support_tickets. The email is unverified, so a
--      contact ticket is never linked to a student account (user_id stays null).
--   2. Adds submit_contact_message(), the only way a signed-out visitor can create a ticket.
--      anon still has no direct access to either table.

alter table public.support_tickets
  add column if not exists contact_name text,
  add column if not exists contact_email text,
  add column if not exists contact_request_id uuid;

create unique index if not exists uq_support_tickets_contact_request
  on public.support_tickets (contact_request_id)
  where contact_request_id is not null;

create index if not exists idx_support_tickets_contact_created
  on public.support_tickets (created_at desc)
  where contact_request_id is not null;

-- Limits live here as well as in the API because anon can call this function directly.
create or replace function public.submit_contact_message(
  p_request_id uuid,
  p_name text,
  p_email text,
  p_message text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := pg_catalog.btrim(pg_catalog.regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  v_email text := pg_catalog.lower(pg_catalog.btrim(coalesce(p_email, '')));
  v_message text := pg_catalog.btrim(coalesce(p_message, ''));
  v_ticket_id uuid;
  v_ticket_number text;
begin
  if p_request_id is null
    or pg_catalog.char_length(v_name) not between 1 and 100
    or pg_catalog.char_length(v_email) not between 3 and 254
    or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
    or pg_catalog.char_length(v_message) not between 1 and 4000
  then
    raise exception 'CONTACT_INVALID' using errcode = '22023';
  end if;

  -- One at a time, so parallel requests cannot slip past the limits or duplicate a retry.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('submit_contact_message'));

  select t.ticket_number into v_ticket_number
  from public.support_tickets t
  where t.contact_request_id = p_request_id;
  if found then
    return v_ticket_number;
  end if;

  if (
    select pg_catalog.count(*) from public.support_tickets t
    where t.contact_request_id is not null
      and t.contact_email = v_email
      and t.created_at > pg_catalog.now() - interval '1 hour'
  ) >= 5 or (
    select pg_catalog.count(*) from public.support_tickets t
    where t.contact_request_id is not null
      and t.created_at > pg_catalog.now() - interval '1 hour'
  ) >= 200 then
    raise exception 'CONTACT_RATE_LIMITED' using errcode = 'P0001';
  end if;

  v_ticket_number := 'ACH-' || pg_catalog.upper(
    pg_catalog.substr(pg_catalog.replace(pg_catalog.gen_random_uuid()::text, '-', ''), 1, 10)
  );

  insert into public.support_tickets (
    ticket_number, user_id, category, subject, priority, status,
    contact_name, contact_email, contact_request_id
  )
  values (
    v_ticket_number, null, 'other', 'Website message from ' || v_name, 'normal', 'open',
    v_name, v_email, p_request_id
  )
  returning id into v_ticket_id;

  insert into public.support_ticket_messages (ticket_id, author_id, author_role, body, is_internal)
  values (v_ticket_id, null, 'student', v_message, false);

  return v_ticket_number;
end;
$$;

alter function public.submit_contact_message(uuid, text, text, text) owner to postgres;
revoke all on function public.submit_contact_message(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.submit_contact_message(uuid, text, text, text) to anon, authenticated, service_role;
