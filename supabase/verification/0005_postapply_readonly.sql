-- =============================================================================
-- 0005_postapply_readonly.sql
-- Strictly Read-Only Post-Apply Verification Checks (Run AFTER Applying 0005)
-- =============================================================================

-- V-3: All 28 public tables RLS enabled & FORCE RLS status
select c.relname as table_name, c.relrowsecurity as rls_enabled, c.relforcerowsecurity as force_rls
from pg_catalog.pg_class c
join pg_catalog.pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind = 'r'
order by c.relname;
-- PASS: Exactly 28 tables, ALL rls_enabled = true, ALL force_rls = false;
-- FAIL: Any rls_enabled = false.

-- V-4: All policies and exact USING / WITH CHECK expressions
select tablename, policyname, permissive, roles, cmd, qual, with_check
from pg_catalog.pg_policies
where schemaname = 'public'
order by tablename, policyname;
-- PASS: Only Final Review 4 policies present; 0 legacy 0004 policies (e.g., pod_members_read, profiles_update_own, partner_requests_participants);
-- FAIL: Any legacy or USING(true) policy on private tables.

-- V-5: Table, view, sequence, schema & function privileges
-- 5a. Schema ACLs (public & private)
select nspname, nspacl from pg_catalog.pg_namespace where nspname in ('public', 'private');
-- PASS: private has ONLY postgres/authenticated/service_role (NO anon, NO PUBLIC); public has NO CREATE for PUBLIC/anon/authenticated.

-- 5b. Table grants for anon (must be ONLY SELECT on 7 public tables)
select table_name, privilege_type
from information_schema.role_table_grants
where grantee = 'anon' and table_schema = 'public'
order by table_name, privilege_type;
-- PASS: Exactly 7 SELECT rows (institutions, departments, programmes, canonical_courses, course_offerings, course_topics, feature_flags);
-- FAIL: Any write grant or extra table.

-- 5c. Table grants for authenticated (0 writes on read-only tables)
select table_name, privilege_type
from information_schema.role_table_grants
where grantee = 'authenticated' and table_schema = 'public'
order by table_name, privilege_type;
-- PASS: Matches Final Review 4 access matrix (0 INSERT/UPDATE/DELETE on audit_logs, subscriptions, role_assignments, shared_topic_notes, shared_quiz_questions, catalog tables; column-scoped INSERT/UPDATE on partner_match_requests);
-- FAIL: Any excess write grant.

-- 5d. Table grants for service_role (ALL 4 DML privileges on all 28 tables)
select c.relname as missing_service_role_table
from pg_catalog.pg_class c
join pg_catalog.pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind = 'r'
  and not (
    pg_catalog.has_table_privilege('service_role', c.oid, 'SELECT')
    and pg_catalog.has_table_privilege('service_role', c.oid, 'INSERT')
    and pg_catalog.has_table_privilege('service_role', c.oid, 'UPDATE')
    and pg_catalog.has_table_privilege('service_role', c.oid, 'DELETE')
  );
-- PASS: 0 rows;
-- FAIL: Any row returned.

-- 5e. Sequence privileges (existing sequences, if any)
select c.relname as sequence_name, c.relacl
from pg_catalog.pg_class c
join pg_catalog.pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind = 'S';
-- PASS: 0 rows currently (or if sequences exist, USAGE/SELECT for authenticated, ALL for service_role, none for anon/PUBLIC).

-- 5f. Function EXECUTE privileges on private.* and hardened public trigger functions
select
  n.nspname as schema_name,
  p.proname as function_name,
  exists (
    select 1
    from pg_catalog.aclexplode(coalesce(p.proacl, pg_catalog.acldefault('f', p.proowner))) a
    where a.grantee = 0 and a.privilege_type = 'EXECUTE'
  ) as public_exec,
  pg_catalog.has_function_privilege('anon', p.oid, 'EXECUTE') as anon_exec,
  pg_catalog.has_function_privilege('authenticated', p.oid, 'EXECUTE') as auth_exec,
  pg_catalog.has_function_privilege('service_role', p.oid, 'EXECUTE') as svc_exec
from pg_catalog.pg_proc p
join pg_catalog.pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'private'
   or (n.nspname = 'public' and p.proname in ('handle_quiz_flag_autohide','enforce_max_five_course_timers','enforce_pod_member_cap'))
order by n.nspname, p.proname;
-- PASS: public_exec = false and anon_exec = false on ALL 16 rows; auth_exec = true ONLY on the 10 read-only private.* helpers and false on all 6 trigger functions; svc_exec = true on all 16.

