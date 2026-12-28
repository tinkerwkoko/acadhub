# Contributing to AcadHub

This document defines the Git branching, pull request, validation, and release workflow for `tinkerwkoko/acadhub`.

## Branch Strategy

- **`main`** is the protected production release branch and repository default branch.
- **`staging`** is the protected integration and pre-production branch.
- Start every feature, fix, chore, documentation, refactor, and security branch from the latest `origin/staging`:

  ```bash
  git fetch origin
  git checkout staging
  git pull --ff-only origin staging
  git checkout -b feat/<short-description>
  ```

- Use descriptive branch prefixes:
  - `feat/` for new features
  - `fix/` for bug fixes
  - `chore/` for maintenance, tooling, or configuration
  - `docs/` for documentation updates
  - `refactor/` for structural refactoring
  - `security/` for security hardening and vulnerability fixes
- Never commit directly to `main` or `staging`.
- Use Conventional Commits (`feat:`, `fix:`, `security:`, `test:`, `refactor:`, `docs:`, `chore:`, `ci:`).

## Pull Request Workflow

- **Feature, fix, chore, docs, refactor, and security PRs** must target **`staging`**. Confirm the base branch is `staging` before creating the PR.
- **Release PRs** must use **`staging`** as the source branch and **`main`** as the target branch.
- Never use feature branches as release PR sources into `main`.
- Inspect the exact diff before opening or merging every release PR.
- Merging into `main` (production) requires explicit human approval.
- Delete merged feature branches once they are safely integrated into `staging`.

## Validation

Run all local workspace checks before opening a PR (on Windows PowerShell, use `npm.cmd`):

```bash
npm run typecheck
npm run test
npm run build
```

- Required GitHub Actions CI check on both `staging` and `main`: **`Typecheck, Test & Build`** (`.github/workflows/ci.yml`).
- All required checks must pass before merging.

## Security and Deployment

- Force pushes and branch deletion are blocked on protected branches (`main` and `staging`).
- Never bypass branch protection rulesets (`Protect main` and `Protect staging`).
- Never commit, print, or expose secrets, JWTs, API keys, database URLs, or `.env` values.
- Keep local, staging, and production configurations strictly separate (separate Cloudflare Workers, R2 buckets, Supabase projects, Google OAuth clients, and Render services).
- Any change to production infrastructure, DNS, Cloudflare, Render, Supabase, or production environment variables requires explicit approval.

## Monorepo Structure and Staging Deployments

- **`apps/web`**: Next.js 16 (static export) PWA frontend and Cloudflare Worker (`acadhub-staging` on `staging.acadhub.study`; `acadhub` on `acadhub.study`).
- **`apps/api`**: NestJS + Fastify backend API deployed on Render (`acadhub-api-staging` on `api-staging.acadhub.study`).
- **`packages/shared`**: Shared constants, schemas, and utilities consumed by workspace packages.

Frontend (Cloudflare Workers) and API (Render) staging deployments are separate services. When a change touches both or affects client-server contracts (including `packages/shared`), verify both staging deployments independently after merging into `staging`.
