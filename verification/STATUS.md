# Verification Status Ledger

Canonical status of what has actually been verified on `qwykz`, at which level (`L0`–`L4` defined in [`README.md`](README.md)), and what remains partial or unverified.

## Built-In Framework & Stack Verification

| Stack | L0 (Types & Templates) | L1 (Scaffold, Unit & Matrix) | L2 (Install, Typecheck & Build) | L3 (Local DB / Docker HTTP Smoke + `--admin`) | L4 (Live Cloud Providers) | Known Gaps / Honest Boundaries |
| --- | --- | --- | --- | --- | --- | --- |
| **Express** | Verified (`2026-12-20`) | Verified (`2026-12-20`, incl. DB `requireRole` + `--admin`) | Verified (`2026-12-20`, `local`/`supabase`/`clerk` + `--admin`) | Verified (`2026-12-20`, 4 backend + 8 fullstack = 12/12 pass w/ `--admin`) | Verified (`2026-12-20`, Supabase DB + live Clerk & Supabase JWT HTTP RBAC) | `POST /api/auth/login` intentionally returns `400` under Clerk (frontend SDK owns sign-in). |
| **Hono** | Verified (`2026-12-20`) | Verified (`2026-12-20`, incl. DB `requireRole` + `--admin`) | Verified (`2026-12-20`, `local`/`supabase`/`clerk` + `--admin`) | Verified (`2026-12-20`, 4 backend + 8 fullstack = 12/12 pass w/ `--admin`) | Verified (`2026-12-20`, Supabase DB + live Clerk & Supabase JWT HTTP RBAC) | `POST /api/auth/login` intentionally returns `400` under Clerk (frontend SDK owns sign-in). |
| **Elysia** | Verified (`2026-12-20`) | Verified (`2026-12-20`, incl. DB `requireRole` + `--admin`) | Verified (`2026-12-20`, `local`/`supabase`/`clerk` + `--admin`) | Verified (`2026-12-20`, 4 backend + 8 fullstack = 12/12 pass w/ `--admin`) | Verified (`2026-12-20`, Supabase DB + live Clerk & Supabase JWT HTTP RBAC) | `POST /api/auth/login` intentionally returns `400` under Clerk (frontend SDK owns sign-in). |
| **Next.js** | Verified (`2026-12-20`) | Verified (`2026-12-20`, `--admin` w/ `local` auth) | Verified (`2026-12-20`, `local`/`supabase`/`clerk` + `--admin`) | Verified (`2026-12-20`, 4/4 Docker/Local + Redis + `--admin` pass) | Not live-run yet | `--admin` supports `authTarget: "local"` only. Next.js `supabase`/`clerk` pages only ping `/api/health` on load. Redis client generated in `lib/redis.ts` without route wiring. |
| **React + Vite (SPA)** | Verified (`2026-12-20`) | Verified (`2026-12-20`, AdminPanel + Clerk/Supabase/Local) | Verified (`2026-12-20`, `local`/`supabase`/`clerk` + `--admin`) | Fullstack API backends verified (`24/24` React monorepo APIs w/ `--admin`) | Verified (`2026-12-20`, Playwright E2E w/ Clerk & Supabase Auth + AdminPanel CRUD) | Password sign-in on fresh Chromium w/ Clerk Client Trust requires new-device email OTP (Playwright used Clerk `sign_in_tokens` ticket). |
| **Vue + Vite (SPA)** | Verified (`2026-12-20`) | Verified (`2026-12-20`, AdminPanel + Clerk/Supabase/Local) | Verified (`2026-12-20`, `local`/`supabase`/`clerk` + `--admin`) | Fullstack API backends verified (`24/24` Vue monorepo APIs w/ `--admin`) | Verified (`2026-12-20`, Playwright E2E w/ Clerk & Supabase Auth + AdminPanel CRUD) | Password sign-in on fresh Chromium w/ Clerk Client Trust requires new-device email OTP (Playwright used Clerk `sign_in_tokens` ticket). |
| **FastAPI (Python)** | Verified (`2026-12-20`) | Verified (`2026-12-20`, incl. `--admin` + `--ci`) | Covered in L3 venv/pip smoke (`2026-12-20`) | Verified (`2026-12-20`, 4 backend + 8 fullstack = 12/12 pass w/ `--admin`) | Not supported (`authTarget` local only) | `app/core/redis.py` is client-only (routes do not read/write Redis). |
| **Fiber (Go)** | Verified (`2026-12-20`) | Verified (`2026-12-20`, incl. `--admin` + `--ci`) | Covered in L3 `go mod tidy`/`go run` (`2026-12-20`) | Verified (`2026-12-20`, 4 backend + 8 fullstack = 12/12 pass w/ `--admin`) | Not supported (`authTarget` local only) | `internal/cache/redis.go` is client-only (routes do not read/write Redis). |
| **Axum (Rust)** | Verified (`2026-12-20`) | Verified (`2026-12-20`, incl. `--admin` + `--ci`) | Covered in L3 `cargo build`/`sqlx` (`2026-12-20`) | Verified (`2026-12-20`, 4 backend + 8 fullstack = 12/12 pass w/ `--admin`) | Not supported (`authTarget` local only) | No known L3 gaps for `local` auth + Docker/Local DB + Redis + `--admin`. |
| **Laravel (PHP)** | Verified (`2026-12-20`) | Verified (`2026-12-20`, `70/70` full-matrix incl. `QWYKZ_RUN_EXTERNAL_BOOTSTRAPS=1` Laravel) | Covered in L3 Composer/Artisan (`2026-12-20`) | Verified (`2026-12-20`, 4 backend + 8 fullstack = 12/12 pass w/ `--admin`) | Not supported (`authTarget` local only) | Redis configures `predis` + `.env` only; starter routes do not cache. |

