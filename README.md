# acadhub

A calm, structured study platform built for university students, launching with an opening free pilot for LASU Computer Science (Full-Time and Part-Time kept strictly separate).

- **Primary Domain:** `https://acadhub.study`
- **Support:** `hello@acadhub.study` · `+234 800 222 3482`
- **Design System:** Warm Ivory (`#FCF9EF`), Editorial Wine (`#8E2D3E`), Pastel Wine (`#F7E8EB`), Velvet Oxblood (`#44020F`), Anybody + Reddit Sans (website), Fraunces + Plus Jakarta Sans (app).

## Workspace Hierarchy

```text
acadhub/
├── package.json                  # npm workspaces root scripts (dev, build, typecheck, test)
├── tsconfig.base.json            # Shared strict TypeScript 5 configuration
├── .env.example                  # Required client & backend environment variables
├── packages/
│   └── shared/                   # @acadhub/shared: constants, Zod schemas, domain utilities & tests
│       └── src/
│           ├── constants.ts      # 10-min OTP, 45s resend, 60d offline TTL, 5 max pod/timers, ₦500/mo
│           ├── schemas.ts        # Shared Zod validation schemas for client & Edge Functions
│           ├── utils.ts          # Password strength, private Study Tier, Exam Timetable priority
│           └── utils.test.ts     # Vitest unit tests
├── apps/
│   └── web/                      # @acadhub/web: React 19 + Vite 6 + Tailwind v4 PWA + CF Worker
│       ├── wrangler.jsonc        # Cloudflare Workers Static Assets + native R2 binding + observability
│       ├── worker/index.ts       # Edge /api/health & HMAC-verified /api/media/* R2 streaming
│       ├── public/               # Favicon, security _headers, editorial illustrations
│       └── src/
│           ├── styles/           # Tailwind v4 @theme design tokens & animations
│           ├── lib/              # Supabase client, Dexie IndexedDB offline shelf, pilot seed data
│           ├── context/          # Session & interactive workspace state provider
│           ├── components/       # BrandLogo, GoogleSignInButton, PasswordInput, ExamTimetableModal
│           ├── layouts/          # PublicLayout, AuthLayout, AppLayout (sticky Warm Ivory navbars)
│           └── features/         # landing/, auth/, onboarding/, dashboard/, courses/, library/,
│                                 # pods/, messages/, timer/, analytics/, settings/
└── supabase/
    ├── config.toml               # 10-min OTP expiry (600s), 45s resend cooldown, Realtime config
    ├── seed.sql                  # LASU CS FT/PT programmes, initial courses & feature flags
    ├── migrations/
    │   ├── 0001_core_academic_schema.sql
    │   ├── 0002_library_quizzes_timers.sql
    │   ├── 0003_pods_matching_messaging.sql
    │   └── 0004_rls_policies.sql
    └── functions/
        ├── _shared/aiProvider.ts # Model-agnostic AIProvider interface + Gemini implementation
        └── paystack-webhook/     # HMAC-SHA512 verified Paystack webhook (₦500/month Student Plus)
```

## Quick Start (Local Development)

> **Windows PowerShell note:** Use `npm.cmd` and `npx.cmd` if script execution policy restricts `.ps1` shims.

1. Copy `.env.example` to `apps/web/.env.local` and fill in your Supabase URL & anon key (the app also runs cleanly in local pilot preview mode if env vars are unset).
2. Install dependencies across all workspaces:
   ```bash
   npm install
   ```
3. Run the web app locally:
   ```bash
   npm run dev
   ```
4. Verify types, unit tests, and production bundle:
   ```bash
   npm run typecheck
   npm run test
   npm run build
   ```

## Database & Edge Functions (Supabase)

```bash
supabase start
supabase db reset
supabase functions deploy paystack-webhook
```

Configure `R2_MEDIA_SIGNING_SECRET`, `PAYSTACK_SECRET_KEY`, and `GEMINI_API_KEY` as secrets in Supabase and Cloudflare before production launch.

The `delete-account` Edge Function also needs `ACADHUB_MEDIA_BASE_URL` set to the web origin of the same environment (for example `https://staging.acadhub.study` on staging), and `R2_MEDIA_SIGNING_SECRET` must match that environment's Worker. Without them, accounts with pod files are kept and the student is asked to retry, so files are never orphaned.

## Deployment (Cloudflare Workers + R2)

This project deploys as a **Cloudflare Worker with Static Assets** (not legacy Cloudflare Pages) with a native R2 binding (`MEDIA_BUCKET`) for private watermarked past papers and compressed pod voice notes:

```bash
cd apps/web
npx wrangler r2 bucket create acadhub-private-media
npx wrangler secret put R2_MEDIA_SIGNING_SECRET
npx wrangler deploy
```
