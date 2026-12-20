# Verification Run: 2026-12-20 — Full Matrix Verification (`L0`–`L3` Across All 10 Stacks)

* **Branch**: `fix/docker-password-provisioning` (PR #28, top of commit `03b89b2`)
* **Environment**: Linux x64, Bun `1.3.14`, Podman `6.2.1` + Docker Compose `5.8.1`, PostgreSQL `18.7`, Python `3.14.5`, Go `1.27.5`, Cargo `1.96.1` + `sqlx-cli 0.9.0`, PHP `8.5.13` + Composer `2.11.4`

## 1. L1 Full Matrix (Including External Laravel Bootstraps)

```bash
QWYKZ_RUN_EXTERNAL_BOOTSTRAPS=1 bun test --timeout 300000 tests/full-matrix.test.ts
```

* **Result**: **70 passed, 0 failed** (`1,034` expect calls, `34.93s`)
* Covers Express, Hono, Elysia, Laravel (`local`, `docker`, `supabase`), Next.js, React, Vue, Python, Go, Rust, fullstack React/Vue monorepos, and combined `--admin` + `--ci github` across all 21 stack configurations.

## 2. L2 Real Generated Builds (Standard & `--admin`)

```bash
QWYKZ_RUN_GENERATED_BUILDS=1 bun test --timeout 600000 tests/generated-build.test.ts
QWYKZ_RUN_GENERATED_BUILDS=1 QWYKZ_BUILD_ADMIN=1 bun test --timeout 600000 tests/generated-build.test.ts
```

* **Standard Matrix**: **19 passed, 0 failed** (`146.44s`) — `express`, `hono`, `elysia`, `react`, `vue`, `nextjs` across `local`, `supabase`, `clerk`, plus `monorepo` (`local`).
* **Admin Matrix**: **7 passed, 0 failed** (`49.55s`) — `express`, `hono`, `elysia`, `react`, `vue`, `nextjs`, `monorepo`.
* Also ran `QWYKZ_BUILD_ADMIN=1 QWYKZ_BUILD_ADMIN_AUTH={local,supabase,clerk}` on `express`, `hono`, and `elysia` (`9/9` passed).

## 3. L3 Full Runtime HTTP + Docker/Local DB + Redis + `--admin` Smoke Matrix (88 / 88 Cases)

All `tests/runtime-smoke.test.ts` cases ran with `QWYKZ_RUN_RUNTIME_SMOKE=1` and `QWYKZ_SMOKE_ADMIN=1` (scaffolding with `--admin`, bringing up Docker Compose PostgreSQL/Redis or local PostgreSQL, running ORM migrations, executing stack-native `admin:provision`, starting the server, hitting `/api/health`, `/api/auth/register`, `/api/auth/login`, verifying `403` for a regular user on `/api/admin/stats`, logging in as provisioned admin, and verifying `200` on `/api/admin/stats`):

| Batch | Command | Passed | Failed | Time |
| --- | --- | ---: | ---: | ---: |
| Express, Hono, Elysia, Go, Rust Backends + Next.js | `QWYKZ_RUN_RUNTIME_SMOKE=1 QWYKZ_SMOKE_ADMIN=1 QWYKZ_SMOKE_FILTER=backend,nextjs bun test --timeout 900000 tests/runtime-smoke.test.ts` | 24 runtime (`+1` matrix def) | 4 Python (initial helper bug fixed below) | `780.65s` |
| FastAPI (Python) Backends (post token-helper fix in `tests/runtime-smoke.test.ts`) | `QWYKZ_RUN_RUNTIME_SMOKE=1 QWYKZ_SMOKE_ADMIN=1 QWYKZ_SMOKE_FILTER=python bun test --timeout 900000 tests/runtime-smoke.test.ts -t "backend:"` | 4 | 0 | `64.94s` |
| Laravel External (4 Backend + 4 React Fullstack + 4 Vue Fullstack) | `QWYKZ_RUN_RUNTIME_SMOKE=1 QWYKZ_SMOKE_ADMIN=1 QWYKZ_SMOKE_INCLUDE_EXTERNAL=1 QWYKZ_SMOKE_FILTER=laravel bun test --timeout 900000 tests/runtime-smoke.test.ts` | 12 runtime (`+1` matrix def) | 0 | `269.71s` |
| Fullstack React & Vue (`Express`, `Hono`, `Elysia`, `FastAPI`, `Go`) | `QWYKZ_RUN_RUNTIME_SMOKE=1 QWYKZ_SMOKE_ADMIN=1 QWYKZ_SMOKE_FILTER=fullstack bun test --timeout 900000 tests/runtime-smoke.test.ts -t "fullstack-(react\|vue)-(express\|hono\|elysia\|python\|go)-"` | 40 | 0 | `765.53s` |
| Fullstack React & Vue (`Rust Axum`) | `QWYKZ_RUN_RUNTIME_SMOKE=1 QWYKZ_SMOKE_ADMIN=1 QWYKZ_SMOKE_FILTER=fullstack bun test --timeout 900000 tests/runtime-smoke.test.ts -t "fullstack-(react\|vue)-rust-"` | 8 | 0 | `617.79s` |

* **Combined Runtime Total**: **88 / 88** unique L3 runtime cases (`28` Backend API + `56` Fullstack Monorepo + `4` Next.js) passed with `0` failures.
* **Fix made during run**: Updated `assertAuthFlow` in `tests/runtime-smoke.test.ts` to read nested `body.token.access_token` returned by FastAPI alongside top-level `body.token` / `body.access_token`.

## 4. Remaining Unverified Boundaries

* Interactive browser click-through (Playwright/manual) of React/Vue SPAs with Clerk/Supabase sign-in and Admin UI.
* Live `L4` cloud bearer-token HTTP request hitting `GET /api/users` and `GET /api/admin/users` on a running Express/Hono/Elysia process after the DB-backed `requireRole` change (currently verified via mocked Prisma/SDKs at `L1`/`L2`).
* Interactive credential prompts and automatic `db:push` setup for **Neon** and **Upstash Redis** (not yet implemented).
