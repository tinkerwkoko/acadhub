-- =============================================================================
-- 0005_preflight_readonly.sql
-- Strictly Read-Only Pre-Flight Checks (Run BEFORE Applying 0005)
-- =============================================================================

-- V-1: Applied migration history
select version, name from supabase_migrations.schema_migrations order by version;
-- PASS: Shows exact applied versions (e.g. 0001..0004) matching repo;
-- FAIL: Missing schema_migrations or unrecorded manual schema.

-- V-2: PostgreSQL server version
select version(), current_setting('server_version_num')::int as version_num;
-- PASS: Matches supabase/config.toml major_version (e.g. 15xxxx -> 15, 17xxxx -> 17);
-- FAIL: Mismatch causes CLI schema/version drift.

-- PF-1: Self-block data integrity check
select count(*) as invalid_self_blocks from public.user_blocks where blocker_id = blocked_id;
-- PASS: 0;
-- FAIL: >0 (inspect & resolve manually before applying 0005).

-- PF-2: Partner-request status data integrity check
select status, count(*) from public.partner_match_requests
where status not in ('pending', 'accepted', 'declined', 'cancelled', 'expired', 'unmatched')
group by status;
-- PASS: 0 rows;
-- FAIL: Any row returned.

-- PF-3: Chat threads kind/target integrity check
select id, kind, pod_id, match_request_id from public.chat_threads
where not (
  (kind = 'pod' and pod_id is not null and match_request_id is null)
  or (kind = 'partner_dm' and match_request_id is not null and pod_id is null)
);
-- PASS: 0 rows;
-- FAIL: Any malformed thread row returned.
