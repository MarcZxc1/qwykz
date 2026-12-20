# Verification Run: 2026-12-20 — Managed Auth Credentials, Provisioning & DB-Backed RBAC

* **Branch**: `fix/docker-password-provisioning` (PR #28)
* **Verification Scope**: L0, L1, L2 (Express/Hono/Elysia + Admin), and L4 (live Supabase DB/Auth & Clerk Auth checks)

## 1. L0 & L1 Checks (Post DB-Backed `requireRole` Edit)

Run in `/home/marc/projects/qwykz` on top of commit `3523d0e`:

* `bunx tsc --noEmit` → **Passed** (`0` errors)
* `bun run validate:templates` → **Passed** (`5` checks passed, `0` failed, `166` non-framework files checked)
* `bun run test`:
  * Core unit & contract suites (13 files, incl. `tests/admin.test.ts` with 46 tests covering DB-backed `requireRole`, privacy notice, masked URLs, Supabase/Clerk provisioning runtime): **164 pass, 0 fail**
  * `tests/cli.test.ts`: **29 pass, 0 fail**
  * `tests/e2e.test.ts`: **9 pass, 1 skip (`Laravel`), 0 fail**
  * `tests/full-matrix.test.ts`: **67 pass, 3 skip (`Laravel`), 0 fail**

## 2. L2 Checks — Real Generated App Installs, Typechecks & Builds

Executed after final template/middleware edits (`QWYKZ_RUN_GENERATED_BUILDS=1 QWYKZ_BUILD_ADMIN=1`):

* `express` (`local`, `supabase`, `clerk`): **3/3 pass** (`bun install`, `bun audit`, `--frozen-lockfile`, `typecheck`, `build`, plus mocked HTTP `/api/admin/*` + `createAdminUser` verification for `local`)
* `hono` (`local`, `supabase`, `clerk`): **3/3 pass** (`bun install`, `bun audit`, `--frozen-lockfile`, `typecheck`, `build`, plus mocked Clerk/DB RBAC on `/api/users` and mocked HTTP `/api/admin/*` for `local`)
* `elysia` (`local`, `supabase`, `clerk`): **3/3 pass** (`bun install`, `bun audit`, `--frozen-lockfile`, `typecheck`, `build`, plus mocked DB RBAC on `/api/users` and mocked HTTP `/api/admin/*` for `local`)

Note: Auth SDKs and Prisma were mocked inside `tests/generated-build.test.ts` and `tests/admin.test.ts` (`L1`/`L2`).

## 3. L4 Checks — Live Cloud Provider Verification (On `cb0c2f2` / `3523d0e`, Pre-`requireRole` Edit)

Executed in isolated `/tmp` directories using compiled `~/.local/bin/qwykz` with zero credentials persisted in repo files:

* `bun run test:managed` (`QWYKZ_RUN_MANAGED_CREDENTIAL_SMOKE=1`):
  * **5 pass, 1 skip (`Upstash Redis` — no env provided), 0 fail**
  * Verified live Supabase Auth settings reachability and live Clerk `/v1/users` authorization.
* **Clerk Auth + Supabase DB (Session Pooler `:5432`) React + Express Monorepo (`--admin`)**:
  * Verified `backend/.env` & `frontend/.env` injection and secret-free `.qwykz-manifest.json`.
  * `bun run db:generate` & `bun run db:push` against live Supabase Session Pooler: **Passed**.
  * `bun run admin:provision` (first create + immediate second idempotent metadata reuse): **Passed** (verified PostgreSQL `User` row `role: ADMIN`, `password: null`; cleaned up temporary Clerk user via `DELETE` API + deleted Prisma row).
  * Backend `typecheck`, `build`, `bun test`, and React `vite build`: **Passed**.
* **Supabase Auth + Supabase DB (Session Pooler `:5432`) Monorepo / Express (`--admin`)**:
  * Verified `db:generate`, `db:push`, and initial `admin:provision` creating Supabase Auth user + PostgreSQL `ADMIN` row (`Passed`).
  * Observed Supabase Free Tier built-in SMTP 2/hr project email quota (`email rate limit exceeded`) when creating additional brand-new unconfirmed Auth users within the same hour; added actionable `admin:enroll` + `admin:promote` guidance to the error message.
  * On commit `3523d0e`, enrolled existing Supabase user via `bun run admin:enroll` and ran `bun run admin:provision` twice back-to-back against live PostgreSQL: promoted to `ADMIN` on first run and returned idempotently on second run without hitting Supabase `signUp` (**Passed**, Prisma test row deleted afterward).

## 4. Unverified / Remaining Items From This Session

* Live cloud HTTP request with a real Supabase/Clerk bearer token hitting `GET /api/users` and `GET /api/admin/users` on a running Express/Hono/Elysia process after the `requireRole` middleware update.
* Browser E2E click-through of React/Vue SPAs with Clerk/Supabase login and AdminPanel UI.
* Re-running `bun run test:runtime` and `bun run test:runtime:laravel` (`QWYKZ_SMOKE_ADMIN=1`) across Python, Go, Rust, Next.js, and Laravel on the latest branch commit.
