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

### Module 2: Study Timers, Sessions and Analytics — **IN PROGRESS (Priority 2)**
- **Purpose:** Persist course timers and study sessions across devices, power truthful `Africa/Lagos` WAT study analytics, and compute verified `profiles.study_tier` (`New -> Bronze -> Silver -> Gold`).
- **Database migration:** `supabase/migrations/0012_study_timers_sessions_and_tier_sync.sql` (applied on `acadhub-dev`):
  - Extends `public.course_timers` with `course_offering_id`, `name`, `status` (`idle | running | paused | completed`), `accumulated_seconds`, `started_at`, `paused_at`, `completed_at`, `updated_at`, and `uq_course_timers_single_running_per_user` (at most 1 running timer per student) alongside existing `trg_max_five_course_timers` (max 5 timers per student).
  - Extends `public.study_sessions` with `course_offering_id`, `course_title`, `timer_id` (`ON DELETE SET NULL`), `status`, `idempotency_key` (`uq_study_sessions_user_idempotency`), and analytics/history indexes.
  - Adds `SECURITY DEFINER` `public.sync_my_study_tier()` (owned by `postgres`, strictly `auth.uid()`-scoped) so `profiles.study_tier` updates atomically from verified sessions while keeping direct client edits blocked (`42501`).
- **Backend endpoints (`StudyModule`, `/api/v1/study/*`):**
  - Timers: `GET /api/v1/study/timers`, `POST /api/v1/study/timers`, `PATCH /api/v1/study/timers/:timerId`, `POST /api/v1/study/timers/:timerId/{start,pause,resume,reset,complete}`, `DELETE /api/v1/study/timers/:timerId`.
  - Sessions: `GET /api/v1/study/sessions` (paginated), `POST /api/v1/study/sessions` (idempotent Open Stopwatch & enrolled-course session logging).
  - Analytics & tiers: `GET /api/v1/study/analytics?range=yesterday|7d|30d|custom&from=&to=`.
- **Calculation rules (authoritative on backend, `Africa/Lagos` WAT):**
  - Timer transitions enforce valid states (`idle/completed -> running -> paused -> running -> completed`; `reset` returns to `idle` without logging a session; `complete` uses `FOR UPDATE` locking + optional `idempotencyKey` and caps single sessions at 12 hours).
  - Qualifying study day: `>= 20 minutes` (`1200s`) total completed study duration on a WAT calendar day.
  - Study streaks: consecutive qualifying WAT days ending today or yesterday (`currentStreakDays`) and all-time maximum (`longestStreakDays`).
  - Study Tier (codified in `@acadhub/shared` & `public.sync_my_study_tier()`): `account_age_days < 14 -> New`; otherwise across rolling 28 WAT days: `>= 12 qualifying days -> Gold`, `>= 8 -> Silver`, else `Bronze`.
- **Frontend integration:** `StudyTimerPage.tsx` (enrolled-course selector, persisted clock with server-offset sync, delete confirmation), `AnalyticsPage.tsx` (SQL-aggregated KPIs, streaks, tier progress, course breakdown with most/least studied highlights, paginated history), and `DashboardPage.tsx` (real weekly/today/all-time hours, active WAT weekdays, verified tier, live timer preview).
- **Deliberate limitations / optional follow-ups:** Offline queued study session sync (`offlineDb.queuedStudySessions`), custom weekly hour goals, and session editing remain optional future enhancements.