## Feature Verification & Remaining Gaps

| Feature Area | Verified Level | Notes & Known Gaps |
| --- | --- | --- |
| **Full Matrix Scaffold + Build + Runtime (`local` auth + `--admin` + Docker/Local DB + Redis)** | `L3` (`2026-12-20`) | **70/70** full-matrix scaffold tests (incl. Laravel external), **19/19** standard builds + **7/7** `--admin` builds (`tests/generated-build.test.ts`), and **88/88** L3 HTTP/Docker/Local/Redis/`--admin` runtime tests (`tests/runtime-smoke.test.ts` with `QWYKZ_SMOKE_ADMIN=1`) passed across all 10 stacks. |
| **Supabase / Clerk `.env` Credential Onboarding & Secret Isolation** | `L4` (`2026-12-20`) | Tested interactively (mocked Clack), via flags, `--dry-run` redaction, `.qwykz-manifest.json` isolation, and live `~/.local/bin/qwykz` monorepo scaffolds (`2026-12-20`). **Neon** & **Upstash Redis** still use placeholders with manual `.env` edits (no interactive prompts/flags yet). |
| **Supabase Session Pooler IPv4 Handling** | `L4` (`2026-12-20`) | Verified on an IPv4-only Linux host: Session Pooler (`:5432`) auto-reused for `DIRECT_URL`; `bun run db:push` succeeded against live Supabase (`P1001` IPv6 trap on `db.<ref>.supabase.co` documented and surfaced in `formatCommandFailure`). |
| **Initial Admin Provisioning (`local` / `supabase` / `clerk`)** | `L1`–`L4` (`2026-12-20`) | `local` verified at `L1`/`L2`/`L3` across all 8 backends; `clerk` verified live end-to-end (`create` + idempotent `PATCH /metadata` + Prisma upsert); `supabase` verified live for initial `signUp` + Prisma `ADMIN` upsert + idempotent DB-row re-run (`admin:enroll` + `admin:provision`). |
| **DB-Backed `requireRole` Middleware (Express / Hono / Elysia)** | `L1`–`L4` (`2026-12-20`) | `local` verified at `L3`; live `supabase` & `clerk` bearer JWT HTTP RBAC (`401`/`403`/`200`/`403` on demotion) verified across Express, Hono, and Elysia (`L4`). |

## Verification Run Logs

* [`2026-12-20` — Live L4 Browser E2E & Cloud Bearer-JWT HTTP RBAC](runs/2026-12-20-live-l4-browser-and-rbac.md)
* [`2026-12-20` — Full Matrix L1/L2/L3 Verification Run (70 Full-Matrix + 26 Builds + 88 Runtime Admin Cases)](runs/2026-12-20-full-matrix.md)
* [`2026-12-20` — Managed Auth Credentials, Provisioning & DB-Backed RBAC](runs/2026-12-20-managed-auth-and-rbac.md)
* [`2026-07-15` — Baseline Runtime Smoke Report](../docs/runtime-smoke-report-2026-07-15.md)
