# ADR-0001: Migrate `apps/web` and `apps/admin` to Next.js App Router

- **Status:** Accepted
- **Date:** 2026-12-28
- **Scope:** `apps/web` (student app + PWA) and `apps/admin` (admin portal)
- **Unchanged:** `apps/api` (NestJS + Fastify), `packages/shared`, Supabase, Cloudflare R2, Render

## Context

Both frontends previously used React 19.1 + TypeScript + Vite 6 + React Router 7. We are migrating both frontends to Next.js 16 (`next@16.5.3`) with the App Router while preserving the existing monorepo, NestJS backend, Supabase projects, Cloudflare Workers hosting, R2 media proxy (`apps/web/worker/index.ts`), and **zero additional recurring infrastructure cost**.

## Evaluated Cloudflare Deployment Options

| Approach | React Compatibility | Wrangler Compatibility | Notes |
|---|---|---|---|
| **Next.js 16 App Router (`output: 'export'`) on Cloudflare Workers Static Assets** *(Selected)* | Native with existing `react@19.1.0` | Existing `wrangler@4.172.1` | Preserves `worker/index.ts` `/api/media/*` untouched; $0 extra CPU/hosting cost; full App Router + `next/*` + `NEXT_PUBLIC_*` conventions; zero public caching of private data. |
| `vinext@1.4.9` | Requires upgrading to `react@19.3.1`, `vite@8`, `@vitejs/plugin-rsc` | Native Workers | Too much unrelated dependency churn for this migration; remains an easy future opt-in if full SSR/RSC on Workers is later required. |
| `@opennextjs/cloudflare@1.21.2` | Compatible with `next@16.5.2+` | Compatible (`^4.160.1`) | Adds unnecessary SSR CPU overhead and custom Worker wrapping since NestJS remains the authoritative API and authenticated workspaces are client-rendered. |

## Decision

1. Migrate both `apps/web` and `apps/admin` to **Next.js 16 App Router (`next@16.5.3`, `output: 'export'`, `images: { unoptimized: true }`)**.
2. Keep **npm workspaces** (`package.json` + `package-lock.json`) rather than introducing pnpm or Turborepo.
3. Keep **`apps/api` (NestJS + Fastify)** as the single authoritative backend for business logic, authorization, JWT verification, rate limiting, and payments.
4. Keep **all existing credentials, Supabase projects, Cloudflare Workers (`acadhub-staging`, `acadhub-admin-staging`), R2 buckets, and Render services** untouched.
5. Convert public frontend env vars from `VITE_*` to `NEXT_PUBLIC_*`. No secrets ever use `NEXT_PUBLIC_`.
6. Retain existing Vite configs in Git history for immediate rollback until staging verification succeeds.

## Trade-offs & Reconsideration Criteria

- Dynamic authenticated routes (`/app/courses/[courseSlug]`, `/app/pods/[podId]`, `/users/[userId]`) use client-side App Router navigation (with query/fallback routing supported via Cloudflare Workers Static Assets SPA fallback) so no student or admin data is ever cached publicly or pre-rendered at build time.
- Reconsider `vinext` or `@opennextjs/cloudflare` only if future public SEO requirements demand per-request server-side rendering of dynamic database pages.
