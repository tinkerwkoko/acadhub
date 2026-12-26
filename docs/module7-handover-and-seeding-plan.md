# AcadHub Module 7: December 2026 Handover, Staging Acceptance & Real-Data Seeding Plan

**Target Date:** 31 December 2026  
**Scope:** Staging (`staging.acadhub.study`, `admin-staging.acadhub.study`, `api-staging.acadhub.study`, `acadhub-dev` / `lqxesyrmsezglgfmjjoi`)  
**Production Status:** Untouched (`main`, Draft PR #23, `ishahurxmwjfekoayhxe` — requires explicit human sign-off under Phase 6).

---

## 1. Delivered Architecture & Domains

| Surface | Staging (Active) | Production Target (Deferred) |
|---|---|---|
| Student App (`apps/web`) | `https://staging.acadhub.study` | `https://acadhub.study` |
| Admin Portal (`apps/admin`) | `https://admin-staging.acadhub.study` | `https://admin.acadhub.study` |
| Shared API (`apps/api`) | `https://api-staging.acadhub.study` | `https://api.acadhub.study` |
| Database / Auth | Supabase `acadhub-dev` (`lqxesyrmsezglgfmjjoi`) | Supabase Prod (`ishahurxmwjfekoayhxe`) |

---

## 2. Module 7 Staging Acceptance Checklist

- [ ] **Admin Auth & RBAC Boundary**
  - Ordinary student receives `403` on `/api/v1/admin/me` and all admin endpoints.
  - Moderator can view `Overview`, `Funnels`, `Retention`, `Features`, `Moderation`, and `Catalogue`, but receives `403` on `Accounts`, `Billing`, `Audit Logs`, and `Roles`.
  - High-risk mutations (`POST /admin/roles`, `PATCH /admin/catalogue/offerings/:id/verify`, `PATCH /admin/accounts/:id/status`) reject requests missing `X-Admin-Reauth-Confirmed: true`.
  - Every mutation writes an immutable `public.audit_logs` row (`UPDATE`/`DELETE` blocked with `42501`).
- [ ] **Central Analytics & Privacy**
  - Unknown event names return `400`; forbidden keys (`password`, `token`, `body`, `content_markdown`, `email`, `raw_query`, `intro_note`) are stripped server-side.
  - Retried `event_id` values are deduplicated idempotently.
  - Staging fixtures (`is_test_account = true`) are excluded unless **Include staging fixtures** is toggled ON.
  - Cohorts with `< 5` students are suppressed in Funnels & Retention.
- [ ] **Operational Telemetry**
  - `/api/v1/admin/operations` displays latency percentiles (`avg`/`p95`), error rates, rate-limit counts, and exact `X-Request-Id` lookup.
- [ ] **Catalogue Quality & Proposal Reconciliation**
  - Admin can inspect institutions, offerings, confirmation counts, and discrepancy signals.
  - Verifying a `student_proposed` offering records an immutable `course_offering_history` entry and audit log.
- [ ] **Moderation & Material Contributions**
  - Pending contributions stay invisible to other students.
  - Approving a contribution publishes it into `course_materials` preserving `uploaded_by` ownership.
- [ ] **Account Lifecycle**
  - Suspending/reinstating an account requires confirmation, reason, and audit logging.
  - Self-serve account deletion (`delete-account` Edge Function) revokes access and sets `analytics_events.user_id` / `audit_logs.actor_id` to `NULL` cleanly.
- [ ] **Subscriptions & Rewards Foundation**
  - Displays provider-neutral inactive plan (`student_plus_monthly`) and reward rule (`verified_contribution_7d`) with **zero fabricated revenue or transactions**.

---

## 3. Real-Data Seeding & Validation Plan

1. **Catalogue Verification:** Collect official LASU Faculty of Science handbook PDFs for Computer Science (FT & PT, 100L–400L) and run the controlled CSV import CLI (`scripts/catalogue-import-core.mjs`) to promote verified offerings to `official` without overwriting prior session history.
2. **Published Course Bank Materials:** Upload vetted past questions and lecture handouts into private staging R2 (`acadhub-private-media-staging`), associate canonical courses + topics, and verify uploader-only original download + enrolled-only reading.
3. **Quiz Question Bank:** Import verified course-grounded MCQs/True-False sets linked to canonical courses and syllabus topics.
4. **Live Smoke Testing:** Walk real accounts through registration → email OTP → onboarding → course confirmation → Course Bank reading → quiz attempt → study timer → Course Pod → partner matching → verify every funnel stage lights up in `admin-staging.acadhub.study`.
5. **Pre-Production Gate (Phase 6):**
   - Configure production `acadhub-admin` Cloudflare Worker (`admin.acadhub.study`), production `CORS_ORIGIN`, isolated production secrets, and verified DB backup/rollback plan (`docs/deployment-rollback-and-recovery.md`).
   - Review and merge Draft **PR #23** (`staging` → `main`) only after explicit human approval.