-- V-6a: Effective privileges on schemas & tables (PUBLIC inspected strictly via aclexplode grantee = 0; roles via has_*_privilege)
select
  n.nspname as schema_name,
  exists (
    select 1
    from pg_catalog.aclexplode(coalesce(n.nspacl, pg_catalog.acldefault('n', n.nspowner))) a
    where a.grantee = 0 and a.privilege_type = 'CREATE'
  ) as public_create,
  exists (
    select 1
    from pg_catalog.aclexplode(coalesce(n.nspacl, pg_catalog.acldefault('n', n.nspowner))) a
    where a.grantee = 0 and a.privilege_type = 'USAGE'
  ) as public_usage,
  pg_catalog.has_schema_privilege('anon', n.oid, 'USAGE') as anon_usage,
  pg_catalog.has_schema_privilege('authenticated', n.oid, 'USAGE') as auth_usage,
  pg_catalog.has_schema_privilege('service_role', n.oid, 'USAGE') as svc_usage
from pg_catalog.pg_namespace n
where n.nspname in ('public', 'private')
order by n.nspname;
-- PASS: private -> public_create=false, public_usage=false, anon_usage=false, auth_usage=true, svc_usage=true;
--       public  -> public_create=false, anon_usage=true, auth_usage=true, svc_usage=true.

select
  c.relname as table_name,
  exists (
    select 1
    from pg_catalog.aclexplode(coalesce(c.relacl, pg_catalog.acldefault('r', c.relowner))) a
    where a.grantee = 0
  ) as has_any_public_acl,
  pg_catalog.has_table_privilege('anon', c.oid, 'INSERT') as anon_ins,
  pg_catalog.has_table_privilege('anon', c.oid, 'UPDATE') as anon_upd,
  pg_catalog.has_table_privilege('anon', c.oid, 'DELETE') as anon_del
from pg_catalog.pg_class c
join pg_catalog.pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind = 'r'
  and (
    exists (
      select 1
      from pg_catalog.aclexplode(coalesce(c.relacl, pg_catalog.acldefault('r', c.relowner))) a
      where a.grantee = 0
    )
    or pg_catalog.has_table_privilege('anon', c.oid, 'INSERT')
    or pg_catalog.has_table_privilege('anon', c.oid, 'UPDATE')
    or pg_catalog.has_table_privilege('anon', c.oid, 'DELETE')
  );
-- PASS: 0 rows;
-- FAIL: Any row indicates leaked PUBLIC ACL or anon write privileges.

-- V-6b: Global (defaclnamespace = 0) & schema-specific (public, private) default privileges across ALL creator roles
select
  d.defaclrole::regrole as creator_role,
  case when d.defaclnamespace = 0 then '<global>' else d.defaclnamespace::regnamespace::text end as schema_name,
  d.defaclobjtype as obj_type,
  case when a.grantee = 0 then 'PUBLIC' else a.grantee::regrole::text end as grantee,
  string_agg(a.privilege_type, ', ' order by a.privilege_type) as default_privs
from pg_catalog.pg_default_acl d
cross join lateral pg_catalog.aclexplode(d.defaclacl) a
where d.defaclnamespace = 0
   or d.defaclnamespace::regnamespace::text in ('public', 'private')
group by 1, 2, 3, 4
order by 1, 2, 3, 4;
-- PASS: For creator_role = 'postgres' across <global>, public, and private:
--       ZERO rows for PUBLIC or anon, ZERO default function EXECUTE rows (obj_type = 'f') for service_role,
--       and authenticated appears ONLY on public sequences (obj_type = 'S', USAGE/SELECT).
-- REVIEW: If supabase_admin has permissive defaults, enforce CLI-only DDL as postgres (never Dashboard Table Editor).

-- V-7 & V-8: Function ownership, SECURITY DEFINER, BYPASSRLS & search_path (Postgres 15 & 17 safe)
select
  n.nspname as schema_name,
  p.proname as function_name,
  pg_catalog.pg_get_userbyid(p.proowner) as owner_role,
  (r.rolsuper or r.rolbypassrls) as owner_can_bypass_rls,
  p.prosecdef as is_security_definer,
  exists (
    select 1
    from unnest(coalesce(p.proconfig, '{}'::text[])) cfg
    where cfg in ('search_path=', 'search_path=""')
  ) as has_empty_search_path,
  p.proconfig as raw_config
from pg_catalog.pg_proc p
join pg_catalog.pg_namespace n on n.oid = p.pronamespace
join pg_catalog.pg_roles r on r.oid = p.proowner
where n.nspname = 'private'
   or (n.nspname = 'public' and p.proname in ('handle_quiz_flag_autohide','enforce_max_five_course_timers','enforce_pod_member_cap'))
order by n.nspname, p.proname;
-- PASS: All 16 rows have owner_role = 'postgres', owner_can_bypass_rls = true, has_empty_search_path = true; 14 have is_security_definer = true and 2 guard triggers have false.

