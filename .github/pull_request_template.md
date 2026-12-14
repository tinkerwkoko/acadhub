## Summary and Motivation
<!-- Concise explanation of what changed and why. -->

## Target Base Branch
- [ ] Base branch is `staging` (all feature, fix, chore, docs, refactor, and security PRs)
- [ ] Base branch is `main` **only** for an approved release PR from `staging`

## Changed Areas
- [ ] `apps/web` (frontend / Cloudflare Worker)
- [ ] `apps/api` (NestJS backend)
- [ ] `packages/shared` (shared schemas / utilities)
- [ ] `supabase/migrations` (database schema / RLS)
- [ ] CI / documentation / tooling

## Validation and CI
- [ ] `npm run typecheck` passed locally
- [ ] `npm run test` passed locally
- [ ] `npm run build` passed locally
- [ ] Required GitHub check `Typecheck, Test & Build` passes

## Database and Migration Impact
- [ ] No database or migration changes
- [ ] Migration/schema impact reviewed (staging/dev only; production untouched without approval)

## Security and Secrets Review
- [ ] No secrets, JWTs, API keys, credentials, or `.env` files included
- [ ] No weakening of RLS policies, authentication checks, CORS, or security headers

## Staging Verification
- [ ] Relevant staging deployment(s) verified (`acadhub-staging` frontend and/or `acadhub-api-staging` API), or N/A for docs-only PRs

## Production Impact (Release PRs Only)
- [ ] Exact `staging` -> `main` diff inspected
- [ ] Production impact assessed (no unapproved Cloudflare, Render, Supabase, DNS, or env changes)
- [ ] Explicit human approval obtained before merging to `main`
