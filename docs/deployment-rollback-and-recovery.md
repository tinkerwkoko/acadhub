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
     - Run the read-only staging smoke check locally (`node scripts/staging-smoke-check.mjs`) or via GitHub Actions -> **Staging Smoke Check** -> **Run workflow** (note: GitHub only enables `workflow_dispatch` once `.github/workflows/staging-smoke.yml` exists on the default branch `main`; until then, run `node scripts/staging-smoke-check.mjs` directly from `staging`).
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

## 6. API Rate Limiting, Health Probes, and Readiness Escalation

### Runtime Rate Limiting (`apps/api/src/common/rate-limiter.ts`)

The NestJS/Fastify API enforces tiered fixed-window rate limiting before request body parsing and route execution:

| Tier | Matched Routes | Default Limit (60s window) | Environment Variable |
|---|---|---|---|
| **Exempt** | `OPTIONS`, `GET /api/v1/health`, `GET /api/v1/health/live`, `/docs`, `/openapi.json` | Unlimited | None |
| **Readiness** | `GET /api/v1/health/ready` | `300` | `RATE_LIMIT_READINESS_MAX` |
| **Auth** | `/api/v1/auth/*` | `30` | `RATE_LIMIT_AUTH_MAX` |
| **Write** | `POST`, `PUT`, `PATCH`, `DELETE` | `30` | `RATE_LIMIT_WRITE_MAX` |
| **Read** | `GET /api/v1/academic/*` and authenticated `GET`/`HEAD` routes | `120` | `RATE_LIMIT_READ_MAX` |
| **Unauthenticated** | Other non-catalog `GET`/`HEAD` routes without a Bearer token | `60` | `RATE_LIMIT_UNAUTHENTICATED_MAX` |

Additional controls: `RATE_LIMIT_ENABLED` (default `true`), `RATE_LIMIT_WINDOW_MS` (default `60000`), and `RATE_LIMIT_MAX_KEYS` (default `10000`).

- **HTTP `429` contract:** Rate-limited requests return the standardized JSON error payload with `code: "RATE_LIMITED"`, `requestId`, `retryAfterSeconds`, `Retry-After`, `X-Request-Id`, `RateLimit-*`, and `X-RateLimit-*` headers (never exposing SQL, stack traces, or credentials).
- **Proxy-safe client IP extraction & trust boundary:**
  - **Local default (`TRUST_CLOUDFLARE_CLIENT_IP=false`, `TRUST_PROXY_HOPS=0`):** Ignores `X-Forwarded-For`, `CF-Connecting-IP`, and `X-Real-IP` completely and uses the socket peer address.
  - **Why private socket IPs alone are NOT a trust boundary:** Render terminates TLS at its managed edge (custom client mTLS / Authenticated Origin Pulls are not supported on Render web services) and forwards traffic over an internal private network (`10.x`/`172.16.x`). A private `socket.remoteAddress` does not prove a request passed through our `acadhub.study` Cloudflare zone, and direct requests to `acadhub-api-staging.onrender.com` bypass our zone's rules. Furthermore, Render's `X-Forwarded-For` hop count behind Cloudflare Orange-to-Orange (O2O) can vary (`2` vs `3` hops), risking POP-wide collisions if `TRUST_PROXY_HOPS` is too low or spoofing bypasses if too high.
  - **Recommended Cloudflare + Render setup (opt-in authenticated origin header):**
    1. Generate a high-entropy secret (`>= 32` non-whitespace characters, e.g. `openssl rand -hex 32`).
    2. In **Cloudflare Dashboard -> `acadhub.study` -> Rules -> Transform Rules -> Modify Request Header**, create a rule scoped to `http.host eq "api-staging.acadhub.study"` (or production API host when approved) that uses **Set static** on header `X-AcadHub-Proxy-Secret` with that secret. Cloudflare overwrites any client-supplied value on every request entering our zone.
    3. In **Render -> `acadhub-api-staging` -> Environment**, set `TRUST_CLOUDFLARE_CLIENT_IP=true` and `CLOUDFLARE_ORIGIN_SECRET=<same secret>` (keep `TRUST_PROXY_HOPS=0`). Startup fails closed if `TRUST_CLOUDFLARE_CLIENT_IP=true` is set without a valid `>= 32`-char secret.
    4. At runtime, the API verifies `X-AcadHub-Proxy-Secret` in constant time (`SHA-256` + `timingSafeEqual`) before trusting a single normalized `CF-Connecting-IP` header, placing authenticated Cloudflare traffic in the `cf` bucket namespace (`<tier>:cf:<client-ip>`). `X-AcadHub-Proxy-Secret` is redacted from Pino logs and excluded from CORS allowed headers.
    5. **Direct `.onrender.com` / proxy-bypass handling:** Any request lacking a valid `X-AcadHub-Proxy-Secret` (such as direct traffic to `acadhub-api-staging.onrender.com` or forged `CF-Connecting-IP` headers) fails closed, ignores `CF-Connecting-IP`, falls back to `TRUST_PROXY_HOPS` (`0` = socket peer address), and is keyed in the separate `direct` bucket namespace (`<tier>:direct:<fallback-ip>`) so bypass traffic cannot exhaust or collide with authenticated Cloudflare client buckets.
    6. **Zero-downtime secret rotation:** Set `CLOUDFLARE_ORIGIN_SECRET_PREVIOUS` on Render to the old secret and `CLOUDFLARE_ORIGIN_SECRET` to the new secret, deploy Render, update the Cloudflare Transform Rule to the new secret, then remove `CLOUDFLARE_ORIGIN_SECRET_PREVIOUS`.
  - **Alternative (`TRUST_PROXY_HOPS=1..3`):** Preserved for non-Cloudflare reverse proxies when the exact upstream `X-Forwarded-For` hop count is verified (`entries[entries.length - TRUST_PROXY_HOPS]`).
