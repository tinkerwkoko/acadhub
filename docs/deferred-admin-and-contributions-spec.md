# AcadHub Deferred Future-Phase Specification: Administration, Student Material Contributions & Subscription Rewards

> **Status:** **DEFERRED — NOT AUTHORIZED FOR IMPLEMENTATION YET**  
> **Scope Protection:** This document records the approved product and engineering requirements for a future administration & moderation phase. **Do not implement** any admin dashboard, admin PDF review queue, student-contribution upload/moderation workflow, or subscription reward automation during the current student-facing delivery phases.
>
> **Master Roadmap Reference:** [docs/product-roadmap.md](./product-roadmap.md) (Module 7: Administration, Moderation, Student Contributions & Account Lifecycle).

---

## 1. Purpose & Deferral Boundary

AcadHub's current priority is completing and validating the **student-facing application** on staging.

Until this deferred phase is explicitly authorized:
- Students **must not** be given an unreviewed public file upload path for course materials.
- Student-facing screens (`CourseDetailPage`, `LibraryPage`) must display a clear **"Student Material Contributions — Coming Soon"** notice explaining that moderated student contributions will open in a future release.
- No admin UI, admin RBAC endpoints, moderation queues, or subscription reward ledgers should be built or exposed.

---

## 2. Scope of the Deferred Phase

When explicitly authorized in Module 7, this phase will deliver six tightly integrated capabilities:

### 2.1 Admin Dashboard & Server-Side RBAC
- Dedicated role-based administration interface backed strictly by server-side RBAC (`role_assignments` + NestJS guards + PostgreSQL RLS — never frontend-only checks).
- Distinct operational roles:
  - **Super Admin / Owner:** Full institutional catalog management, role assignment, moderation override, subscription/reward oversight, and audit log review.
  - **Department / Course Admin (or verified Course Rep):** Scoped strictly to their assigned institution, department, programme, or course offerings.
- Core admin views:
  - Pending PDF contribution review queue.
  - Published course materials inventory (archive, supersede, withdraw).
  - Flagged content & `material_reports` / `quiz_question_flags` triage.
  - Subscription & reward ledger inspection.
  - Read-only immutable `audit_logs` explorer.

### 2.2 Admin PDF Review Dashboard
- Dedicated moderation queue listing all submitted student PDFs with:
  - Submitter metadata (student ID, institution, department, programme, level).
  - Target canonical course / `course_offering_id`, semester, academic session, and material category (past question, lecture note, lab manual, tutorial sheet, summary).
  - File metadata (original filename, sanitized storage key, byte size, SHA-256 checksum for duplicate detection, page count, malware/PDF-integrity verification status).
- Secure in-browser PDF inspection via short-lived, admin-authorized signed R2 URLs targeting a **quarantine/staging R2 prefix** (never public bucket access).
- Moderation actions:
  - **Approve & Publish:** Moves/promotes the verified PDF from the quarantine R2 prefix to the protected published R2 prefix, creates/activates the `course_materials` record, notifies the student, and triggers eligible reward evaluation.
  - **Request Revision / Reject:** Requires a structured rejection reason (e.g., unreadable scan, duplicate of existing paper, wrong course, copyrighted textbook, corrupted PDF, inappropriate content), notifies the student, schedules quarantine object cleanup, and awards zero reward.
  - **Duplicate Detection:** Flags identical SHA-256 hashes or matching `(course_offering_id, academic_session, category)` entries before approval so duplicate uploads cannot be farmed for rewards.

### 2.3 Full Student-Contribution Moderation Lifecycle & File Security
- **Submission flow (student side, enabled only after admin review is live):**
  - Authenticated student selects an enrolled or department-scoped course offering, material category, academic session, and title.
  - Backend issues a short-lived, size-capped, content-type-restricted pre-signed upload URL into a private **quarantine** R2 prefix (never directly into published materials).
  - Mandatory validation gates before queueing:
    - Strict MIME + `%PDF-` magic-byte verification (reject non-PDF masquerading files, executables, active JS/embedded-script payloads where applicable).
    - Enforced file-size ceiling and per-student daily/weekly upload rate limits.
    - SHA-256 content hashing for exact duplicate rejection.
    - Explicit student attestation confirming academic relevance and non-violation of platform rules.
- **State machine:** `draft` -> `uploaded_quarantine` -> `pending_review` -> (`approved_published` | `rejected` | `withdrawn`).
- **Privacy & safety:** Unapproved submissions are strictly invisible to other students (enforced via RLS + backend queries).

