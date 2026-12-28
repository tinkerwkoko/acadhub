# AcadHub Engineering & Agent Guide (`AGENTS.md`)

This file is the operational guide for AI agents and engineers working in `tinkerwkoko/acadhub`.
It is anchored to the single living master roadmap in [docs/product-roadmap.md](docs/product-roadmap.md). Do not create competing roadmaps; update `docs/product-roadmap.md` when module or phase status changes.

---

## 1. Repository & Runtime Architecture

Monorepo using npm workspaces (`apps/*`, `packages/*`):

- **`apps/web`** — Next.js 16 (static export) + React + TypeScript PWA frontend deployed on Cloudflare Workers.
- **`apps/api`** — NestJS 11 + Fastify 5 + Drizzle ORM + `pg` REST API (`/api/v1`) deployed on Render.
- **`packages/shared`** — Shared constants, validation schemas, and utilities consumed by `web` and `api`.
- **`supabase/migrations/`** — Authoritative forward-only SQL migrations (`0001`–`0015`+) and RLS policies.
- **`supabase/functions/`** — Legacy Edge Functions being progressively replaced by NestJS API modules.
- **`docs/product-roadmap.md`** — Single master product & engineering roadmap.
- **`docs/deployment-rollback-and-recovery.md`** — Deployment, rollback, rate-limiting, and recovery runbook.
- **`CONTRIBUTING.md`** — Git branching, PR, and CI workflow rules.

### Environments (Strict Separation)

| Environment | Frontend | Backend API | Supabase Project | R2 Bucket | Branch |
|---|---|---|---|---|---|
| **Staging** (active dev target) | `https://staging.acadhub.study` (`acadhub-staging`) | `https://api-staging.acadhub.study` (`acadhub-api-staging`) | `acadhub-dev` (`lqxesyrmsezglgfmjjoi`) | `acadhub-private-media-staging` | `staging` |
| **Production** (**DO NOT TOUCH**) | `https://acadhub.study` (`acadhub`) | Not yet deployed | `ishahurxmwjfekoayhxe` | Production R2 | `main` |

**Hard production boundary:** Never modify `main`, production Cloudflare Workers/DNS/R2, production Supabase, production Render resources, or Draft release tracker **PR #23** (`staging` -> `main`) without explicit human approval.

---

## 2. Core Engineering Principles

1. **Build on what already exists:** Inspect existing frontend pages, API modules, SQL migrations, RLS policies, triggers, and Edge Functions before designing anything new. Never build duplicate tables or parallel auth/DB/logging/error stacks.
2. **Preserve working functionality:** Reuse `apps/api/src/modules/auth`, `DatabaseService` (`withUserContext` / `withAnonymousContext`), `GlobalExceptionFilter`, `API_ERROR_CODES`, `ZodValidationPipe`, `registerRateLimitHook`, and Pino redaction.
3. **No fake functionality:** Never present local-only persistence, hardcoded sample items, or simulated controls (e.g., simulated voice notes) as real backend features. If something is unimplemented, state it clearly in the UI.
4. **Keep Course Pods and 1-to-1 Partner Matching strictly separate:** Course Pods (group study, `course_pods`) and 1-to-1 study partner matching (`partner_match_requests`, `partner_dm`) must never be merged into one workflow or data model.
5. **Avoid unnecessary re-audits:** Do not re-audit already-verified Phase 1–3 infrastructure or security controls without a concrete new change or regression.
6. **Coherent scope:** Group related backend, frontend, test, and UX defect fixes into one module PR rather than dozens of tiny micro-PRs or one giant unrelated commit.

---

## 3. Current Roadmap & Next Sequence

Source of truth: [docs/product-roadmap.md](docs/product-roadmap.md).