- **Single-instance limitation & scaling path:** The default `InMemoryRateLimitStore` is memory-bounded (`RATE_LIMIT_MAX_KEYS`, pruning expired entries and evicting oldest keys when full) and fits a single Render web service instance. Counters reset on process restart and are not shared across multiple replicas. Before scaling horizontally, swap the `RateLimitStore` implementation to a shared Redis backend and pair it with Cloudflare edge rate-limiting rules.
- **How to verify safely:**
  - Automated full suite (limits, window reset, client isolation, spoofed headers, exemptions, eviction): `npm run test -w apps/api -- test/rate-limit.spec.ts`.
  - Live staging check (non-disruptive): send a single `GET https://api-staging.acadhub.study/api/v1/academic/institutions?pilotOnly=true` and confirm `RateLimit-Limit` and `RateLimit-Remaining` headers are returned. Do not run sustained flood tests against shared staging.

### Liveness vs. Readiness Behavior & Verification Boundaries

- **Liveness (`GET /api/v1/health`, `GET /api/v1/health/live`):** Process-only check (no database query). Returns `HTTP 200` with `status: "ok"` and `X-Request-Id` as long as the API process can serve HTTP traffic.
- **Readiness (`GET /api/v1/health/ready`):** Executes a bounded `SELECT 1` database check (`DatabaseService.checkReadiness()`). Returns `HTTP 200` (`checks.database: "ok"`) when PostgreSQL is reachable, or `HTTP 503` (`code: "DATABASE_UNAVAILABLE"`) when the database is unreachable or times out, without exposing hosts, URLs, or credentials.
- **Live staging vs. isolated failure testing:**
  - **Verify live on staging:** normal `200` liveness/readiness responses, `X-Request-Id` generation/echo/malformed-header sanitization, `401` auth enforcement, public catalog reads, and rate-limit headers via `scripts/staging-smoke-check.mjs`.
  - **Verify in isolated automated tests (never by disrupting shared staging):** database outage (`503 DATABASE_UNAVAILABLE`), query timeout (`504 DATABASE_TIMEOUT`), JWKS outage (`503 AUTH_PROVIDER_UNAVAILABLE`), broken pooled-connection disposal, and automatic readiness recovery are verified in `apps/api/test/reliability.spec.ts` and `apps/api/test/security.spec.ts`.

### Escalation Steps When Readiness Fails (`HTTP 503`)