### 2.4 Subscription Reward Administration & Ledger
- **Incentive model:** Verified, approved student material contributions can grant controlled subscription rewards (e.g., bonus days of `Student Plus` access or fee credits) under admin-configurable rules.
- **Anti-abuse & accounting requirements:**
  - Append-only **reward ledger** table linking `(contribution_id, recipient_user_id, reviewer_user_id, reward_type, reward_days_or_amount, status, created_at)` with a unique constraint preventing double-awarding for the same contribution.
  - Monthly/semester reward caps per student to prevent upload farming.
  - Duplicate or subsequently withdrawn/revoked contributions cannot generate new rewards; admins can revoke unconsumed rewards with mandatory audit reasons.
  - Server-side subscription expiry extension (`subscriptions`) executed atomically inside a PostgreSQL transaction alongside the ledger insert and audit log entry.
  - Clear admin controls to pause, cap, or adjust reward eligibility without code deploys (via `feature_flags` / admin policy config).

### 2.5 Audit Logs
- Every privileged action (submission approval, rejection, material takedown, role grant/revocation, reward grant/revocation, subscription adjustment) must write an immutable row to `audit_logs` inside the same database transaction, capturing:
  - `actor_user_id`, `actor_role`, `action`, `target_type`, `target_id`, `metadata` (sanitized JSON, never secrets/tokens), `request_id`, and timestamp.

### 2.6 Student & Admin Notifications
- Clear, actionable notifications when:
  - A student's contribution is received (`pending_review`).
  - A contribution is approved and published (including any reward applied).
  - A contribution is rejected (including the structured reason).
  - Admins have queued contributions exceeding SLA thresholds (digest/badge, not noisy spam).

---

## 3. Backend & Database Expectations (When Authorized)

- **Migrations:** Forward-only numbered SQL migrations in `supabase/migrations/` (never `drizzle-kit push`), with RLS enabled and tested on every new table.
- **Expected tables/extensions:**
  - `material_contributions` (submission metadata, quarantine object key, SHA-256 hash, moderation state machine, reviewer ID, rejection reason, published `course_material_id`).
  - `contribution_reward_ledger` (append-only, idempotent reward grants/revocations tied to `material_contributions` and `subscriptions`).
  - Reuse existing `role_assignments`, `audit_logs`, `course_materials`, `material_reports`, `subscriptions`, and `feature_flags`.
- **R2 isolation:** Separate private quarantine prefix (`quarantine/...`) from published course materials prefix (`published/...`), with lifecycle expiry rules cleaning up rejected/abandoned quarantine uploads.
- **API routes (planned under `/api/v1`):**
  - Student contribution endpoints (`/api/v1/contributions/*`) — authenticated, rate-limited, student-scoped.
  - Admin moderation endpoints (`/api/v1/admin/contributions/*`, `/api/v1/admin/materials/*`, `/api/v1/admin/rewards/*`, `/api/v1/admin/audit-logs`) — protected by `SupabaseAuthGuard` + server-side `AdminRoleGuard` + RLS.

---

## 4. Recommended Implementation Sequence (Phases A–E)

When explicitly authorized in the future, execute in five sequential, independently testable phases:

- **Phase A — RBAC, Audit Logging & Admin Shell:** Server-side `AdminRoleGuard`, `role_assignments` policies, transactional `audit_logs` helper, and protected admin route shell.
- **Phase B — Quarantine Upload & Contribution Intake:** `material_contributions` migration, private R2 quarantine upload signing, PDF/size/hash validation, rate limiting, and student submission UI replacing the "Coming Soon" card.
- **Phase C — Admin PDF Review Dashboard:** Moderation queue UI, secure quarantine PDF preview, duplicate warning, atomic approve/promote-to-published or reject flows, and student status notifications.
- **Phase D — Subscription Reward Ledger & Caps:** `contribution_reward_ledger` migration, atomic reward issuance on approval, anti-farming caps, revocation workflow, and admin reward oversight UI.
- **Phase E — End-to-End Staging Validation & Security Sign-Off:** RLS cross-role penetration tests (standard student cannot access admin or other students' pending uploads), duplicate/replay reward tests, quarantine cleanup verification, and full CI pass before any production consideration.

---

## 5. Acceptance Criteria (For Future Implementation)

1. A standard student can never read, approve, reject, or list another student's `pending_review` or `rejected` PDF submission (verified by live RLS + API tests).
2. No student-uploaded PDF ever appears in `course_materials` or the student library without an explicit admin approval record and matching `audit_logs` entry.
3. Non-PDF payloads, oversized files, and duplicate SHA-256 submissions are rejected server-side before moderation or reward eligibility.
4. Approving the same contribution twice is idempotent and can never grant duplicate subscription rewards.
5. Every admin action produces an immutable `audit_logs` entry with `actor_user_id`, `request_id`, and target metadata.
6. All staging tests, typecheck, unit/integration tests, and production builds pass without touching production infrastructure.

---

## 6. Scope Protection Rules

- **Do not** begin Phases A–E until the user explicitly authorizes Module 7 / Admin & Contributions implementation.
- **Do not** expose half-built admin routes, fake upload buttons, or client-side role toggles in the student app.
- **Do not** modify production databases, production R2 buckets, or Draft release tracker **PR #23**.
