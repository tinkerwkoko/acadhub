# AcadHub Deployment, Rollback, and Recovery Runbook

This runbook documents how AcadHub staging and future production deployments are triggered, verified, rolled back, and recovered safely.

**Core principle:** Application rollback and database recovery are distinct operations. Rolling back application code is fast and low-risk; blindly reversing database migrations or dropping columns/tables can cause irreversible data loss.

---

## 1. Environment & Deployment Architecture

| Environment | Frontend (Cloudflare Workers) | Backend API (Render) | Database & Auth (Supabase) | Branch |
|---|---|---|---|---|
| **Staging** | `acadhub-staging` -> `https://staging.acadhub.study` | `acadhub-api-staging` -> `https://api-staging.acadhub.study` | `acadhub-dev` (`lqxesyrmsezglgfmjjoi`) | `staging` |
| **Production** | `acadhub` -> `https://acadhub.study` | Not yet deployed (human approval required) | Production (`ishahurxmwjfekoayhxe`) | `main` |

### How Staging Deployments Are Triggered and Verified

1. **Cloudflare Workers (`acadhub-staging`):**
   - Triggered automatically by Cloudflare Workers Builds on pushes/merges to `staging`.
   - Build command: `npm run build -w apps/web`
   - Deploy command: `npx wrangler deploy --config apps/web/wrangler.staging.jsonc`
   - Verification:
     - Check GitHub commit check-run **`Workers Builds: acadhub-staging`** (must show `completed` / `success`).
     - Confirm the live HTML at `https://staging.acadhub.study/` references the newly built JS bundle (`assets/index-<hash>.js`).
2. **Render Web Service (`acadhub-api-staging`):**
   - Triggered automatically by Render Git integration on pushes/merges to `staging`.
   - Note: Render deploy status does not always emit a blocking GitHub PR check. **Never assume a green PR check means Render deployed successfully.**
   - Verification:
     - Inspect the **Deploys** tab in the Render dashboard for `acadhub-api-staging` and confirm the latest commit SHA shows **Live**.
     - Run the read-only staging smoke check (`node scripts/staging-smoke-check.mjs` locally or via GitHub Actions -> **Staging Smoke Check** -> **Run workflow**).
3. **Database Migrations (`supabase/migrations/`):**
   - Migrations are **never** run automatically during CI or app deployment.
   - Apply migrations manually to `acadhub-dev` first, verify `supabase_migrations.schema_migrations` and database objects, and only promote to production with explicit human approval.

### Detecting Deployment Failures

A deployment must be treated as **failed or incomplete** (never a successful release) if any of the following occur:
- `CI / Typecheck, Test & Build` fails.
- `Workers Builds: acadhub-staging` fails or stays stuck.
- Render `acadhub-api-staging` deploy status is `Build failed`, `Deploy failed`, or still running a prior commit SHA.
- `GET /api/v1/health/ready` returns `HTTP 503` (`DATABASE_UNAVAILABLE`) or times out.
- `scripts/staging-smoke-check.mjs` exits non-zero.
- Elevated `5xx` error rates (`DATABASE_UNAVAILABLE`, `DATABASE_TIMEOUT`, `AUTH_PROVIDER_UNAVAILABLE`, `INTERNAL_ERROR`) appear in Render logs.

---

## 2. Rolling Back a Failed Frontend Deployment (Cloudflare Workers)

Use Cloudflare's instant deployment rollback first to restore service in seconds, then align Git.

### Immediate Service Rollback (Cloudflare Dashboard)
1. Open **Cloudflare Dashboard -> Workers & Pages -> `acadhub-staging`** (or `acadhub` for production).
2. Open **Deployments** (or **Version History**).
3. Locate the last known-good version deployed before the failing commit.
4. Select **Rollback** and confirm with a short incident note (e.g., `Rollback after broken staging deploy <sha>`).
5. Wait ~15-30 seconds for edge propagation.

