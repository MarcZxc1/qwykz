# Opt-in Admin Module

Use `--admin` to generate role-protected user management for a backend, a React/Vue SPA, a Next.js app, or a supported React/Vue + backend monorepo. The interactive flow offers the module for compatible stacks. It is off by default and requires the standard scaffold.

```bash
bunx qwykz --preset api-express --admin
bunx qwykz --framework monorepo --admin
```

The backend exposes these endpoints:

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/admin/stats` | Total users and role counts |
| GET | `/api/admin/users` | User list without password fields |
| POST | `/api/admin/users` | Create a user (or enroll a provider profile on Clerk/Supabase) |
| PATCH | `/api/admin/users/:id/role` | Promote or demote a user |
| DELETE | `/api/admin/users/:id` | Delete a user |

Every endpoint requires authentication and the persisted `ADMIN` role. The API re-checks the database role for each request, rejects self-deletion, and checks for a remaining administrator within the same transaction as the role change or deletion. Registration creates a regular user.

### Initial Administrator Provisioning

In interactive mode, enabling the Admin module on a local-auth backend/fullstack stack — or on **Express, Hono, Elysia, or Next.js with Supabase Auth or Clerk Auth** — prompts for the initial administrator **email**, masked **password** (min 8 characters), and **password confirmation** before scaffolding. When you choose **Run the setup commands now? Yes**, `qwykz` runs the stack's provisioning script automatically after database migrations, passing credentials only via child-process environment variables (never written to `.qwykz-manifest.json`, `AGENTS.md`, or scaffolded files).

When selecting **Supabase** (database or auth), **Neon** (database), **Clerk** (auth), or **Upstash** (caching) in interactive mode, `qwykz` also prompts for your provider credentials (optional — press Enter to keep placeholders) and writes them directly into `.env` (keeping `.env.example` placeholder-only). Supplying a real Supabase or Neon `DATABASE_URL` enables the automatic setup prompt (`Run the setup commands now?`) so schema push and initial admin provisioning run in one flow.

You can also pass credentials non-interactively via CLI flags (or matching `QWYKZ_*` environment variables):
- `--admin-email <email>` / `--admin-password <password>` (`QWYKZ_ADMIN_EMAIL` / `QWYKZ_ADMIN_PASSWORD`)
- `--supabase-db-url <url>` / `--supabase-direct-url <url>` (`QWYKZ_SUPABASE_DB_URL` / `QWYKZ_SUPABASE_DIRECT_URL`)
- `--supabase-url <url>` / `--supabase-anon-key <key>` (`QWYKZ_SUPABASE_URL` / `QWYKZ_SUPABASE_ANON_KEY`)
- `--neon-db-url <url>` / `--neon-direct-url <url>` (`QWYKZ_NEON_DB_URL` / `QWYKZ_NEON_DIRECT_URL`)
- `--upstash-url <url>` / `--upstash-token <token>` (`QWYKZ_UPSTASH_URL` / `QWYKZ_UPSTASH_TOKEN`) or `--upstash-redis-url <url>` for Laravel (`QWYKZ_UPSTASH_REDIS_URL`)
- `--clerk-publishable-key <key>` / `--clerk-secret-key <key>` (`QWYKZ_CLERK_PUBLISHABLE_KEY` / `QWYKZ_CLERK_SECRET_KEY`)

Or provision/update an administrator later from a trusted terminal:

| Backend | Provision Command (`QWYKZ_ADMIN_EMAIL` & `QWYKZ_ADMIN_PASSWORD`) | Promote Existing User |
| --- | --- | --- |
| Express, Hono, Elysia, Next.js (local, Supabase & Clerk) | `bun run admin:provision` | `bun run admin:promote <email>` |
| FastAPI | `python -m scripts.provision_admin` | `python -m scripts.promote_admin <email>` |
| Go Fiber | `go run ./cmd/provision-admin` | `go run ./cmd/promote-admin <email>` |
| Rust Axum | `cargo run --bin provision_admin` | `cargo run --bin promote_admin -- <email>` |
| Laravel | `php artisan qwykz:provision-admin` | `php artisan qwykz:promote-admin <email>` |

For **Supabase Auth**, `scripts/provision-admin.ts` uses `@supabase/supabase-js` with `SUPABASE_URL` and `SUPABASE_ANON_KEY` (no `SUPABASE_SERVICE_ROLE_KEY` required): it checks PostgreSQL first for idempotent re-runs, then signs in (`signInWithPassword`) or signs up (`signUp`) as needed and upserts the matching Supabase UUID in PostgreSQL with `role: "ADMIN"`.

For **Clerk Auth**, `scripts/provision-admin.ts` uses `CLERK_SECRET_KEY` against Clerk's Backend API (`https://api.clerk.com/v1/users`): it looks up an existing Clerk user by email (or creates one if absent), sets `public_metadata.role = "admin"`, and upserts the matching Clerk user ID in PostgreSQL with `role: "ADMIN"`.

To enroll an existing Clerk or Supabase user manually without provisioning, get the user ID and email from the provider's dashboard and run these commands from a trusted terminal in the backend directory:

```bash
bun run admin:enroll <provider-user-id> <email>
bun run admin:promote <email>
```

Enrollment creates a regular application user whose ID matches the verified provider identity. Run `admin:promote` for administrators only. The role and delete endpoints manage application records in PostgreSQL. Manage the provider account itself in Clerk or Supabase.

React/Vue SPAs call the `/api/admin` endpoints using the configured auth token. Standalone SPAs require `VITE_API_URL` to point to a compatible API. Next.js supports local, Supabase and Clerk authentication with same-origin Admin API requests.
