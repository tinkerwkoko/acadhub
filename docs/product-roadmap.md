# AcadHub: Master Product Development & Engineering Roadmap

- **Project:** AcadHub
- **Repository:** `tinkerwkoko/acadhub`
- **Architecture:** React + TypeScript frontend (`apps/web`), NestJS + Fastify API (`apps/api`), Shared package (`packages/shared`), Supabase PostgreSQL, Cloudflare Workers & R2, Render
- **Development environments:** Local development and staging
- **Production status:** Not yet approved for release (`main` and PR #23 remain untouched until Phase 6 sign-off)

---

## 1. Purpose of This Document

This document is the single living development roadmap for AcadHub. It consolidates:

- The six-phase infrastructure, backend, and product delivery plan.
- The prioritized backend API and frontend integration sequence.
- The actual state of the repository, database schema, SQL migrations, frontend screens, and existing capabilities.
- The standard engineering workflow for implementing and verifying each product module.

Do not create competing roadmaps after completing a phase or module. Maintain this document as the project's single source of truth by updating completed, in-progress, and upcoming status directly here.

### Core Development Principle

**Build on what already exists. Do not build a second version of functionality that is already implemented.**

AcadHub already has substantial frontend functionality, database tables, RLS policies, triggers, Supabase Edge Functions, and a modular NestJS/Fastify API. Every new module must begin by confirming what exists, what works, what is incomplete, and what genuinely needs to be built.

Target architecture across all completed modules:

- Frontend (`apps/web`) communicates with the NestJS API (`apps/api`).
- The API owns business logic, validation, and server-side authorization.
- Supabase PostgreSQL remains the primary database.
- SQL migrations (`supabase/migrations/`) remain the source of truth for schema changes.
- Row-Level Security (RLS) policies enforce student data isolation.
- Private Cloudflare R2 buckets handle protected file storage via short-lived signed URLs.
- Existing frontend UI is preserved and connected rather than unnecessarily rewritten.

---

## 2. Project Delivery Phases

### Phase 1: Infrastructure and Deployment — **COMPLETED**

**Objective:** Establish local development and staging infrastructure supporting the modular backend API and React frontend.

**Completed work:**
- Local NestJS/Fastify API setup and monorepo integration.
- Render staging API deployment (`acadhub-api-staging`).
- Cloudflare Workers frontend deployment (`acadhub-staging`).
- Custom domains and HTTPS.
- Environment separation and validation.
- Supabase PostgreSQL connectivity via Supavisor transaction pooling.
- Swagger/OpenAPI documentation (`/docs`, `/openapi.json`, controlled by `ENABLE_API_DOCS`).
- Separate staging and production Cloudflare R2 buckets.

**Environment separation:**
- **Production (protected; never modify without explicit approval):**
  - Frontend: `https://acadhub.study` (Cloudflare Worker `acadhub`, branch `main`)
  - API: not yet deployed to production
  - Supabase project: `ishahurxmwjfekoayhxe` (strictly isolated from staging)
- **Staging (integration environment):**
  - Frontend: `https://staging.acadhub.study` (Cloudflare Worker `acadhub-staging`, branch `staging`)
  - API: `https://api-staging.acadhub.study` (Render service `acadhub-api-staging`, branch `staging`)
  - Supabase project: `acadhub-dev` (`lqxesyrmsezglgfmjjoi`)
  - R2 bucket: `acadhub-private-media-staging`

### Phase 2: Initial API Foundation — **WORKING / IMPLEMENTED**

**Objective:** Establish the reusable backend architecture and core API capabilities for all subsequent modules.

**Implemented capabilities:**
- Modular NestJS + Fastify architecture, strict env validation (`apps/api/src/config/env.ts`), pg Pool + Drizzle transaction context (`withUserContext` / `withAnonymousContext`), standardized error payloads (`API_ERROR_CODES`), and global exception filtering.
- Health and reliability: `GET /api/v1/health`, `GET /api/v1/health/live`, `GET /api/v1/health/ready`, `X-Request-Id` propagation/sanitization, structured Pino logging with sensitive header/field redaction.
- Authentication: Supabase ES256/JWKS JWT verification, authenticated request context, invalid/expired token rejection, and password-recovery token rejection.
- Profile & onboarding foundation: `GET /api/v1/auth/me`, `GET /api/v1/profile/me`, `PATCH /api/v1/profile/me`, `PUT /api/v1/profile/onboarding`.

**Completion principle:** Every new module must reuse this foundation. Never build parallel auth, database pooling, validation, logging, or error-handling stacks.

### Phase 3: Security and Integration Sign-off — **VERIFIED / READY FOR SIGN-OFF**

**Objective:** Establish that the API foundation is secure, reliable, and ready to support full product modules without repeating already-verified audits.

**Completed and verified controls:**
- Supabase JWT verification, auth/authorization boundaries, and student RLS isolation.
- CORS allowlist and security headers (CSP, `X-Content-Type-Options`, `X-Frame-Options`, `Cache-Control: no-store`).
- Database failure classification (`503 DATABASE_UNAVAILABLE`, `504 DATABASE_TIMEOUT`), connection disposal on fatal/rollback/begin errors, and JWKS outage handling (`503 AUTH_PROVIDER_UNAVAILABLE`).
- Structured logging redaction (`Authorization`, `Cookie`, `x-api-key`, `x-acadhub-proxy-secret`, query-string stripping).
- GitHub Actions SHA pinning, least-privilege permissions, and read-only staging smoke checks (`scripts/staging-smoke-check.mjs`).
- Runtime rate limiting (tiered fixed-window limits for `auth`, `write`, `read`, `unauthenticated`, `readiness`, and `exempt`; standardized `429 RATE_LIMITED` with `Retry-After`, `RateLimit-*`, `X-Request-Id`, and bounded in-memory storage).
- Authenticated Cloudflare client-IP resolution (PR #28, commit `fb71499`):
  - Staging uses `TRUST_CLOUDFLARE_CLIENT_IP=true`, `CLOUDFLARE_ORIGIN_SECRET`, `TRUST_PROXY_HOPS=0`, and a Cloudflare Request Header Transform Rule (`http.host eq "api-staging.acadhub.study"`) setting `X-AcadHub-Proxy-Secret` with overwrite (`operation: "set"`).
  - Live staging verification confirmed separate `cf:` and `direct:` rate-limit buckets, rejection of forged `CF-Connecting-IP` (`403` at Cloudflare edge) and `X-Forwarded-For`, working `429` responses, and Render runtime logs (`verify-cf-auth-429`) showing **0 secret leaks** and **0 matches** for `x-acadhub-proxy-secret`.
- Dependency vulnerability triage completed (9 reported during `npm ci --include=dev`):
  - **0 critical runtime vulnerabilities** (`npm audit --omit=dev` = 0 critical, 2 high, 2 moderate). The 2 criticals (`vitest` / `tinypool`) plus `@vitest/mocker`, `@nestjs/cli`, and `workbox-build` are dev/build-only.
  - `drizzle-orm@0.41.0` (High, `GHSA-gpj5-g38j-94v9`): not currently exploitable (zero `sql.identifier()` / `sql.raw()` calls in `apps/api/src`); targeted upgrade to `^0.45.4` recommended in a small chore PR.
  - `zod@3.25.76` (High, `GHSA-mrhx-c7xc-m3w5`): mitigated by JWT auth, `write` rate limits, and Fastify `bodyLimit`; do **not** run `npm audit fix --force` (breaking v3 -> v4 change); tighten Fastify JSON `bodyLimit` (e.g. `128 KiB`) and schedule a deliberate Zod v4 migration separately.
  - `glob@13.0.7` & `minimatch@10.2.6` (Moderate, via `@fastify/static`): not exploitable (`ENABLE_API_DOCS=false` in production; no user input reaches glob/minimatch).

**Phase 3 rule:** Do not repeat completed security or integration audits without a demonstrated new regression or change.

---

## 3. Phase 4 & 5: Product Foundation Already Implemented

Before starting new product modules, recognize these live foundations already verified on staging:

- **Foundation A — Profile and Onboarding (Implemented & verified):**
  - `GET /api/v1/profile/me`, `PATCH /api/v1/profile/me`, `PUT /api/v1/profile/onboarding`.
  - Institution, department, programme, study mode, academic level, semester, course enrollment, quiet hours, and NDPA consent persistence.
- **Foundation B — Institutions and Academics (Catalog foundation implemented):**
  - `GET /api/v1/academic/institutions`, `GET /api/v1/academic/departments`, `GET /api/v1/academic/programmes`, `GET /api/v1/academic/course-offerings`.
  - LASU Computer Science pilot catalog seeded (`100L`–`400L`, Full-Time and Part-Time, first and second semesters).
- **Foundation C — Study Groups / Course Pods & Library Foundations (Implemented & verified on staging, PRs #22, #25, #41, #42):**
  - Core Pods: `GET /api/v1/pods`, `GET /api/v1/pods/:podId`, `POST /api/v1/pods`, `PATCH /api/v1/pods/:podId`, `POST /api/v1/pods/:podId/join`, `DELETE /api/v1/pods/:podId/members/me`, `DELETE /api/v1/pods/:podId/members/:memberUserId`.
  - Pod Workspace & Pod-Only File Sharing (PRs #41 & #42): `GET/POST/DELETE /api/v1/pods/:podId/{materials,files}`, `GET /api/v1/pods/:podId/files/:fileId/access`, `GET/POST/PATCH/DELETE /api/v1/pods/:podId/{links,notes}`, `GET/POST /api/v1/pods/:podId/messages`, plus private Library bookmarks & personal topic notes (`GET /api/v1/library/overview`, `/api/v1/library/bookmarks*`, `/api/v1/library/notes*`).
  - Migrations `0008`, `0009`, `0010`, and `0011` enforce max 5 members, ownership/RLS rules, single active pod per user per course, explicit least-privilege `authenticated` grants, and private pod-scoped file metadata (`pod_shared_files`).
  - **Architectural rule:** Course Pods and 1-to-1 study partner matching must remain completely separate features.

---

## 4. Product Module Roadmap (Phases 4 & 5 — Progressive Backend + Frontend Integration)

Frontend integration happens progressively alongside each backend module. A module is not complete until both the backend API and the student-facing frontend journey work end-to-end on staging.

### Module 1: Courses, Topics and Exam Timetable — **COMPLETED (Verified on Staging)**
- **Purpose:** Replace static `COURSE_CATALOG` (`seedData.ts`) and local-only progress/exam state with real backend persistence for enrolled courses, syllabus topics, topic completion, and exam countdowns.
- **Delivered backend & frontend:**
  - Course enrollments: `GET /api/v1/courses/enrollments`, `POST /api/v1/courses/enrollments`, `DELETE /api/v1/courses/enrollments/:courseOfferingId`.
  - Course details & topics: `GET /api/v1/courses/:slug`, `GET /api/v1/courses/:slug/topics`, `PUT /api/v1/courses/:slug/topics/:topicId/progress`.
  - Exam timetable (`Africa/Lagos` WAT): `GET/POST/PATCH/DELETE /api/v1/exams*`.
  - Connected `CoursesPage.tsx`, `CourseDetailPage.tsx`, `ExamTimetableModal.tsx`, `DashboardPage.tsx`, and `OnboardingPage.tsx` with persistent progress, live pod counts, and real not-found states.

### Module 2: Study Timers, Sessions and Analytics — **COMPLETED (Verified on Staging)**
- **Purpose:** Persist course timers, scheduled study blocks, and study sessions across devices, power truthful `Africa/Lagos` WAT study analytics, and compute verified `profiles.study_tier` (`New -> Bronze -> Silver -> Gold`).
- **Database migrations (applied on `acadhub-dev`):**
  - `0012_study_timers_sessions_and_tier_sync.sql`: extends `public.course_timers` & `public.study_sessions`, single running timer constraint, idempotency key, and `SECURITY DEFINER` `public.sync_my_study_tier()`.
  - `0013_scheduled_study_blocks_and_continuity.sql`: scheduled study blocks with multi-segment pause/resume continuity (PR #46).
  - `0014_study_blocks_overlap_and_stopwatch_default.sql`: `btree_gist` exclusion constraint enforcing concurrency-safe non-overlapping study blocks per student/date + stopwatch default + Teams-inspired `<StudyTimePicker>` (PR #51, merged in `staging` at `cd324a4`).
- **Delivered backend & frontend (`StudyModule`, `/api/v1/study/*`):**
  - Full timer CRUD, start/pause/resume/reset/segment-log/complete lifecycle, conflict-checked study block scheduling, paginated session history, WAT analytics & streaks, and verified tier sync wired into `StudyTimerPage.tsx`, `AnalyticsPage.tsx`, and `DashboardPage.tsx`.
- **Deliberate limitations / optional follow-ups:** Offline queued study session sync (`offlineDb.queuedStudySessions`), custom weekly hour goals, and session editing remain optional future enhancements.

### Module 3: Course Materials, Protected PDF Library and Offline Reading — **COMPLETED (Verified on Staging)**
- **Purpose:** Deliver verified past questions, lecture notes, handouts, and pod-shared documents from private Cloudflare R2 storage, rendered in protected in-app viewers and genuinely cached offline for 60 days with strict ownership-based original download rules.
- **Delivered backend, Worker & frontend (PRs #43, #46, #47, #48, #49, #52 — merged in `staging` at `74cdd55`):**
  - Private Cloudflare Worker `/api/media/*` HMAC-signed R2 proxy with `Accept-Ranges: bytes` (`200`/`206`/`416`) and `Cache-Control: private, no-store`.
  - Protected authenticated streaming endpoints (`/api/v1/library/materials/:materialId/{view,offline,download}` and `/api/v1/pods/:podId/files/:fileId/{view,offline,download}`) without exposing permanent or reusable R2 URLs.
  - Strict uploader-only original download enforcement (`uploaded_by === user.id`, HTTP `403` for non-owners & null `uploaded_by`) plus fail-closed frontend ownership gating and stale cross-account state clearing (PR #49 & PR #52).
  - `<LibraryMaterialViewerModal>`, `<PodFileViewerModal>` (PDF, image, text + full-screen mode), `<WatermarkedPdfReader>`, genuine user-scoped IndexedDB offline caching with 60-day TTL and online reconciliation, and pod-restricted file uploads.
- **Deferred to Module 7:** Moderated student material contribution uploads (`material_contributions`) and admin publishing dashboard remain deferred per [docs/deferred-admin-and-contributions-spec.md](./deferred-admin-and-contributions-spec.md).

### Module 4: Course Pod Group Messaging — **COMPLETED (Verified on Staging)**
- **Purpose:** Deliver a complete, responsive, member-only Course Pod group messaging experience (`kind = 'pod'`) with text messaging, private voice notes, image attachments, cross-window quoted-message navigation, and sender-only edit/delete — strictly separate from 1-to-1 partner DMs.
- **Delivered backend, Worker & frontend (PRs #53 & #54 — merged in `staging` at `fc35f51`):**
  - Migration `0015_pod_messaging_attachments_edit_delete.sql` applied on `acadhub-dev`.
  - Complete `/api/v1/pods/:podId/messages*` text, image, and voice-note endpoints with cursor pagination, `aroundMessageId` quote jump, `clientMutationId` idempotency, and sender-only edit/soft-delete.
  - Responsive AcadHub `<PodMessageComposer>`, `<PodConversationPanel>`, `<PodAudioPlayer>`, `<PodImageLightboxModal>`, live `MessagesPage.tsx` Pod inbox with latest previews/timestamps/unread dots, and Active/Archived `My Pods` filter.

### Module 5: One-to-One Study Partner Matching & Partner DMs — **IN PROGRESS (Priority 5)**
- **Purpose:** Private 1-to-1 study partner discovery, explicit request/accept workflow, blocking/unmatching, and private `partner_dm` threads — strictly separate from Course Pods.
- **Database migrations (`0016_partner_matching_and_dms.sql` & `0017_matching_programme_cohort_count.sql`, staging `acadhub-dev` only):**
  - Adds `matching_cross_institution` and `matching_preferred_courses` on `public.profiles` plus matching pool index, and `public.get_my_programme_matching_cohort_count()` for the `>= 4` programme cohort privacy gate with strict FT/PT isolation.
  - Hardens `public.partner_match_requests` with `responded_at`, `updated_at`, concurrency-safe active-pair uniqueness (`uq_partner_match_active_pair`), and lazy `pending -> expired` transitions.
  - Tightens `private.can_access_chat_thread` and `private.is_accepted_match_participant` so unmatching OR blocking immediately revokes Partner DM read/write access while preserving historical rows.
  - Adds least-privilege `SECURITY DEFINER` helpers (`get_partner_matching_candidates`, `get_partner_directory_profiles`, `validate_partner_request_target`, `accept_partner_match_request`, `block_partner_user`).
- **Backend scope (`MatchingModule`, `/api/v1/matching/*`):**
  - Deterministic compatibility scoring (`rankPartnerCandidates`) prioritizing shared courses, preferred focus courses, same programme/department/institution, academic level, study style, preferred slot, and `study_tier`, with cross-institution support when mutually opted in.
  - Complete request lifecycle (`GET/POST /requests`, `/accept`, `/decline`, `/cancel`, `/partners/:requestId/remove`, `/blocks`), preferences (`GET/PATCH /preferences`), and dedicated Partner DM endpoints (`GET /threads`, `GET/POST /threads/:threadId/messages`, `PATCH/DELETE /threads/:threadId/messages/:messageId`).
- **Frontend work:** Integrated `<StudyPartnersSection>` (Discover, Requests, My Partners, Preferences + Blocks) on `PodsPartnersPage.tsx`, `<PartnerConversationPanel>` & live `1-to-1 DMs` tab in `MessagesPage.tsx`, and live 1-to-1 Partner summary card on `DashboardPage.tsx`.
- **Status note:** Remains **IN PROGRESS** until CI and live staging acceptance pass (and legacy `match-partners` Edge Function retirement is confirmed).

### Module 6: Shared Course Bank, Topic Notes, Practice Quizzes & Adaptive Academic Catalogue — **IN PROGRESS (Priority 6)**
- **Purpose:** Adaptive academic catalogue with distinct student status (`Likely`/`Confirmed`) vs catalogue provenance (`Official`/`Curated`/`Student Proposed`), semester-separated course organisation, protected book-like study material reading, Course Bank with semester/topic filters, private topic notes, and multi-question practice quizzes.
- **Database migrations (`0018`–`0021`, staging `acadhub-dev` only):**
  - `0018`–`0020`: Adaptive catalogue provenance & session history, student proposals & confirmations (`course_offering_confirmations`, `course_change_signals`), Course Bank & topic notes, practice quizzes & attempts.
  - `0021_course_selection_status_and_flagging.sql`: Adds `profiles.course_selection_status` (`not_started` | `skipped` | `confirmed`) separating profile completion from course-selection completion, and least-privilege `SECURITY DEFINER` `public.flag_course_offering_issue(...)` for reporting course discrepancies without mutating official records.
- **Status note:** Remains **IN PROGRESS** pending live staging browser acceptance across onboarding, semester organisation, book-like PDF reader, partner matching request creation (4-column grant fix), course confirmation/flagging, and direct Dashboard Course Pod navigation.

### Module 7: Administration, Product Analytics, Platform Intelligence, Moderation & Account Lifecycle — **IN PROGRESS (Priority 7)**
- **Architecture & Governance Docs:** [docs/module7-analytics-architecture.md](./module7-analytics-architecture.md) · [docs/module7-privacy-and-governance.md](./module7-privacy-and-governance.md) · [docs/deferred-admin-and-contributions-spec.md](./deferred-admin-and-contributions-spec.md)
- **Slice 1 (Implemented on staging):**
  - Independent `@acadhub/admin` workspace (`apps/admin`) with staging Cloudflare config (`admin-staging.acadhub.study` -> `acadhub-admin-staging`) and production target config (`admin.acadhub.study` — deferred).
  - Forward-only migration `0022_admin_rbac_analytics_and_audit.sql` (staging `acadhub-dev` only): granular `admin_role_assignments` + `private.has_admin_permission()` + `public.get_my_admin_access()`, immutable `audit_logs` trigger (`trg_audit_logs_immutable`), extended `analytics_events` + `analytics_daily_rollups`, separate `operational_telemetry_events`, and hardened `profiles` lifecycle & `is_test_account` guards.
  - Canonical `@acadhub/shared` RBAC permission matrix & 10-domain allowlisted analytics event taxonomy with privacy key stripping, idempotent ingestion (`/api/v1/analytics/events`, `/api/v1/analytics/telemetry`), server-side authoritative tracking, and student app instrumentation (`analyticsClient.ts`).
  - Live Admin Control Centre (`/api/v1/admin/*` + `apps/admin`): Overview dashboard, Predefined & Custom Funnels with `k >= 5` small-cohort suppression, D1/D7/D30 Cohort Retention & transparent Product Insights, Feature Analytics, Operational Telemetry, Immutable Audit Logs, and Role Management with mandatory confirmation + audit logging.
- **Slice 2 (Implemented on staging):**
  - Forward-only migration `0023_module7_catalogue_moderation_lifecycle_billing.sql` (staging `acadhub-dev` only): `material_contributions`, `content_reports`, provider-neutral `subscription_plans` / `reward_definitions` / `contribution_reward_ledger` (inactive by default, zero fake revenue), and audited permission-gated admin RPCs.
  - Backend `/api/v1/admin/*` endpoints & `apps/admin` pages for **Catalogue Quality**, **Moderation & Reviews**, **Account Lifecycle**, and **Plans & Rewards**, plus [docs/module7-handover-and-seeding-plan.md](./module7-handover-and-seeding-plan.md).
- **Status note:** Slices 1 & 2 implemented on staging; ready for live staging acceptance, real-data seeding, and Phase 6 production-readiness review (Draft PR #23 remains untouched).

---

## 5. Dependency Summary & Delivery Status

| Delivery Phase | Scope | Status |
|---|---|---|
| Phase 1 | Infrastructure and deployment | Completed |
| Phase 2 | Initial API foundation | Working / Implemented |
| Phase 3 | Security and integration sign-off | Verified (targeted `drizzle-orm` / `bodyLimit` maintenance optional before/alongside Module 1) |
| Phase 4 | Product backend APIs | Next (starts with Module 1) |
| Phase 5 | Progressive frontend integration | Runs alongside Phase 4 per module |
| Phase 6 | Production readiness & approved release | Later (requires explicit human approval) |

| Priority | Product Module | Status |
|---|---|---|
| Foundation A | Profile and onboarding | Implemented & verified on staging |
| Foundation B | Institutions and academics catalog | Initial catalog implemented & verified |
| Foundation C | Study groups / Course Pods | Implemented & verified on staging |
| 1 | Courses, topics and exam timetable | **Completed** (verified on staging) |
| 2 | Study timers, sessions and analytics | **Completed** (verified on staging; PRs #46, #51) |
| 3 | Course materials and protected library (R2) | **Completed** (verified on staging; PRs #43, #47–#49, #52) |
| 4 | Course Pod group messaging | **Completed** (verified on staging; PRs #53, #54) |
| 5 | One-to-one study partner matching & DMs | **In Progress** (merged to staging; awaiting final live acceptance) |
| 6 | Shared course bank, topic notes, practice quizzes & adaptive academic catalogue | **In Progress** (migrations `0018`–`0021`, curated LASU CS import CLI, backend APIs, book-like reader & acceptance corrections implemented; awaiting live staging re-acceptance) |
| 7 | Administration, product analytics, platform intelligence, moderation & account lifecycle | **In Progress** (Slices 1 & 2 implemented on staging: `apps/admin`, RBAC, audit logs, analytics/funnels/retention/telemetry, catalogue quality, moderation, account lifecycle, billing foundation; awaiting live staging acceptance) |

---

## 6. Confirmed Existing UX Defects (Assigned to Coherent Modules)

Recheck each item in current code before fixing; do not spin up separate micro-PRs for these.

| Defect | Location | Assigned Module |
|---|---|---|
| Static `COURSE_CATALOG` and silent fallback to `COURSE_CATALOG[0]` on unknown slug | `CoursesPage.tsx`, `CourseDetailPage.tsx` | Module 1 |
| Hardcoded exam dates (`2026-12-10` / `2026-12-26`) and missing edit/delete | `ExamTimetableModal.tsx` | Module 1 |
| Unsaved onboarding level-toggle (`300L -> 500L -> 300L`) clears local draft `selectedCourseIds` | `OnboardingPage.tsx` | Module 1 |
| Dashboard Course Pod count reads local `threads` (`0 Course Pods`) instead of live pods | `DashboardPage.tsx` | Module 1 or Module 4 |
| Course timer creation uses free-text code/title instead of enrolled-course selector | `StudyTimerPage.tsx` | Module 2 |
| Simulated voice-note recorder creates fake messages without real audio storage | `MessagesPage.tsx` | Module 4 (disable until R2 voice notes land) |
| Archived solo pods remain mixed into `My Pods` without Active/Archived filter | `PodsPartnersPage.tsx` | Module 4 |
| `autoRenew` toggle appears interactive during free pilot without persisting | `SettingsPage.tsx` | Module 7 (or disabled during pilot) |

---

### App gaps found while rebuilding the public website

Noted for the app phase. None of these is started. The website is written for the finished product, so anything marked **Before launch** is already described there and must work before the site goes live.

- **Before launch. Semester breaks (product decision):** once a semester is over, inactivity must not lower a student's Study Tier. Today `calculateStudyTier` always counts the last four weeks, so a holiday drops everyone. `academic_calendar_events` already has `semester_start` and `semester_end` to build on.
- **Before launch. AI notes and quizzes:** the `ai-generate` function exists, but no student screen calls it. The home page, pricing, FAQ and terms still mention it.
- **Student Plus:** no checkout, and the Free limit on offline past questions (`freePastQuestionCourseAllowance`) is not enforced. The plan is inactive during the pilot.
- **Exam Mode:** never built, so its mentions were removed from the website. Quizzes do save as you go and resume.
- **Before launch. Reporting:** `ReportContentModal` and `/api/v1/reports` exist, but no screen opens the report window, so students cannot report a person or a message. They can remove and block a partner, and report wrong course details. The FAQ says a report never tells the other person who sent it.
- **Before launch. Wrong quiz answers and notes:** the API can flag a question and hide it after three flags, but the quiz screen has no button for it.
- **Before launch. Data retention:** `docs/module7-analytics-architecture.md` promises to purge usage events after 180 days and telemetry after 90, but no purge job exists. The privacy policy states no time limit until one does.
- **Before launch. Usage choice:** the setting that turns off usage data does not stop page visit counts, and Settings calls the data anonymous although it is linked to the account while signed in. The privacy policy says what happens today.
- **Pods when the starter leaves AcadHub:** deleting an account also deletes every pod that student started, for all its members. Hand the pod to another member instead, then update the privacy policy.
- **Copy of your data:** there is no export button. The privacy policy asks students to email for it.
- **Idle pods:** `podInactivityArchiveDays` is set to 30, but nothing uses it.
- **Swipe to reply:** not built. Replies work from a button.
- **New material alerts:** students are not told when a material is published for their course.
- **Public course list:** the website reads a fixed list in `seedData.ts`, not the live catalogue.

---

## 7. Standard 10-Step Engineering Workflow (Every Module)

1. **Existing implementation review:** Inspect existing frontend screens, API modules, DB tables, SQL migrations, RLS policies, triggers, Edge Functions, and tests first.
2. **Define actual gap:** Separate already working, partially implemented, unintegrated, missing, and broken/insecure items.
3. **Define API contracts:** Specify HTTP methods, routes, Zod/DTO schemas, auth/RBAC rules, errors, and pagination.
4. **Implement backend:** Reuse NestJS/Fastify modules, guards, `DatabaseService`, `ZodValidationPipe`, standardized `API_ERROR_CODES`, and Swagger decorators.
5. **Database changes:** SQL migrations in `supabase/migrations/` are the sole source of truth. Never use `drizzle-kit push`. Preserve RLS, avoid duplicate tables, use transactions for multi-step writes, update Drizzle schemas, and test migrations on `acadhub-dev` before completion.
6. **Automated tests:** Cover business rules, auth, authorization, RLS isolation, validation, error handling, transactions, and regressions — not just HTTP 200 happy paths.
7. **Swagger/OpenAPI documentation:** Document auth, request/response DTOs, and error responses.
8. **Staging verification:** Verify real persistence, authorization, RLS, error handling, and student journeys on staging (`https://staging.acadhub.study` & `https://api-staging.acadhub.study`).
9. **Frontend integration:** Reuse existing components, remove fake/simulated data for completed features, preserve UX/design, and handle loading/empty/success/error states cleanly.
10. **Validation & PR workflow:** Run `npm run typecheck`, `npm run test`, `npm run build`; audit `git status` and `git diff`; commit with coherent Conventional Commits; open **one PR targeting `staging`**; wait for `Typecheck, Test & Build`; preserve commit history (never squash without explicit approval).

---

## 8. Phase 6: Production Readiness Gate (Later — Explicit Human Approval Required)

Production (`main`, `https://acadhub.study`, Supabase `ishahurxmwjfekoayhxe`, production R2/Cloudflare/Render) remains untouched until all Phase 6 criteria pass and explicit approval is given:

- Agreed release modules implemented and verified end-to-end on staging with zero critical defects.
- Security checklist signed off (auth, RLS, CORS, rate limiting, Cloudflare origin-secret auth, log redaction, triaged dependencies, private R2 access, RBAC).
- Production migrations ordered, reviewed, backed up, and rollback/recovery plan verified (`docs/deployment-rollback-and-recovery.md`).
- Production API deployed and configured with isolated production secrets, R2 bucket, Supabase callbacks, and monitoring.
- Release tracked exclusively through Draft **PR #23** (`staging` -> `main`); never merge or replace PR #23 without explicit human approval.

---

## 9. Immediate Next Action

Complete CI verification and live staging browser acceptance for **Module 6: Shared Course Bank, Topic Notes, Practice Quizzes & Adaptive Academic Catalogue** (alongside remaining live acceptance for Module 5), before moving to Module 7 or Phase 6 production readiness.