### Aligning Git After Rollback
Cloudflare Workers Builds will re-deploy the broken commit on the next push to the branch unless Git is also updated:
1. Create a revert branch from `staging` (`fix/revert-<short-sha>`).
2. Run `git revert <bad-merge-commit-sha>` (or revert specific commits).
3. Open a PR into `staging`, wait for `Typecheck, Test & Build` to pass, and merge.

---

## 3. Rolling Back a Failed API Deployment (Render)

### Immediate Service Rollback (Render Dashboard)
1. Open **Render Dashboard -> `acadhub-api-staging`** -> **Events / Deploys**.
2. Locate the last known-good deploy marked `Live` prior to the broken release.
3. Click **Rollback to this deploy** (note: Render re-deploys the previously built image/commit without rebuilding from scratch when available).
4. Monitor **Logs** for clean startup and verify `GET /api/v1/health` (`200`) and `GET /api/v1/health/ready` (`200`).
5. Do **not** change environment variables during a code rollback unless a bad env var change itself caused the outage.

### Aligning Git After Rollback
1. Revert the offending API commit(s) via a PR targeting `staging` (never push directly to `staging` or `main`).
2. Confirm Render builds and marks the reverted commit **Live**.

---

## 4. Handling Frontend and API Version Incompatibility

Because Cloudflare Workers (`apps/web`) and Render (`apps/api`) deploy independently from the same monorepo, a brief skew window or partial deploy failure can cause the frontend and API to run different versions.

### Symptoms
- Frontend requests fail with `400 VALIDATION_ERROR` (new/renamed request fields rejected by strict Zod schemas).
- Frontend requests fail with `404 RESOURCE_NOT_FOUND` (frontend calling an endpoint not yet live on Render).
- Frontend crashes rendering an API response whose shape changed.

### Recovery Procedure
1. **Identify which side failed or lagged:**
   - Check `https://api-staging.acadhub.study/openapi.json` (on staging) and Render **Deploys** to verify what API version is live.
   - Check Cloudflare **Deployments** to verify what frontend commit is live.
2. **Choose the safer rollback order:**
   - If the **API deploy failed** while the **frontend succeeded**: roll back the **frontend** on Cloudflare Workers immediately so users match the still-live older API, then fix and re-deploy the API before re-enabling the frontend change.
   - If the **API deploy succeeded** with a breaking response change while the **frontend failed or is cached**: roll back the **API** on Render first (provided the database schema remains compatible with the previous API version).
3. **Prevention rule (Expand-and-Contract):**
   - Always make API additions backwards-compatible first (add optional fields / new endpoints without removing or renaming existing fields), deploy API + DB first, update frontend second, and remove deprecated fields only in a later release.

---

## 5. Database Migration Rollback Limitations and Recovery Procedures

**Application rollback != database rollback.** Rolling back `apps/api` or `apps/web` does **not** undo SQL migrations applied to Supabase PostgreSQL, and reversing migrations blindly is frequently unsafe.

### Why Blind Migration Reversal Is Dangerous
- Dropping newly added tables or columns permanently destroys data written after the deployment.
- Dropping or relaxing RLS policies, `SECURITY DEFINER` helpers, or triggers can expose cross-user data or break authorization invariants.
- Enum value removals (`ALTER TYPE`) are not supported in-place in PostgreSQL.
- `supabase_migrations.schema_migrations` drift makes future migrations unpredictable.

### Safe Recovery Strategy by Failure Type

| Scenario | Safe Action | Never Do |
|---|---|---|
| **Additive migration** (new table, nullable column, new index, new helper function) caused an app bug | Roll back **application code only**. Leave the additive schema objects in place; old app code ignores them safely. | Do not drop tables/columns containing new user writes. |
| **Broken RLS policy or trigger** blocking legitimate requests | Write and test a **forward-fix migration** (e.g., `0009_fix_...sql`) restoring the correct policy/trigger definition, apply it to `acadhub-dev`, verify with RLS tests, and commit via PR. | Do not disable RLS (`ALTER TABLE ... DISABLE ROW LEVEL SECURITY`) to bypass an error. |
| **Incompatible constraint or default change** | Ship a **forward-fix migration** relaxing or correcting the constraint/default without deleting rows. | Do not `TRUNCATE` or manually `DELETE` user records. |
| **Data corruption or catastrophic destructive migration** (not safely reversible via forward-fix) | Immediately put affected endpoints/service into maintenance or roll back app writers to stop further writes, then execute **Supabase Backup / Point-in-Time Recovery (PITR)** to a timestamp just before the destructive migration. | Do not attempt ad-hoc manual `DELETE`/`UPDATE` fixes in production without a verified backup snapshot first. |

