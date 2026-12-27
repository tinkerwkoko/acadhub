# AcadHub Module 7: Analytics, Telemetry & Admin Architecture

**Status:** Active Implementation (Staging Only — Production Untouched)  
**Domains:**
- **Staging:** Student `https://staging.acadhub.study` · Admin `https://admin-staging.acadhub.study` · API `https://api-staging.acadhub.study`
- **Production Target (Deferred until Phase 6 approval):** Student `https://acadhub.study` · Admin `https://admin.acadhub.study` · API `https://api.acadhub.study`

---

## 1. Architectural Separation (Three Distinct Streams)

AcadHub strictly separates three data streams so operational debugging, product intelligence, and compliance governance never bleed into each other:

| Stream | Table | Purpose | Access Permission | Contains User Content? |
|---|---|---|---|---|
| **Product Analytics** | `public.analytics_events` + `public.analytics_daily_rollups` | Funnels, drop-off, feature adoption, cohort retention | `analytics.read` | **Never** (strict allowlist) |
| **Operational Telemetry** | `public.operational_telemetry_events` | API latency, HTTP error rates, runtime errors, rate limits, upload/storage failures | `operations.read` | **Never** (sanitized codes & route patterns only) |
| **Administrative Audit Logs** | `public.audit_logs` | Immutable record of privileged admin mutations (roles, accounts, moderation, catalogue, subscriptions) | `audit.read` | **Metadata only** (before/after diffs, never secrets) |

---

## 2. Central Analytics System Technical Design

### 2.1 Event Ingestion
- **Server-side (authoritative):** Critical domain state transitions (`onboarding_completed`, `course_confirmed`, `course_enrolled`, `course_dropped`, `course_proposal_submitted`, `course_discrepancy_reported`, `quiz_started`, `quiz_submitted`, `study_session_recorded`, `pod_created`, `pod_joined`, `pod_left`, `matching_request_sent`, `matching_request_accepted`, `matching_request_declined`, `partner_blocked`, `note_created`, `material_contribution_submitted`, `material_contribution_approved`) are emitted directly inside NestJS services via `AnalyticsService.trackServerEvent(...)`.
- **Client-side (behavioural/UI):** Client interaction events (step views, search categories, filter changes, reading progress milestones `25%/50%/75%/100%`, bookmarks, navigation, explicit abandonment) are batched and sent to `POST /api/v1/analytics/events` with `eventId` (UUIDv4) and `sessionId`.
- **Consent respect:** Non-essential client behavioural analytics honour `profiles.ndpa_analytics_consent`. Core server-side operational/platform integrity counts remain minimal and privacy-safe.

### 2.2 Event Schema (Version `1`)
Every analytics event carries:
- `event_id` (`uuid`, primary key — idempotency key)
- `event_name` (`text` — strictly enumerated in `@acadhub/shared` `ANALYTICS_EVENT_NAMES`)
- `schema_version` (`integer`, default `1`)
- `created_at` (`timestamptz`)
- `user_id` (`uuid`, nullable for pre-auth registration/login events; `ON DELETE SET NULL` for NDPA erasure)
- `anonymous_id` (`text`, nullable — privacy-safe browser-local UUID for pre-auth registration funnel continuity)
- `session_id` (`text`, nullable — per-tab/per-visit ephemeral session UUID)
- `environment` (`'local' | 'staging' | 'production'`)
- `app_name` (`'web' | 'admin' | 'api'`)
- `source` (`'client' | 'server'`)
- `feature_area` (`'auth' | 'onboarding' | 'catalogue' | 'course_bank' | 'notes' | 'quizzes' | 'study_timer' | 'course_pods' | 'matching' | 'search' | 'navigation' | 'moderation' | 'subscriptions'`)
- `traffic_class` (`'real_student' | 'staging_fixture' | 'admin' | 'internal_test'`)
- Academic context (when permitted & non-identifying): `institution_id`, `department_id`, `programme_id`, `academic_level`, `semester`
- `correlation_id` (`text`, nullable — matches `X-Request-Id`)
- `properties` (`jsonb` — strictly allowlisted per event family, max 2 KiB)

