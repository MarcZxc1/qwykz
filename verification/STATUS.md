# Verification Status Ledger

Canonical status of what has actually been verified on `qwykz`, at which level (`L0`–`L4` defined in [`README.md`](README.md)), and what remains partial or unverified.

> Baseline generated-app L3 HTTP smoke across all 88 non-admin stacks was recorded on `2026-07-15` in [`docs/runtime-smoke-report-2026-07-15.md`](../docs/runtime-smoke-report-2026-07-15.md). It has not been re-run after PR #25–#28 changes (`--ci`, `--admin`, managed credentials, DB-backed `requireRole`).

## Built-In Framework & Stack Verification

| Stack | L0 (Types & Templates) | L1 (Scaffold, Unit & Matrix) | L2 (Install, Typecheck & Build) | L3 (Local DB / Docker HTTP Smoke) | L4 (Live Cloud Providers) | Known Gaps / Honest Boundaries |
| --- | --- | --- | --- | --- | --- | --- |
| **Express** | Verified (`2026-12-20`) | Verified (`2026-12-20`, incl. DB `requireRole` + `--admin`) | Verified (`2026-12-20`, `local`/`supabase`/`clerk` + `--admin`) | Historical baseline (`2026-07-15`, non-admin) | Verified (`2026-12-20`, React+Express monorepo w/ Supabase DB + Clerk & Supabase Auth) | `POST /api/auth/login` intentionally returns `400` under Clerk (frontend SDK owns sign-in). Express `--admin` RBAC + DB `requireRole` after today's edit only verified via mocked Prisma HTTP/middleware tests (`L1`/`L2`), not re-run live in Docker (`L3`). |
| **Hono** | Verified (`2026-12-20`) | Verified (`2026-12-20`, incl. DB `requireRole` + `--admin`) | Verified (`2026-12-20`, `local`/`supabase`/`clerk` + `--admin`) | Historical baseline (`2026-07-15`, non-admin) | Not live-run yet | Same as Express: runtime RBAC verified with mocked Prisma in `L1`/`L2`; live cloud Supabase/Clerk HTTP requests not yet executed. |
| **Elysia** | Verified (`2026-12-20`) | Verified (`2026-12-20`, incl. DB `requireRole` + `--admin`) | Verified (`2026-12-20`, `local`/`supabase`/`clerk` + `--admin`) | Historical baseline (`2026-07-15`, non-admin) | Not live-run yet | Same as Hono: runtime RBAC verified with mocked Prisma in `L1`/`L2`; live cloud Supabase/Clerk HTTP requests not yet executed. |
| **Next.js** | Verified (`2026-12-20`) | Verified (`2026-12-20`, `--admin` w/ `local` auth) | Verified in PR #28 CI (`CI/Generated nextjs`, non-admin) | Historical baseline (`2026-07-15`, non-admin) | Not live-run yet | `--admin` supports `authTarget: "local"` only. Next.js `supabase`/`clerk` pages only ping `/api/health` on load. Redis client generated in `lib/redis.ts` without route wiring. |
| **React + Vite (SPA)** | Verified (`2026-12-20`) | Verified (`2026-12-20`, AdminPanel + Clerk/Supabase/Local) | Verified in PR #28 CI (`CI/Generated react`) + live Vite build (`2026-12-20`) | N/A (frontend SPA) | Client keys + `VITE_*` `.env` injection verified (`2026-12-20`) | Browser E2E click-through of interactive Clerk/Supabase sign-in + AdminPanel has not been executed yet. |
| **Vue + Vite (SPA)** | Verified (`2026-12-20`) | Verified (`2026-12-20`, AdminPanel + Clerk/Supabase/Local) | Verified in PR #28 CI (`CI/Generated vue`) | N/A (frontend SPA) | Not live-run yet | Same as React: browser E2E click-through of interactive Clerk/Supabase sign-in + AdminPanel has not been executed yet. |
| **FastAPI (Python)** | Verified (`2026-12-20`) | Verified (`2026-12-20`, incl. `--admin` + `--ci`) | Not run on this branch | Historical baseline (`2026-07-15`, non-admin) | Not supported (`authTarget` local only) | `app/core/redis.py` is client-only (routes do not read/write Redis). `--admin` endpoints/CLI not yet `L3` runtime-tested in Docker. |
| **Fiber (Go)** | Verified (`2026-12-20`) | Verified (`2026-12-20`, incl. `--admin` + `--ci`) | Not run on this branch | Historical baseline (`2026-07-15`, non-admin) | Not supported (`authTarget` local only) | `internal/cache/redis.go` is client-only (routes do not read/write Redis). `--admin` endpoints/CLI not yet `L3` runtime-tested in Docker. |
| **Axum (Rust)** | Verified (`2026-12-20`) | Verified (`2026-12-20`, incl. `--admin` + `--ci`) | Not run on this branch | Historical baseline (`2026-07-15`, non-admin; `docker` postgres fixed in PR #28) | Not supported (`authTarget` local only) | `cargo build` / `cargo sqlx` with `--admin` has not been re-run in Docker (`L3`) on this branch. |
| **Laravel (PHP)** | Verified (`2026-12-20`) | Partial (`applyAdminModule` unit test passed; E2E & Full-Matrix skipped — external Composer/PHP) | Not run on this branch | Historical baseline (`2026-07-15`, `test:runtime:laravel` non-admin) | Not supported (`authTarget` local only) | Redis configures `predis` + `.env` only; starter routes do not cache. `--admin` routes/migrations verified by file-generation test only (`L1`). |

## Feature Verification & Remaining Gaps

| Feature Area | Verified Level | Notes & Known Gaps |
| --- | --- | --- |
| **Supabase / Clerk `.env` Credential Onboarding & Secret Isolation** | `L4` (`2026-12-20`) | Tested interactively (mocked Clack), via flags, `--dry-run` redaction, `.qwykz-manifest.json` isolation, and live `~/.local/bin/qwykz` monorepo scaffolds (`2026-12-20`). **Neon** & **Upstash Redis** still use placeholders with manual `.env` edits (no interactive prompts/flags yet). |
| **Supabase Session Pooler IPv4 Handling** | `L4` (`2026-12-20`) | Verified on an IPv4-only Linux host: Session Pooler (`:5432`) auto-reused for `DIRECT_URL`; `bun run db:push` succeeded against live Supabase (`P1001` IPv6 trap on `db.<ref>.supabase.co` documented and surfaced in `formatCommandFailure`). |
| **Initial Admin Provisioning (`local` / `supabase` / `clerk`)** | `L1`–`L4` (`2026-12-20`) | `local` verified at `L1`/`L2`; `clerk` verified live end-to-end (`create` + idempotent `PATCH /metadata` + Prisma upsert); `supabase` verified live for initial `signUp` + Prisma `ADMIN` upsert + idempotent DB-row re-run (`admin:enroll` + `admin:provision`). When Supabase Free Tier hits project-wide 2/hr email rate limit on brand-new unconfirmed signups, script fails cleanly with `admin:enroll` + `admin:promote` instructions. |
| **DB-Backed `requireRole` Middleware (Express / Hono / Elysia)** | `L1`–`L2` (`2026-12-20`) | Verified across `local`, `supabase`, and `clerk` with mocked Prisma/SDKs (`tests/admin.test.ts` + `tests/generated-build.test.ts`). Not yet exercised end-to-end with a real live cloud bearer token against a running HTTP server (`L4`). |

## Verification Run Logs

* [`2026-12-20` — Managed Auth Credentials, Provisioning & DB-Backed RBAC](runs/2026-12-20-managed-auth-and-rbac.md)
* [`2026-07-15` — Full 88-Case Baseline Runtime Smoke Report](../docs/runtime-smoke-report-2026-07-15.md)
