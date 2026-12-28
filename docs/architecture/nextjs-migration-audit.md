# Next.js Migration Audit & Environment Variable Matrix

**Date:** 2026-12-28
**Baseline:** `origin/staging` (`0620e69`)

## 1. Existing vs Target Architecture

- **Monorepo:** npm workspaces (`packages/shared`, `apps/web`, `apps/admin`, `apps/api`) — preserved.
- **`apps/web`:** React 19.1 + TypeScript + Vite 6 + React Router 7 + `vite-plugin-pwa` → **Next.js 16 App Router (`output: 'export'`)** + static PWA manifest/service worker + existing `worker/index.ts` R2 proxy.
- **`apps/admin`:** React 19.1 + TypeScript + Vite 6 + React Router 7 → **Next.js 16 App Router (`output: 'export'`)** deployed independently to `acadhub-admin-staging`.
- **`apps/api`:** NestJS + Fastify on Render — **unchanged**.

## 2. Environment Variable Migration Matrix (Names Only — Zero Secret Values)

| Existing Name | Application | Purpose | Classification | Target Name | Target Location | Required Change | Verification |
|---|---|---|---|---|---|---|---|
| `VITE_API_BASE_URL` | `web`, `admin` | Base URL for NestJS API | Public | `NEXT_PUBLIC_API_BASE_URL` | Cloudflare build vars & local `.env.local` | Rename | Verify requests hit `api-staging.acadhub.study` |
| `VITE_SUPABASE_URL` | `web`, `admin` | Supabase project URL | Public | `NEXT_PUBLIC_SUPABASE_URL` | Cloudflare build vars & local `.env.local` | Rename | Verify auth sign-in & session refresh |
| `VITE_SUPABASE_ANON_KEY` | `web`, `admin` | Supabase publishable/anon key | Public | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Cloudflare build vars & local `.env.local` | Rename | Verify auth & RLS scoping |
| `VITE_GOOGLE_CLIENT_ID` | `web` | Google Sign-In OAuth client ID | Public | `NEXT_PUBLIC_GOOGLE_CLIENT_ID` | Cloudflare build vars & local `.env.local` | Rename | Verify Google OAuth button |
| `VITE_APP_ENV` | `admin` | Environment badge (`staging`/`production`) | Public | `NEXT_PUBLIC_APP_ENV` | Cloudflare build vars | Rename | Verify badge displays `STAGING PORTAL` |
| `DATABASE_URL` | `api` | PostgreSQL connection string | Server-only | `DATABASE_URL` | Render | Retain | Verify `/api/v1/health/ready` |
| `SUPABASE_URL`, `SUPABASE_JWT_*` | `api` | JWT/JWKS verification | Server-only | Unchanged | Render | Retain | Verify `/api/v1/auth/me` |
| `R2_MEDIA_SIGNING_SECRET` | `api`, `web` Worker | Signed R2 `/api/media/*` proxy | Server-only | Unchanged | Render & Cloudflare Worker secret | Retain | Verify PDF viewing & pod upload |
| `CLOUDFLARE_ORIGIN_SECRET` | `api` | Authenticated Cloudflare client-IP | Server-only | Unchanged | Render & Cloudflare Transform Rule | Retain | Verify rate-limit IP isolation |

## 3. Compatibility & Risk Notes

- **46 files** currently import from `react-router` across `apps/web` and `apps/admin`.
- **Zero forced React/Vite upgrades:** `next@16.5.3` supports existing `react@19.1.0` cleanly.
- **PWA / Offline:** `apps/web/public/manifest.webmanifest` and service worker remain served directly from `public/` so Dexie offline reading and installability continue working with zero public caching of `/api/*` or authenticated responses. `apps/web/scripts/write-precache.mjs` lists the exported files in `out/sw.js` after each build, so the app shell opens offline.
- **Dynamic URL safety:** Static export preserves `not_found_handling: "single-page-application"` in `wrangler.staging.jsonc` so deep links like `/app/courses/:slug`, `/app/pods/:podId`, and `/users/:userId` resolve cleanly without SSR CPU overhead.
