# Verification Run: 2026-12-20 — Live L4 Browser E2E (React & Vue × Supabase & Clerk) + Cloud JWT HTTP RBAC (Express, Hono, Elysia)

* **Branch**: `fix/docker-password-provisioning` (PR #28)
* **Verification Scope**: L0, L1, L4 Live Playwright Chromium Browser E2E, and L4 Live Cloud Bearer-JWT HTTP RBAC

## 1. Bugs Found & Fixed During Live L4 Verification (SDD + TDD)

Running real Playwright browser click-through and live cloud HTTP verification surfaced four real integration defects that mocked unit checks did not catch:

1. **Managed-auth `<AdminPanel>` user creation UI**: `src/generator/admin-module.ts` did not pass `managedAuth` to `<AdminPanel>`, causing Clerk/Supabase monorepo Admin panels to show a password field instead of `Provider user ID`. Fixed in `src/generator/admin-module.ts`, `templates/react/AdminPanel.tsx.stub`, and `templates/vue/AdminPanel.vue.stub` (`docs/specs/admin-user-creation.md` updated).
2. **Vue SPA blank mount root**: `writeViteIndexHtml` in `src/generator/shared/frontend.ts` emitted `<div id="root"></div>` for both React and Vue, while Vue's `main.ts` mounts `#app`. Updated `writeViteIndexHtml` to emit `<div id="app"></div>` for Vue and `<div id="root"></div>` for React.
3. **Vue post-login backend status refresh**: Added `watch(session, ...)` (`templates/vue/App.vue.stub`) and `watch(isSignedIn, ...)` (`templates/vue/App.clerk.vue.stub`) so signing in re-runs `/api/users` connectivity checks automatically.
4. **Express Clerk unauthenticated API `404` instead of `401`**: `@clerk/express`'s `requireAuth()` triggered a browser redirect to `/sign-in` (resolving to Express's `404` handler) for unauthenticated HTTP requests without Bearer auth or session cookies. Switched `templates/express/auth.middleware.clerk.ts` to non-redirecting `clerkMiddleware()` + `getAuth(req)` (`docs/specs/db-backed-role-middleware.md` updated) so unauthenticated requests fail closed with `401`.

## 2. L4 Checks — Live Playwright Browser E2E (`React` / `Vue` × `Supabase` / `Clerk`)

Executed headless Chromium click-throughs (`http://localhost:5173` frontend + `http://localhost:3000` Express + live Supabase Session Pooler `:5432` PostgreSQL + live Supabase Auth / Clerk Dev instances in ephemeral `/tmp` directories with `~/.local/bin/qwykz`, cleaning up temporary DB rows and Clerk users afterward):

| Stack Combination | Sign-In Flow Verified | Admin Panel & RBAC Flow Verified | Clean Errors | Result |
| --- | --- | --- | --- | --- |
| **React + Express + Supabase** | AuthForm (`Sign In` w/ email & password) -> `Welcome back!` -> `Connected! (Users API authenticated)` | `Admin` -> `Admin dashboard` -> `Create user` (`Provider user ID`) -> `Promote` -> `Demote` -> `Delete` -> `Back` -> `Sign Out` -> AuthForm | `0` page errors, `0` console errors | **Passed** |
| **Vue + Express + Supabase** | AuthForm (`Sign in to your account` -> `Sign In`) -> `Connected! (Users API authenticated)` | `Admin` -> `Admin dashboard` -> `Create user` (`Provider user ID`) -> `Promote` -> `Demote` -> `Delete` -> `Back` -> `Sign Out` -> AuthForm | `0` page errors, `0` console errors | **Passed** |
| **React + Express + Clerk** | `admin:provision` -> `?__clerk_ticket` modal sign-in -> `You are securely authenticated with Clerk.` -> `Connected! (Users API authenticated)` | `Admin` -> `Admin dashboard` -> `Create user` (`Provider user ID`) -> `Promote` -> `Demote` -> `Delete` -> `Back` -> Clerk `<UserButton />` `Sign out` | `0` page errors, `0` console errors | **Passed** |
| **Vue + Express + Clerk** | `admin:provision` -> `?__clerk_ticket` `<SignIn />` -> `You are securely authenticated with Clerk.` -> `Connected! (Users API authenticated)` | `Admin` -> `Admin dashboard` -> `Create user` (`Provider user ID`) -> `Promote` -> `Demote` -> `Delete` -> `Back` -> Clerk `<UserButton />` `Sign out` | `0` page errors, `0` console errors | **Passed** |

Note: Under Clerk password login in a fresh headless Chromium context, Clerk's Client Trust security gate prompts for a new-device verification code; Clerk browser E2E therefore exercised single-use Backend API `sign_in_tokens` (`?__clerk_ticket=`) to complete the browser Clerk SDK session handshake.

## 3. L4 Checks — Live Cloud Bearer-JWT HTTP RBAC (`Express`, `Hono`, `Elysia`)

Verified live HTTP responses on `/api/users` (`requireRole(["ADMIN"])`) and `/api/admin/stats` (`requireAdmin`) backed by live Supabase PostgreSQL:

### Supabase Auth Live Bearer JWT
* **Express**: unauthenticated `/api/users` `401` | valid JWT w/ no DB row `403/403` | `USER` row `403/403` | `ADMIN` row `200/200` | immediate demotion to `USER` `403/403` — **Passed**
* **Hono**: unauthenticated `/api/users` `401` | valid JWT w/ no DB row `403/403` | `USER` row `403/403` | `ADMIN` row `200/200` | immediate demotion to `USER` `403/403` — **Passed**
* **Elysia**: unauthenticated `/api/users` `401` | valid JWT w/ no DB row `403/403` | `USER` row `403/403` | `ADMIN` row `200/200` | immediate demotion to `USER` `403/403` — **Passed**

### Clerk Auth Live Bearer JWT (`window.Clerk.session.getToken({ skipCache: true })`)
* **Express** (post-`clerkMiddleware` `401` fix): `unauth=401/401`, `noRow=403/403`, `user=403/403`, `admin=200/200`, `demoted=403/403` — **Passed**
* **Hono**: `unauth=401/401`, `noRow=403/403`, `user=403/403`, `admin=200/200`, `demoted=403/403` — **Passed**
* **Elysia**: `unauth=401/401`, `noRow=403/403`, `user=403/403`, `admin=200/200`, `demoted=403/403` — **Passed**

All temporary Clerk test users (`REMAINING CLERK TEST USERS: 0`) and temporary `public."User"` PostgreSQL rows were removed after verification.

## 4. Final Post-Edit L0 / L1 Verification Triad

* `bunx tsc --noEmit` -> **Passed** (`0` errors)
* `bun run validate:templates` -> **Passed** (`5` checks passed, `0` failed, `166` non-framework files checked)
* `bun run test`:
  * Core suites (13 files, incl. `tests/admin.test.ts` with `48 pass, 0 fail`): **166 pass, 0 fail** (`1218` assertions)
  * `tests/cli.test.ts`: **29 pass, 0 fail** (`175` assertions)
  * `tests/e2e.test.ts`: **9 pass, 1 skip (`Laravel` external disabled), 0 fail**
  * `tests/full-matrix.test.ts`: **67 pass, 3 skip (`Laravel` external disabled), 0 fail**
* `bun run build:bin` -> Compiled `~/.local/bin/qwykz` with all `191` embedded template files.