1. **Isolate process vs. dependency:** Call `GET /api/v1/health/live`. If liveness is `200` while `/api/v1/health/ready` is `503`, the API process is up and the failure is downstream (Supabase PostgreSQL / Supavisor / TLS / network). If liveness also fails, inspect Render service crashes or deploy status first.
2. **Correlate in Render logs:** Capture `X-Request-Id` from the failing readiness response and search `acadhub-api-staging` Render logs for `DATABASE_UNAVAILABLE`, `DATABASE_TIMEOUT`, or TLS/certificate errors.
3. **Check Supabase & recent changes:** Inspect Supabase project health (`acadhub-dev` `lqxesyrmsezglgfmjjoi` on staging; `ishahurxmwjfekoayhxe` on production), active Supavisor connections, and whether a recent Render deploy or environment variable change altered `DATABASE_URL`, `DATABASE_SSL_MODE`, or `DATABASE_SSL_CA`.
4. **Mitigate & recover:** If a recent API deploy or config change triggered the failure, roll back on Render immediately (Section 3). If Supabase experienced a transient outage, monitor `GET /api/v1/health/ready` until it returns `HTTP 200` automatically (pooled broken connections are discarded on fatal errors). If the outage persists beyond transient recovery, escalate to Supabase support and hold any production releases.

---

## 7. Verifying Service Restoration After Rollback

A rollback is **not complete** until all of the following pass:

1. **Liveness probe:** `GET /api/v1/health` and `GET /api/v1/health/live` return `HTTP 200` (`status: "ok"`).
2. **Readiness probe:** `GET /api/v1/health/ready` returns `HTTP 200` (`status: "ok"`, `checks.database: "ok"`).
3. **Staging smoke check:** Run `node scripts/staging-smoke-check.mjs` (or GitHub Actions **Staging Smoke Check**) and confirm every check reports `PASS`.
4. **Authentication & authorization sanity check:**
   - Unauthenticated `GET /api/v1/profile/me` and `GET /api/v1/pods` return `HTTP 401` with structured `code` and `X-Request-Id`.
   - Signed-in test account loads `/app`, `/onboarding`, and `/app/pods-partners` without console or network errors.
5. **Logs & error rates:** Check Render API logs (using `X-Request-Id` for correlation) to confirm `5xx` errors (`DATABASE_UNAVAILABLE`, `DATABASE_TIMEOUT`, `AUTH_PROVIDER_UNAVAILABLE`, `INTERNAL_ERROR`) have returned to baseline (`0`).

---

## 8. Pre-Deployment Checklist (Staging & Future Production Releases)

- [ ] Feature branch was created from latest `staging` (or release PR is `staging` -> `main` with explicit human approval).
- [ ] `CI / Typecheck, Test & Build` is green on the PR head commit.
- [ ] Diff reviewed: no secrets, `.env` files, build artifacts, or unintended environment changes.
- [ ] Any new SQL migration in `supabase/migrations/` is forward-only, idempotent where appropriate, preserves RLS on all tables, and was reviewed for backwards compatibility with the currently running API version.
- [ ] If a migration is required, it is applied and verified in the target Supabase project **before** traffic depends on it (staging: `acadhub-dev` only; production: explicit human approval only).
- [ ] Required environment variables and secrets exist in Cloudflare Workers and Render for the target environment (never mixing staging and production credentials).
- [ ] Last known-good Cloudflare deployment version and Render deploy ID are noted for rapid rollback.

## 9. Post-Deployment Checklist

- [ ] Cloudflare Workers deployment (`acadhub-staging` / `acadhub`) completed with `success` on the expected commit SHA.
- [ ] Render API deployment (`acadhub-api-staging`) is marked **Live** on the expected commit SHA.
- [ ] `GET /api/v1/health` (`200`) and `GET /api/v1/health/ready` (`200`, `checks.database: "ok"`) verified.
- [ ] Automated read-only smoke check (`Staging Smoke Check` workflow / `scripts/staging-smoke-check.mjs`) passed.
- [ ] Core user journey verified in browser (authenticated profile load, academic onboarding/catalog, Course Pods).
- [ ] Logs inspected for unexpected `4xx` spikes, `5xx` errors, timeouts, or leaked sensitive fields.