### 2.3 Server-Side vs Client-Side Tracking
- **Server-side** is mandatory for every metric that affects activation, conversion, academic outcomes, moderation, or retention truthfulness (immune to ad-blockers, flaky mobile networks, or client tampering).
- **Client-side** supplements server events with UI-only signals (onboarding step views, reading milestones, search no-results, filter usage). Client events can NEVER spoof `source = 'server'` or override authenticated `user_id` or `traffic_class`.

### 2.4 Identity, Session Association & Traffic Classification
- Authenticated requests derive `user_id` strictly from the verified Supabase JWT (`sub`).
- Server-side ingestion checks `profiles.is_test_account`, `profiles.role`, and `admin_role_assignments` to assign `traffic_class`:
  - `staging_fixture` for seeded staging accounts (`is_test_account = true` or `@staging.acadhub.test`)
  - `admin` for administrative actors
  - `real_student` for ordinary student accounts
- Every admin analytics query filters `environment = current_env` and defaults to `traffic_class = 'real_student'` (with an explicit opt-in toggle in staging to inspect staging fixture traffic during testing). Staging and production data never mix.

### 2.5 Idempotency & Validation
- Every event carries a client- or server-generated UUID `event_id` backed by the primary key on `public.analytics_events` (`ON CONFLICT (event_id) DO NOTHING`). Retried network batches never double-count events.
- `packages/shared/src/analytics.ts` validates `event_name` against the canonical allowlist, rejects unknown top-level fields, and recursively strips/rejects forbidden privacy keys (`password`, `token`, `jwt`, `secret`, `body`, `content`, `markdown`, `message`, `noteText`, `email`, `phone`, `signedUrl`, `rawQuery`, `fileBytes`).

### 2.6 Storage, Indexing & Query Performance
- Raw events live in `public.analytics_events` with targeted composite B-tree indexes:
  - `(environment, traffic_class, created_at desc)` — overview & DAU/WAU/MAU windows
  - `(environment, traffic_class, event_name, created_at desc)` — funnel & feature queries
  - `(user_id, created_at desc)` — cohort retention & per-user progression
  - `(environment, traffic_class, feature_area, created_at desc)` — feature adoption rollups
- **Daily Rollups (`public.analytics_daily_rollups`):** Pre-aggregated `(rollup_date_wat, environment, traffic_class, event_name, feature_area, institution_id, programme_id, academic_level, semester)` storing `event_count` and `unique_user_count`, refreshed incrementally via `public.refresh_analytics_daily_rollups(p_since date)`. Overview and trend charts query daily rollups first rather than full-scanning raw events.
- **Statement timeout:** Admin analytics queries execute under bounded PostgreSQL `statement_timeout` (10 s) and strict `max_days` windows (default 30 days, max 365 days) so admin traffic never degrades student API latency.

### 2.7 Funnel & Retention Computation
- **Funnels:** Ordered distinct actor (`COALESCE(user_id::text, anonymous_id)`) progression within the selected date window: an actor reaches Step `i` only if they completed Step `i - 1` at `t_{i-1} <= t_i`. Computes `entered`, `completed`, `droppedOff`, `stepConversionPct`, `overallConversionPct`, `dropOffPct`, and `medianSecondsToStep`.
- **Meaningful Active Users:** Defined strictly via `MEANINGFUL_ACTIVITY_EVENTS` (course confirmation/enrolment, topic progress, material reading milestone, note creation/update, quiz start/submission, recorded study session, pod message/resource, partner match request/acceptance) — NOT passive page views.
- **Retention:** Registration cohort retention (D1, D7, D30, and weekly cohorts) calculated using `Africa/Lagos` (WAT) calendar dates.
- **Small-Cohort Privacy Suppression:** Cohort breakdowns with fewer than **5** unique students (`MIN_ANALYTICS_COHORT_SIZE = 5`) are automatically suppressed (`suppressed: true`, counts masked) to prevent individual re-identification.

### 2.8 Retention Policy & NDPA Data Deletion
- Raw `analytics_events`: retained 180 days (rolling purge job); `user_id` is automatically set to `NULL` (`ON DELETE SET NULL`) on account deletion while preserving anonymous aggregate counts.
- `analytics_daily_rollups`: retained 24 months (contains zero PII or user IDs).
- `operational_telemetry_events`: retained 90 days.
- `audit_logs`: immutable compliance record retained 36 months (`actor_id` `ON DELETE SET NULL` with role/action metadata preserved).

