-- =============================================================================
-- 0017_matching_programme_cohort_count.sql
-- Module 5 Privacy Threshold Helper:
--   Exposes a least-privilege SECURITY DEFINER aggregate count of verified,
--   opted-in students in the authenticated caller's own programme_id so the
--   API enforces the >= 4 programme cohort privacy threshold without weakening
--   strict owner-only public.profiles RLS or accepting arbitrary programme IDs.
-- =============================================================================

begin;

create or replace function public.get_my_programme_matching_cohort_count()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  with me as (
    select p.programme_id
    from public.profiles p
    where p.id = auth.uid()
      and p.programme_id is not null
  )
  select coalesce((
    select count(*)::integer
    from public.profiles p
    join me on me.programme_id = p.programme_id
    where p.opt_in_matching = true
      and p.onboarding_completed_steps >= 6
  ), 0);
$$;

alter function public.get_my_programme_matching_cohort_count() owner to postgres;
revoke all on function public.get_my_programme_matching_cohort_count() from public, anon, authenticated;
grant execute on function public.get_my_programme_matching_cohort_count() to authenticated, service_role;

commit;
