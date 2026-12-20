# Verification Run — 2026-12-20 Managed Provider and Runtime Gap Closure

**Implementation**: `8d068299f7134b754ff97b27c4c5afd2a8799507` on `fix/docker-password-provisioning` (PR #28). Bun 1.3.14, Linux x64, local PostgreSQL and Podman/Docker Compose. Provider credentials were supplied through the ignored local environment file and omitted from this record.

## L0 and L1

| Command | Result |
| --- | --- |
| `bunx tsc --noEmit` | Passed, 0 errors |
| `bun run validate:templates` | 5 checks passed, 0 failed (175 non-framework templates) |
| `QWYKZ_RUN_EXTERNAL_BOOTSTRAPS=1 bun run test` | 181 core, 29 CLI, 10 E2E, 70 full-matrix passed; 0 failed, 0 skipped |
| `bun run build:bin` | Passed, embedded 202 template files; compiled CLI generated a Next.js managed-auth admin and cache scaffold with dummy credentials |
| `graphify update .` | Completed (SQL parser dependency unavailable for one `.sql` file) |
| `bun run sync:web` then `bun run lint && bun run build` in `qwykz-web` | Passed |

An initial concurrent matrix run used a shared project-name directory and collided with the core full-matrix suite. The full-matrix harness was isolated in a unique temporary directory, and the full external-inclusive triad above passed afterward.

## L2 generated applications

All commands used a disk-backed `TMPDIR` to avoid the `/tmp` quota on this host.

| Command | Pass | Skip | Fail |
| --- | ---: | ---: | ---: |
| `QWYKZ_RUN_GENERATED_BUILDS=1 bun test --timeout 600000 tests/generated-build.test.ts` | 19 | 0 | 0 |
| `QWYKZ_RUN_GENERATED_BUILDS=1 QWYKZ_BUILD_ADMIN=1 bun test --timeout 600000 tests/generated-build.test.ts` | 7 | 0 | 0 |
| `QWYKZ_RUN_GENERATED_BUILDS=1 QWYKZ_BUILD_ADMIN=1 QWYKZ_BUILD_ADMIN_AUTH=supabase QWYKZ_BUILD_FILTER=nextjs bun test --timeout 600000 tests/generated-build.test.ts` | 1 | 5 | 0 |
| `QWYKZ_RUN_GENERATED_BUILDS=1 QWYKZ_BUILD_ADMIN=1 QWYKZ_BUILD_ADMIN_AUTH=clerk QWYKZ_BUILD_FILTER=nextjs bun test --timeout 600000 tests/generated-build.test.ts` | 1 | 5 | 0 |

Both Next.js managed variants also exercise the generated `/api/me` and `requireAdmin` logic with mocked provider SDK/database reads: missing/invalid token 401, verified subject with absent/USER role 403, persisted ADMIN 200, demotion 403. These are SDK-mocked checks at L2, with live provider account testing still pending.

## L4 live cloud providers

Command: `QWYKZ_RUN_MANAGED_CREDENTIAL_SMOKE=1 bun test --timeout 240000 tests/managed-credentials.test.ts`.

**6 passed, 2 skipped, 0 failed.** Includes three credential-safety tests and three live tests:

- Generated Express + Neon Prisma `db:push` into a unique, disposable schema, checked for the generated User table via pooled and direct connections, and dropped only that test schema in cleanup.
- Generated Next.js + Upstash `/api/cache` handler successfully wrote, read, and deleted an isolated short-lived key using the live REST SDK.
- Direct Upstash REST SET/GET/DEL on a unique smoke key passed.

The Supabase Auth settings and Clerk users API tests were skipped because test provider keys were unavailable in the local environment. Next.js provider-auth browser login/admin checks, standalone React/Vue managed sign-in browser flows, and managed-auth browser flows using Hono/Elysia are still unverified at L4. Laravel requires a separate Upstash TLS Redis URL; that live transport is unverified. Other native Neon driver runtime combinations have not been tested live.

## L3 runtime and browser matrix

The re-run uses `QWYKZ_RUN_RUNTIME_SMOKE=1 QWYKZ_SMOKE_ADMIN=1 QWYKZ_SMOKE_INCLUDE_EXTERNAL=1` with `bun test --timeout 900000 tests/runtime-smoke.test.ts`, divided by disjoint case filters to limit host resource use. The browser subset additionally sets `QWYKZ_SMOKE_BROWSER=1` and executes `tests/scripts/browser-smoke.py` with real Chromium against the generated Vite SPA and HTTP API.

Shared command prefix (the temporary directory and Cargo target were outside the repository):

```bash
export TMPDIR="$HOME/.cache/qwykz-verification-20261220/tmp"
export CARGO_TARGET_DIR="$HOME/.cache/qwykz-verification-20261220/cargo-target"
export QWYKZ_RUN_RUNTIME_SMOKE=1 QWYKZ_SMOKE_ADMIN=1 QWYKZ_SMOKE_INCLUDE_EXTERNAL=1
```

- Browser: `QWYKZ_SMOKE_FILTER=fullstack-react-express-local-no-redis,fullstack-vue-express-local-no-redis,fullstack-react-hono-local-no-redis,fullstack-vue-hono-local-no-redis,fullstack-react-elysia-local-no-redis,fullstack-vue-elysia-local-no-redis,fullstack-react-python-local-no-redis,fullstack-vue-python-local-no-redis,fullstack-react-go-local-no-redis,fullstack-vue-go-local-no-redis,fullstack-react-laravel-local-no-redis,fullstack-vue-laravel-local-no-redis,fullstack-react-rust-local-no-redis,fullstack-vue-rust-local-no-redis QWYKZ_SMOKE_BROWSER=1 bun test --timeout 900000 tests/runtime-smoke.test.ts`
- Node HTTP: `QWYKZ_SMOKE_FILTER=api-express-docker-redis,fullstack-react-express-docker-redis,fullstack-vue-express-docker-redis,api-express-docker-no-redis,fullstack-react-express-docker-no-redis,fullstack-vue-express-docker-no-redis,api-express-local-redis,fullstack-react-express-local-redis,fullstack-vue-express-local-redis,api-express-local-no-redis,api-hono-docker-redis,fullstack-react-hono-docker-redis,fullstack-vue-hono-docker-redis,api-hono-docker-no-redis,fullstack-react-hono-docker-no-redis,fullstack-vue-hono-docker-no-redis,api-hono-local-redis,fullstack-react-hono-local-redis,fullstack-vue-hono-local-redis,api-hono-local-no-redis,api-elysia-docker-redis,fullstack-react-elysia-docker-redis,fullstack-vue-elysia-docker-redis,api-elysia-docker-no-redis,fullstack-react-elysia-docker-no-redis,fullstack-vue-elysia-docker-no-redis,api-elysia-local-redis,fullstack-react-elysia-local-redis,fullstack-vue-elysia-local-redis,api-elysia-local-no-redis bun test --timeout 900000 tests/runtime-smoke.test.ts`
- Native HTTP: `QWYKZ_SMOKE_FILTER=api-python-docker-redis,fullstack-react-python-docker-redis,fullstack-vue-python-docker-redis,api-python-docker-no-redis,fullstack-react-python-docker-no-redis,fullstack-vue-python-docker-no-redis,api-python-local-redis,fullstack-react-python-local-redis,fullstack-vue-python-local-redis,api-python-local-no-redis,api-go-docker-redis,fullstack-react-go-docker-redis,fullstack-vue-go-docker-redis,api-go-docker-no-redis,fullstack-react-go-docker-no-redis,fullstack-vue-go-docker-no-redis,api-go-local-redis,fullstack-react-go-local-redis,fullstack-vue-go-local-redis,api-go-local-no-redis,api-laravel-docker-redis,fullstack-react-laravel-docker-redis,fullstack-vue-laravel-docker-redis,api-laravel-docker-no-redis,fullstack-react-laravel-docker-no-redis,fullstack-vue-laravel-docker-no-redis,api-laravel-local-redis,fullstack-react-laravel-local-redis,fullstack-vue-laravel-local-redis,api-laravel-local-no-redis bun test --timeout 900000 tests/runtime-smoke.test.ts`
- Rust HTTP: `QWYKZ_SMOKE_FILTER=api-rust-docker-redis,fullstack-react-rust-docker-redis,fullstack-vue-rust-docker-redis,api-rust-docker-no-redis,fullstack-react-rust-docker-no-redis,fullstack-vue-rust-docker-no-redis,api-rust-local-redis,fullstack-react-rust-local-redis,fullstack-vue-rust-local-redis,api-rust-local-no-redis bun test --timeout 900000 tests/runtime-smoke.test.ts`
- Next.js HTTP: `QWYKZ_SMOKE_FILTER=nextjs bun test --timeout 900000 tests/runtime-smoke.test.ts`
- Next.js retry: `QWYKZ_SMOKE_FILTER=nextjs-nextjs-local-redis bun test --timeout 900000 tests/runtime-smoke.test.ts`
- Rust retry: `QWYKZ_SMOKE_COMMAND_TIMEOUT_SECONDS=600 QWYKZ_SMOKE_FILTER=api-rust-docker-no-redis bun test --timeout 900000 tests/runtime-smoke.test.ts`
- Go retry: `QWYKZ_SMOKE_FILTER=fullstack-react-go-docker-redis bun test --timeout 900000 tests/runtime-smoke.test.ts`

The browser subset passed all 14 local-auth React/Vue × seven backend cases (including login, authenticated Users API, admin creation, promotion, demotion, deletion and sign-out). The full post-edit runtime matrix completed with **88/88 unique cases passing** (no unresolved failures). The Docker Redis probe is asserted for FastAPI, Fiber, Laravel and Next.js. An initial attempt on `/tmp` encountered filesystem quota errors and was restarted using disk-backed temporary storage. The Next.js local DB + Docker Redis test hit a port collision and passed on retry. Rust's initial cold build exceeded the command timeout; the same Docker DB case passed on retry with a warmed shared Cargo target and a 600-second command timeout. The React/Fiber Docker DB + Redis test reported an unhealthy PostgreSQL container and passed on retry. These infrastructure attempts are not counted as successful runtime cases.

| Runtime batch | Unique cases passed on initial disk-backed run | Skipped by filter | Failed on initial run | Passed on retry |
| --- | ---: | ---: | ---: | ---: |
| Local browser (all React/Vue backend pairings) | 14 | 74 | 0 | 0 |
| Express, Hono, Elysia remaining HTTP cases | 30 | 58 | 0 | 0 |
| FastAPI, Fiber, Laravel remaining HTTP cases | 29 | 58 | 1 | 1 |
| Axum remaining HTTP cases | 9 | 78 | 1 | 1 |
| Next.js HTTP cases | 3 | 84 | 1 | 1 |
| **Unique total** | **85** | — | **3** | **3** |

The separate matrix-definition assertion passed in each invocation; it is excluded from case counts. Retry invocations each selected one case (one runtime pass, one matrix-definition pass, 87 filtered skips, zero failures). All test containers were removed after the runs.

## GitHub verification

The named GitHub Actions and GitGuardian checks on PR #28 passed for implementation commit `8d06829`, including all seven generated-framework build checks, validate, Build & Test, DiffGuard and GitGuardian Security Checks.