### 2.9 Failure Isolation
- Both client (`analyticsClient.ts`) and server (`AnalyticsService`) wrap event ingestion in non-throwing boundaries: analytics errors are logged safely without ever failing or delaying a student onboarding, course confirmation, quiz, pod, or matching request.

---

## 3. Canonical Event Taxonomy Summary (10 Domains)

All event names are enforced by `@acadhub/shared` (`ANALYTICS_EVENT_TAXONOMY`):

1. **Registration & Onboarding (`auth`, `onboarding`):** `registration_started`, `registration_completed`, `email_verified`, `login_succeeded`, `login_failed`, `onboarding_started`, `onboarding_step_viewed`, `onboarding_step_completed`, `onboarding_skipped`, `onboarding_resumed`, `onboarding_abandoned`, `profile_completed`, `institution_selected`, `department_selected`, `programme_selected`, `level_selected`, `course_selection_started`, `course_selection_completed`, `course_selection_skipped`, `first_course_confirmed`.
2. **Catalogue & Enrolment (`catalogue`):** `course_suggestions_viewed`, `course_confirmed`, `course_confirmation_reversed`, `course_added_manual`, `course_proposal_submitted`, `course_proposal_reused`, `course_proposal_reconciled`, `course_search_performed`, `catalogue_filter_applied`, `semester_selected`, `course_detail_viewed`, `course_enrolled`, `course_dropped`, `course_history_viewed`, `course_discrepancy_reported`.
3. **Course Bank & Materials (`course_bank`):** `course_bank_opened`, `material_search_performed`, `material_search_result_clicked`, `material_filter_applied`, `material_detail_opened`, `material_reading_started`, `material_reading_milestone`, `material_reading_completed`, `material_reading_abandoned`, `material_bookmark_created`, `material_position_resumed`, `material_offline_save_started`, `material_offline_save_completed`, `material_offline_opened`, `material_contribution_started`, `material_contribution_submitted`, `material_contribution_approved`, `material_contribution_rejected`, `material_contribution_correction_requested`.
4. **Personal Notes — Metadata Only (`notes`):** `note_created`, `note_updated`, `note_deleted`, `note_topic_assigned`, `note_topic_reassigned`, `note_search_performed`, `note_reopened`.
5. **Practice Quizzes (`quizzes`):** `quiz_catalogue_opened`, `quiz_started`, `quiz_attempt_resumed`, `quiz_question_navigated`, `quiz_answer_changed`, `quiz_submitted`, `quiz_abandoned`, `quiz_review_opened`, `quiz_question_flagged`, `quiz_retaken`.
6. **Study Timer & Sessions (`study_timer`):** `study_timer_opened`, `study_block_created`, `study_block_started`, `study_timer_paused`, `study_timer_resumed`, `study_timer_completed`, `study_timer_abandoned`, `study_session_recorded`, `study_schedule_conflict`.
7. **Course Pods (`course_pods`):** `pod_discovered`, `pod_opened`, `pod_created`, `pod_join_requested`, `pod_join_approved`, `pod_join_declined`, `pod_joined`, `pod_left`, `pod_file_shared`, `pod_link_shared`, `pod_note_shared`, `pod_message_sent`, `pod_message_edited`, `pod_message_deleted`, `pod_image_sent`, `pod_voice_note_sent`, `pod_message_replied`, `pod_activity_resumed`.
8. **Study Partner Matching (`matching`):** `matching_page_opened`, `matching_enabled`, `matching_disabled`, `matching_preferences_updated`, `matching_candidates_generated`, `matching_candidate_viewed`, `matching_request_initiated`, `matching_request_sent`, `matching_request_accepted`, `matching_request_declined`, `matching_request_cancelled`, `matching_request_expired`, `matching_partner_removed`, `matching_partner_blocked`, `partner_dm_initiated`, `partner_dm_resumed`.
9. **Search & Navigation (`search`, `navigation`):** `feature_search_performed`, `search_zero_results`, `search_result_selected`, `feature_filter_applied`, `feature_navigated`, `dead_end_encountered`.
10. **Moderation & Subscriptions (`moderation`, `subscriptions`):** `content_reported`, `moderation_action_taken`, `subscription_activated`, `subscription_cancelled`, `reward_issued`.