### When a Migration Is Not Safely Reversible
1. **Stop the bleeding first:** Roll back the application deployment (or disable the affected route/feature) so no further corrupted writes occur.
2. **Assess impact read-only:** Inspect row counts and affected tables without mutating data.
3. **Prefer forward-fix over down-migration:** Author a new forward-only numbered migration (`00XX_...sql`) that repairs schema/policies non-destructively and preserves user data.
4. **Escalate to PITR/backup restore only when data integrity is compromised:** Note that PITR restores the entire database to a point in time (creating an RPO window where writes after that timestamp are lost); require explicit human sign-off before restoring.

---

## 6. Verifying Service Restoration After Rollback

A rollback is **not complete** until all of the following pass:

1. **Liveness probe:** `GET /api/v1/health` and `GET /api/v1/health/live` return `HTTP 200` (`status: "ok"`).
2. **Readiness probe:** `GET /api/v1/health/ready` returns `HTTP 200` (`status: "ok"`, `checks.database: "ok"`).
3. **Staging smoke check:** Run `node scripts/staging-smoke-check.mjs` (or GitHub Actions **Staging Smoke Check**) and confirm every check reports `PASS`.
4. **Authentication & authorization sanity check:**
   - Unauthenticated `GET /api/v1/profile/me` and `GET /api/v1/pods` return `HTTP 401` with structured `code` and `X-Request-Id`.
   - Signed-in test account loads `/app`, `/onboarding`, and `/app/pods-partners` without console or network errors.
5. **Logs & error rates:** Check Render API logs (using `X-Request-Id` for correlation) to confirm `5xx` errors (`DATABASE_UNAVAILABLE`, `DATABASE_TIMEOUT`, `AUTH_PROVIDER_UNAVAILABLE`, `INTERNAL_ERROR`) have returned to baseline (`0`).

---

## 7. Pre-Deployment Checklist (Staging & Future Production Releases)

- [ ] Feature branch was created from latest `staging` (or release PR is `staging` -> `main` with explicit human approval).
- [ ] `CI / Typecheck, Test & Build` is green on the PR head commit.
- [ ] Diff reviewed: no secrets, `.env` files, build artifacts, or unintended environment changes.
- [ ] Any new SQL migration in `supabase/migrations/` is forward-only, idempotent where appropriate, preserves RLS on all tables, and was reviewed for backwards compatibility with the currently running API version.
- [ ] If a migration is required, it is applied and verified in the target Supabase project **before** traffic depends on it (staging: `acadhub-dev` only; production: explicit human approval only).
- [ ] Required environment variables and secrets exist in Cloudflare Workers and Render for the target environment (never mixing staging and production credentials).
- [ ] Last known-good Cloudflare deployment version and Render deploy ID are noted for rapid rollback.

## 8. Post-Deployment Checklist

- [ ] Cloudflare Workers deployment (`acadhub-staging` / `acadhub`) completed with `success` on the expected commit SHA.
- [ ] Render API deployment (`acadhub-api-staging`) is marked **Live** on the expected commit SHA.
- [ ] `GET /api/v1/health` (`200`) and `GET /api/v1/health/ready` (`200`, `checks.database: "ok"`) verified.
- [ ] Automated read-only smoke check (`Staging Smoke Check` workflow / `scripts/staging-smoke-check.mjs`) passed.
- [ ] Core user journey verified in browser (authenticated profile load, academic onboarding/catalog, Course Pods).
- [ ] Logs inspected for unexpected `4xx` spikes, `5xx` errors, timeouts, or leaked sensitive fields.