- **Completed Foundations (live on staging):**
  - Phase 1: Infrastructure & staging deployment (Cloudflare Workers + Render + Supabase + R2).
  - Phase 2: API foundation (`health`/`live`/`ready`, ES256/JWKS auth, `profile/me`, `profile/onboarding`, `academic/*`).
  - Phase 3: Security & reliability hardening (standardized errors, `X-Request-Id`, DB/JWKS failure handling, runtime rate limiting, authenticated Cloudflare client-IP resolution via `X-AcadHub-Proxy-Secret`, Render log redaction check, and dependency triage).
  - Product Foundations: Profile & Onboarding, Academic Catalog (LASU CS pilot), Course Pods & Workspace + Library Bookmarks/Notes foundations (PRs #22, #25, #41, #42; migrations `0008`–`0011`), and **Module 1: Courses, Topics & Exam Timetable** (completed and verified on staging).

- **Phase 4 & 5 Product Modules (implement in order, backend + frontend per module):**
  1. **Module 1 (COMPLETED): Courses, Topics & Exam Timetable** — Live enrolled courses, syllabus topics, topic completion progress, and WAT exam timetable CRUD.
  2. **Module 2 (COMPLETED): Study Timers, Sessions & Analytics** — Persistent `course_timers` (max 5 trigger, scheduled study blocks, concurrency-safe `btree_gist` overlap exclusion constraint, stopwatch-first UI + Teams-style `StudyTimePicker` in PRs #46 & #51, migrations `0012`–`0014`), idempotent `study_sessions`, WAT (`Africa/Lagos`) analytics & streaks, and server-computed `profiles.study_tier` via `public.sync_my_study_tier()`.
  3. **Module 3 (COMPLETED): Course Materials, Protected PDF Library & Offline Reading (R2)** — Private R2 proxy & streaming, protected in-app `<WatermarkedPdfReader>` & `<LibraryMaterialViewerModal>`, user-scoped IndexedDB offline reading with 60-day TTL & online reconciliation, pod file sharing & full-screen viewer (PRs #47–#48), and strict uploader-only original download enforcement + fail-closed non-owner UI hiding (PRs #49 & #52).
  4. **Module 4 (COMPLETED): Course Pod Group Messaging** — Redesigned responsive AcadHub composer, text messaging with pagination & idempotency (`client_mutation_id`), private R2 voice notes & image attachments (`chat_message_attachments`, migration `0015`), cross-window quoted-message jump (`aroundMessageId`), owner-only edit/delete with soft-delete tombstones, live `MessagesPage` Pod inbox, and Active/Archived `My Pods` filter (PRs #53 & #54).
  5. **Module 5 (IN PROGRESS): 1-to-1 Study Partner Matching & Partner DMs** — Separate from Course Pods; migrations `0016_partner_matching_and_dms.sql` & `0017_matching_programme_cohort_count.sql` (`uq_partner_match_active_pair`, `>= 4` programme cohort privacy threshold + FT/PT isolation, least-privilege `SECURITY DEFINER` discovery/accept/block helpers, strict unmatch/block DM revocation), NestJS `MatchingModule` (`/api/v1/matching/*`), deterministic compatibility scoring with cross-institution opt-in, `<StudyPartnersSection>`, `<PartnerConversationPanel>`, and live `1-to-1 DMs` inbox tab in `MessagesPage`. (Do not mark completed until live staging acceptance passes.)
  6. **Module 6 (IN PROGRESS): Shared Course Bank, Topic Notes, Practice Quizzes & Adaptive Academic Catalogue** — Migrations `0018_adaptive_catalogue_notes_and_quizzes.sql` & `0019_fix_propose_course_ambiguous_col.sql` (`departments.faculty`, `course_offerings` provenance/verification status, `course_offering_history`, `course_offering_confirmations`, `course_change_signals`, `course_materials.topic_id` + safe uploader helper, course-level `student_topic_notes` with nullable `topic_id` `ON DELETE SET NULL` and 20,000-char limit, `practice_quizzes`, column-level `shared_quiz_questions` answer-key revocation, `quiz_attempts` / `quiz_attempt_answers` with immutability triggers & server-side `score_quiz_attempt`), curated LASU CS dataset (`data/catalog/lasu-computer-science.csv`) + staging-only import CLI (`scripts/catalogue-import.mjs`), NestJS `CatalogueService` (`/api/v1/courses/suggestions|confirm|proposals|:slug/history`), `LibraryService.listCourseBank` (`/api/v1/library/bank`), `QuizzesModule` (`/api/v1/quizzes/*`), and frontend `<CourseSuggestionsPanel>`, `<MarkdownNoteEditor>`, `<PracticeQuizPanel>`, Course Bank search/filters, and course-level notes. (Keep **IN PROGRESS** until CI and live staging browser acceptance pass.)
  7. **Module 7: Administration, Moderation, Account Lifecycle & Post-Pilot Billing** — Scoped Course Rep ops (`role_assignments`, `audit_logs`), NestJS account deletion, moderated student contributions (deferred), feature-flagged post-pilot Paystack billing (`subscriptions`).

---

## 4. Mandatory Workflow for Every Module

Follow this exact sequence for every feature task:

1. **Bounded inspection first:** Inspect only the relevant existing frontend components, API modules, DB tables, SQL migrations, RLS policies, triggers, and tests.
2. **State the real gap:** Clearly distinguish working, partial, unintegrated, and missing pieces before editing.
3. **Define contracts:** Lock routes, Zod validation schemas, response DTOs, auth/RLS rules, pagination, and error codes (`API_ERROR_CODES`).
4. **Database rules:**
   - Author forward-only numbered SQL migrations in `supabase/migrations/` only when schema/RLS/index changes are genuinely required.
   - **Never run `drizzle-kit push`.** Update Drizzle schemas in `apps/api/src/database/schema/` to mirror SQL migrations.
   - Preserve RLS on every table; use DB transactions (`withUserContext`) for multi-step writes; apply and verify migrations on `acadhub-dev` (`lqxesyrmsezglgfmjjoi`) only — never production.
5. **Backend + Swagger + Tests:** Implement NestJS module, update OpenAPI DTOs/decorators (`apps/api/src/docs/openapi.ts`), and write automated tests covering business rules, auth, authorization, RLS/transaction behavior, validation, and error sanitization.
6. **Frontend integration:** Connect existing UI components via `apps/web/src/lib/apiClient.ts`, remove static/mock data for completed capabilities, preserve existing design, and handle loading/empty/error states cleanly.
7. **Verification:**
   - Run full workspace checks (on Windows PowerShell use `npm.cmd`):
     ```bash
     npm run typecheck
     npm run test
     npm run build
     ```
   - After staging deployment, verify with `node scripts/staging-smoke-check.mjs` and real staging user journeys without mutating real user data.

---

## 5. Security & Dependency Guardrails

- **Authentication & RLS:** Always enforce JWT verification via `SupabaseAuthGuard` and execute user queries inside `DatabaseService.withUserContext(user)`. Never rely on frontend-only authorization or expose email/contact details without consent.
- **Secrets & Logs:** Never commit, log, echo, or include secrets, JWTs, database URLs, cookies, or `X-AcadHub-Proxy-Secret` in code, responses, screenshots, or reports. Keep sensitive headers redacted in `LOG_REDACT_PATHS` (`apps/api/src/app.factory.ts`).
- **Rate Limiting & Proxy Trust:** Never blindly enable Fastify `trustProxy: true` or trust unauthenticated `CF-Connecting-IP` / `X-Forwarded-For` headers. Keep `TRUST_CLOUDFLARE_CLIENT_IP=false` and `TRUST_PROXY_HOPS=0` as safe local defaults.
- **Storage:** Protected academic materials must live in private R2 buckets accessed only via short-lived server-authorized signed URLs.
- **Dependencies:** Never run `npm audit fix --force` blindly. Triage runtime (`npm audit --omit=dev`) vs. dev-only advisories and test targeted upgrades carefully.

---

## 6. Git, Branching & PR Rules

- Always start from latest `origin/staging`:
  ```bash
  git fetch origin
  git checkout -b <prefix>/<short-description> origin/staging
  ```
  Allowed prefixes: `feat/`, `fix/`, `chore/`, `docs/`, `refactor/`, `security/`.
- **Never** push directly to `staging` or `main`, force-push protected branches, or bypass `Protect main` / `Protect staging` rulesets.
- Make coherent Conventional Commits (`feat(api): ...`, `fix(web): ...`, `test(api): ...`, `docs(...): ...`) and preserve commit history (do not squash unless explicitly approved).
- Open **one PR targeting `staging`** (`--base staging`), wait for `CI / Typecheck, Test & Build` to pass, and **do not merge** without approval.
- Keep **PR #23** (`staging` -> `main`) untouched in Draft until Phase 6 production release is explicitly approved.
