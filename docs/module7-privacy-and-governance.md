# AcadHub Module 7: Privacy, RBAC & Data Governance

**Scope:** Staging (`acadhub-dev`, `admin-staging.acadhub.study`) and Production Architecture Specification.

---

## 1. Administrative Role & Permission Model

Authorization is strictly server-enforced on every `/api/v1/admin/*` endpoint via `SupabaseAuthGuard` + `AdminPermissionGuard` + `@RequirePermissions(...)` and mirrored in PostgreSQL RLS via `private.has_admin_permission(text)`.

| Role Key | Default Effective Permissions | Notes |
|---|---|---|
| `student` | None (0 admin permissions) | Cannot access any `/api/v1/admin/*` endpoint (`403 FORBIDDEN`) or self-assign roles |
| `course_rep` | `catalogue.read`, `catalogue.propose_review` (scoped to assigned course offerings/programme) | Cannot view global student PII, audit logs, or roles |
| `moderator` | `analytics.read`, `catalogue.read`, `contributions.review`, `moderation.read`, `moderation.act` | Can review pending contributions & reported content; cannot manage accounts, roles, or subscriptions |
| `admin` | All `moderator` permissions + `accounts.read`, `accounts.manage`, `catalogue.verify`, `operations.read`, `subscriptions.read`, `subscriptions.manage`, `rewards.manage`, `audit.read` | Cannot grant/revoke `super_admin` roles |
| `super_admin` (`owner`) | All permissions including `roles.manage` & `system.config` | Mapped automatically for `profiles.role = 'owner'` and explicit active `super_admin` assignments |

### High-Risk Action Safeguards
1. **Explicit separation of analytics vs PII:** `analytics.read` NEVER grants access to identifiable student accounts (`accounts.read`), private notes (blocked for ALL roles), or private message content (restricted strictly to reported target items during active moderation investigation).
2. **Confirmation & reauthentication header:** High-risk mutations (role grant/revocation, account suspension/reinstatement/deletion, reward revocation, catalogue override) require explicit UI confirmation with a mandatory reason (`>= 5` chars) and `X-Admin-Reauth-Confirmed: true` header + fresh session check.
3. **Immutable audit logs:** Every administrative mutation writes a row to `public.audit_logs` inside the same database transaction. A PostgreSQL `BEFORE UPDATE OR DELETE` trigger blocks all ordinary administrative modifications or deletions of `audit_logs`.
4. **Revocability:** Active entries in `public.admin_role_assignments` can be immediately revoked (`is_active = false`, `revoked_at`, `revoked_by`, `revoke_reason`), taking effect on the very next API request.

---

## 2. Privacy & Data Minimisation Controls (NDPA Aligned)

### Strictly Prohibited in Analytics & Telemetry
The shared validator (`packages/shared/src/analytics.ts`) and backend ingestion guard enforce that analytics and telemetry **NEVER** store:
- Private student notes (titles, Markdown, or body text)
- Course Pod or Partner DM message bodies, voice recordings, or image contents
- Passwords, OTPs, JWTs, refresh tokens, API keys, or signed R2 URLs
- Raw uploaded PDF contents or student contact handles
- Unsanitized free-text search queries (search analytics store only `search_scope`, `result_count_bucket`, and `has_results`)

### Small-Cohort Suppression
Any cohort breakdown in Funnels, Retention, or Feature Analytics with fewer than **5** unique students (`MIN_ANALYTICS_COHORT_SIZE = 5`) returns masked/suppressed counts (`suppressed: true`) so individual students in small departments or Part-Time tracks cannot be re-identified.

### Real-Student vs Test/Staging Traffic Isolation
- `public.profiles.is_test_account` marks staging fixture accounts (`@staging.acadhub.test`).
- Every analytics event is tagged at ingestion time with `traffic_class` (`real_student`, `staging_fixture`, `admin`, `internal_test`) and `environment` (`local`, `staging`, `production`).
- Admin analytics dashboards default to `traffic_class = 'real_student'` and strictly scope to the current environment.

---

## 3. Data Retention Schedule

| Table | Retention Window | Erasure Behaviour on Account Deletion |
|---|---|---|
| `public.analytics_events` | 180 days (rolling) | `user_id` set to `NULL` (`ON DELETE SET NULL`), removing personal link while keeping aggregate totals |
| `public.analytics_daily_rollups` | 24 months | Contains aggregate counts only (zero user IDs) |
| `public.operational_telemetry_events` | 90 days | Contains zero user PII (sanitized route/error telemetry only) |
| `public.audit_logs` | 36 months (immutable) | `actor_id` set to `NULL`; compliance history preserved |