### Module 3: Course Materials, Protected PDF Library and Offline Reading — **UPCOMING (Priority 3)**
- **Purpose:** Deliver verified past questions, lecture notes, and handouts from private Cloudflare R2 storage, rendered in the watermarked PDF.js reader and genuinely cached offline for 60 days.
- **Existing frontend:** `LibraryPage.tsx`, `WatermarkedPdfReader.tsx`, `offlineDb.ts`, `CourseDetailPage.tsx`.
- **Existing DB tables & storage:** `course_materials`, `material_reports`, `role_assignments`, `audit_logs`, private R2 bucket (`acadhub-private-media-staging`).
- **Backend scope:**
  - `GET /api/v1/courses/:slug/materials`
  - `POST /api/v1/materials/:id/access-url` (short-lived signed R2 download URL, replacing legacy `media-sign` Edge Function; never expose public R2 URLs)
  - `POST /api/v1/materials/:id/reports`
  - Authorized publishing (`owner` / scoped `role_assignments` Course Reps): `POST /api/v1/materials/upload-url` + finalize metadata (MIME/50 MB validation + `audit_logs`).
- **Frontend work:** Store real PDF blobs in IndexedDB (`offlineDb.ts`) instead of stub metadata, enforce 60-day TTL expiry, wire real bookmarking and reporting, replace hardcoded `SAMPLE_PAGES`.
- **Essential:** Real material listing, private R2 signed URLs, genuine offline PDF caching + 60-day expiry, reporting, authorized upload/publishing.
- **Optional:** Cross-device bookmark sync, in-reader search/resume, audio/video media.

### Module 4: Course Pod Group Messaging — **UPCOMING (Priority 4)**
- **Purpose:** Complete Course Pods collaboration with member-only group chat (`kind = 'pod'`), completely separate from 1-to-1 partner DMs.
- **Existing frontend:** `MessagesPage.tsx`, `PodsPartnersPage.tsx`.
- **Existing DB tables:** `chat_threads`, `chat_messages`, `course_pods` (RLS fixed in migration `0006`).
- **Backend scope:**
  - Atomically create `chat_threads` (`kind = 'pod'`) inside `PodsService.createPod()` (plus controlled backfill for existing pods).
  - `GET /api/v1/messages/threads`, `GET /api/v1/messages/threads/:threadId/messages` (cursor pagination), `POST /api/v1/messages/threads/:threadId/messages` (text + `replyToMessageId`, updating `course_pods.last_activity_at`).
  - Immediate RLS/membership access revocation on leave/removal.
- **Frontend work:** Add "Open Pod Chat" in Pod Details; connect live Pod GCs in `MessagesPage.tsx`; keep 1-to-1 tab separate until Module 5; disable simulated voice-note button until real R2 audio upload exists; add Active/Archived filter to `My Pods`.
- **Essential:** Atomic pod thread creation, authenticated thread/message APIs, cursor pagination, text + quote-reply, strict membership authorization.
- **Optional:** Realtime push/WebSockets, read receipts, unread counts, compressed R2 voice notes.

### Module 5: One-to-One Study Partner Matching — **UPCOMING (Priority 5)**
- **Purpose:** Private 1-to-1 study partner discovery, explicit request/accept workflow, blocking/unmatching, and private `partner_dm` threads — strictly separate from Course Pods.
- **Existing frontend:** `PodsPartnersPage.tsx` (1-to-1 section), `DashboardPage.tsx`, `MessagesPage.tsx`.
- **Existing DB tables:** `partner_match_requests`, `user_blocks`, `chat_threads`.
- **Backend scope:**
  - `GET /api/v1/matching/suggestions` (deterministic compatibility scoring on shared courses, programme/level, study style, preferred slot, verified `study_tier`; cohort privacy threshold >= 4 opted-in peers; never leak email/contact before mutual acceptance).
  - `GET/POST /api/v1/matching/requests`, `POST /api/v1/matching/requests/:id/{accept,decline,unmatch}` (7-day expiry; accepting atomically creates `chat_threads` with `kind = 'partner_dm'`), `POST/DELETE /api/v1/matching/blocks`.
  - Retire legacy `supabase/functions/match-partners` Edge Function after verification.
- **Essential:** Opt-in controls, privacy threshold, deterministic scoring, request lifecycle + 7-day expiry, blocking/unmatching, atomic partner DM creation.
- **Optional:** Scheduled expiry cleanup job, mutual contact-handle reveal, advanced scoring.