-- V-9: Trigger verification (checks all 6 required triggers enabled & exact function; detects duplicates & legacy without rejecting Supabase system triggers)
with expected(table_schema, table_name, trigger_name, fn_schema, fn_name) as (
  values
    ('auth',   'users',                  'on_auth_user_created',                      'private', 'handle_new_auth_user'),
    ('public', 'profiles',               'trg_prevent_profile_privilege_escalation',  'private', 'prevent_profile_privilege_escalation'),
    ('public', 'partner_match_requests', 'trg_enforce_partner_request_transitions',   'private', 'enforce_partner_request_transitions'),
    ('public', 'quiz_question_flags',    'trg_quiz_flag_autohide',                    'public',  'handle_quiz_flag_autohide'),
    ('public', 'course_timers',          'trg_max_five_course_timers',                'public',  'enforce_max_five_course_timers'),
    ('public', 'course_pod_members',     'trg_enforce_pod_member_cap',                'public',  'enforce_pod_member_cap')
),
actual as (
  select
    n.nspname as table_schema,
    c.relname as table_name,
    t.tgname as trigger_name,
    t.tgenabled,
    pn.nspname as fn_schema,
    p.proname as fn_name
  from pg_catalog.pg_trigger t
  join pg_catalog.pg_class c on c.oid = t.tgrelid
  join pg_catalog.pg_namespace n on n.oid = c.relnamespace
  join pg_catalog.pg_proc p on p.oid = t.tgfoid
  join pg_catalog.pg_namespace pn on pn.oid = p.pronamespace
  where not t.tgisinternal
)
select 'MISSING_OR_MISMATCH' as issue, e.*
from expected e
left join actual a
  on a.table_schema = e.table_schema
 and a.table_name = e.table_name
 and a.trigger_name = e.trigger_name
 and a.fn_schema = e.fn_schema
 and a.fn_name = e.fn_name
 and a.tgenabled = 'O'
where a.trigger_name is null
union all
select 'DUPLICATE_OR_OBSOLETE' as issue, a.table_schema, a.table_name, a.trigger_name, a.fn_schema, a.fn_name
from actual a
where (a.fn_schema, a.fn_name) in (
  ('private', 'handle_new_auth_user'),
  ('private', 'prevent_profile_privilege_escalation'),
  ('private', 'enforce_partner_request_transitions'),
  ('public',  'handle_quiz_flag_autohide'),
  ('public',  'enforce_max_five_course_timers'),
  ('public',  'enforce_pod_member_cap'),
  ('public',  'handle_new_auth_user'),
  ('public',  'prevent_profile_privilege_escalation'),
  ('public',  'enforce_partner_request_transitions')
)
and not exists (
  select 1 from expected e
  where e.table_schema = a.table_schema
    and e.table_name = a.table_name
    and e.trigger_name = a.trigger_name
    and e.fn_schema = a.fn_schema
    and e.fn_name = a.fn_name
);
-- PASS: 0 rows;
-- FAIL: Any MISSING_OR_MISMATCH or DUPLICATE_OR_OBSOLETE row.

-- V-9b (Informational inventory of all non-internal triggers on public.* & auth.users; does not auto-fail Supabase system triggers)
select n.nspname as table_schema, c.relname as table_name, t.tgname, pg_catalog.pg_get_triggerdef(t.oid) as definition
from pg_catalog.pg_trigger t
join pg_catalog.pg_class c on c.oid = t.tgrelid
join pg_catalog.pg_namespace n on n.oid = c.relnamespace
where not t.tgisinternal
  and ((n.nspname = 'public') or (n.nspname = 'auth' and c.relname = 'users'))
order by 1, 2, 3;

-- V-10: Relevant CHECK constraints & all 7 custom enum values
select t.relname as table_name, c.conname, pg_catalog.pg_get_constraintdef(c.oid) as definition
from pg_catalog.pg_constraint c
join pg_catalog.pg_class t on t.oid = c.conrelid
join pg_catalog.pg_namespace n on n.oid = t.relnamespace
where n.nspname = 'public'
  and t.relname in ('partner_match_requests', 'user_blocks', 'chat_threads')
  and c.contype = 'c'
order by t.relname, c.conname;
-- PASS: partner_match_requests retains ALL 3 checks (intro_note <= 140, requester <> recipient, status includes 'cancelled');
--       user_blocks has chk_user_blocks_no_self; chat_threads has chk_chat_threads_kind_target.

select t.typname as enum_name, array_agg(e.enumlabel order by e.enumsortorder) as labels
from pg_catalog.pg_type t
join pg_catalog.pg_enum e on e.enumtypid = t.oid
join pg_catalog.pg_namespace n on n.oid = t.typnamespace
where n.nspname = 'public'
group by t.typname
order by t.typname;
-- PASS: All 7 enums match 0001 and 0002 definitions verbatim.

-- V-11: Exposed PostgREST schemas (SQL signal; MUST ALSO verify in Dashboard!)
select r.rolname, s.setconfig
from pg_catalog.pg_db_role_setting s
join pg_catalog.pg_roles r on r.oid = s.setrole
where r.rolname = 'authenticator';
-- PASS: pgrst.db_schemas does NOT contain 'private';
-- FAIL: 'private' appears anywhere in pgrst.db_schemas.

-- V-12: Missing profiles check
select count(*) as missing_profiles
from auth.users u
left join public.profiles p on p.id = u.id
where p.id is null;
-- PASS: 0;
-- FAIL: >0.