### Module 6: Shared Course Bank, Topic Notes and Practice Quizzes — **UPCOMING (Priority 6)**
- **Purpose:** Provide shared, course-grounded topic notes and a multi-question practice quiz bank amortized across all students in the same canonical course.
- **Existing frontend:** `CourseDetailPage.tsx` (topic notes + quiz tab).
- **Existing DB tables:** `shared_topic_notes`, `shared_quiz_questions`, `quiz_question_flags` (with existing `trg_quiz_flag_autohide` at 3 distinct student flags).
- **Backend scope:**
  - `GET /api/v1/courses/:slug/topics/:topicId/notes` (with `source_citations`)
  - `GET /api/v1/courses/:slug/quiz-questions` (filterable by topic, type, Study/Exam mode)
  - `POST /api/v1/quiz-questions/:id/flags`
  - Controlled, grounded content generation (admin/owner or quota-bounded workflow replacing legacy `ai-generate` Edge Function).
- **Essential:** Shared topic notes with citations, MCQ & True/False Study Mode with explanations, real flagging + 3-flag auto-hide (replacing the single hardcoded AVL MCQ).
- **Optional:** Timed Exam Mode, theory questions/rubric grading, quiz score history on Analytics, student-triggered generation.

### Module 7: Administration, Moderation, Student Contributions & Account Lifecycle — **DEFERRED / UPCOMING (Priority 7)**
- **Deferred Specification (Authoritative):** [docs/deferred-admin-and-contributions-spec.md](./deferred-admin-and-contributions-spec.md) — **Status: DEFERRED (not authorized for implementation during the current student-facing delivery phases).**
- **Purpose:** Enable server-side admin & Course Rep RBAC, an Admin PDF Review Dashboard, a moderated Student Material Contributions workflow (quarantine R2 upload -> admin review -> publish), subscription reward administration with an anti-abuse ledger, immutable audit logs, NestJS account deletion, and post-pilot `Student Plus` (`₦500/mo`) Paystack billing behind feature flags.
- **Current student-app behavior:** Student material contribution surfaces (`CourseDetailPage`, `LibraryPage`) must display a clear **"Coming Soon"** state with zero unreviewed file upload paths until this deferred phase is explicitly authorized.
- **Existing DB tables:** `role_assignments`, `audit_logs`, `material_reports`, `subscriptions`, `feature_flags`, `analytics_events`.
- **Backend & frontend scope (deferred):** Server-side RBAC for owners/admins/Course Reps, quarantine-to-published PDF moderation workflow (`material_contributions`), append-only `contribution_reward_ledger`, moderation queues, `DELETE /api/v1/profile/me` (replacing legacy `delete-account` Edge Function), and feature-flagged Paystack billing (`autoRenew` persistence + webhook verification).
- **Essential before multi-department expansion:** Course Rep/Admin RBAC, moderated material publishing & PDF review dashboard, NestJS account deletion, immutable audit logging.
- **Optional until post-pilot:** Paystack billing activation, contribution subscription rewards, auto-renew management, first-party `analytics_events` ingestion.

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
| 2 | Study timers, sessions and analytics | **In Progress** |
| 3 | Course materials and protected library (R2) | Next (after Module 2 merge) |
| 4 | Course Pod group messaging | Upcoming |
| 5 | One-to-one study partner matching & DMs | Upcoming |
| 6 | Shared course bank, notes and quizzes | Upcoming |
| 7 | Administration, moderation and account lifecycle | Upcoming |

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

Complete staging verification and merge of **Module 2: Study Timers, Sessions & Analytics**, then proceed to **Module 3: Course Materials, Protected PDF Library & Offline Reading** (building directly on the private R2 Worker proxy and Library/Pod Workspace foundations merged in PRs #41 and #42).
