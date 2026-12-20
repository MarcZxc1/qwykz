# Spec: Managed Auth/DB Credential Prompts & Managed Admin Provisioning (Supabase + Clerk)

## 1. Goal

Improve interactive and CLI scaffolding UX when selecting **Supabase** (database or auth) or **Clerk** (auth):
1. Prompt for provider credentials during scaffolding and write them directly into the generated `.env` files (keeping `.env.example` placeholder-only).
2. Allow automatic setup (`Run the setup commands now?`) when a real Supabase `DATABASE_URL` is supplied.
3. For **Supabase Auth** or **Clerk Auth** + `--admin` (Express, Hono, Elysia standalone or monorepo, and Next.js), prompt for initial admin **email**, **password**, and **password confirmation** before scaffolding, generate `scripts/provision-admin.ts`, and automatically provision the provider user + PostgreSQL `ADMIN` record during setup.

## 2. CLI & Prompt Contract

### New Optional CLI Flags (and `QWYKZ_*` env fallbacks)

| Flag | Env Fallback | Applies To |
| --- | --- | --- |
| `--supabase-db-url <url>` | `QWYKZ_SUPABASE_DB_URL` | `dbTarget === "supabase"` (`DATABASE_URL`) |
| `--supabase-direct-url <url>` | `QWYKZ_SUPABASE_DIRECT_URL` | `dbTarget === "supabase"` (`DIRECT_URL`, defaults to `--supabase-db-url`) |
| `--supabase-url <url>` | `QWYKZ_SUPABASE_URL` | `authTarget === "supabase"` (`SUPABASE_URL`, `VITE_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_URL`) |
| `--supabase-anon-key <key>` | `QWYKZ_SUPABASE_ANON_KEY` | `authTarget === "supabase"` (`SUPABASE_ANON_KEY`, `VITE_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`) |
| `--clerk-publishable-key <key>` | `QWYKZ_CLERK_PUBLISHABLE_KEY` | `authTarget === "clerk"` (`CLERK_PUBLISHABLE_KEY`, `VITE_CLERK_PUBLISHABLE_KEY`, `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`) |
| `--clerk-secret-key <key>` | `QWYKZ_CLERK_SECRET_KEY` | `authTarget === "clerk"` backends & Next.js (`CLERK_SECRET_KEY`) |

### Interactive Prompts

- **Privacy & Transparency Notice**: Before the first managed provider credential prompt (Supabase DB, Supabase Auth, or Clerk Auth), `qwykz` prints a concise notice clarifying that credentials are never collected or transmitted — they are written locally into the project's `.env` files only (never `.env.example`, `.qwykz-manifest.json`, or `AGENTS.md`) for smoother setup UX and AI-assisted development.
- **`dbTarget === "supabase"`**: prompts for optional masked `Supabase DATABASE_URL` (`postgres://` or `postgresql://`, recommending the IPv4 Session Pooler on port `5432`).
  - When a Session Pooler URL (`*.pooler.supabase.com:5432` without `pgbouncer=true`) is supplied, `qwykz` automatically reuses it for `DIRECT_URL` and skips the `DIRECT_URL` prompt to avoid Supabase's IPv6-only `db.<ref>.supabase.co` connection trap on IPv4 networks.
  - When a Transaction Pooler URL (port `6543` or `?pgbouncer=true`) is supplied, `qwykz` prompts for an optional masked `Supabase DIRECT_URL` with an IPv4 Session Pooler hint.
  - Leaving blank retains safe placeholders.
- **`authTarget === "supabase"`**: prompts for optional `Supabase Project URL` (`https://...`) and masked `Supabase Anon Key`. Leaving blank retains safe placeholders.
- **`authTarget === "clerk"`**: prompts for optional `Clerk Publishable Key` and (for non-SPA stacks) masked `Clerk Secret Key`. Leaving blank retains safe placeholders.
- **Admin provisioning (`--admin` on `authTarget === "supabase"` or `authTarget === "clerk"` for Express/Hono/Elysia standalone or monorepo)**:
  - Prompts for required `Admin account email`, masked `Admin account password` (min 8 chars), and masked `Confirm admin account password` (same UX as local auth).
  - Automatic provisioning during setup runs when provider credentials are populated (`SUPABASE_URL` + `SUPABASE_ANON_KEY` for Supabase; `CLERK_SECRET_KEY` for Clerk).
- **Diagnostics**: If `bun run db:push` fails with Prisma `P1001` against `db.<ref>.supabase.co`, CLI error suggestions explicitly advise switching `DIRECT_URL` to the IPv4 Session Pooler URL (`*.pooler.supabase.com:5432`).

## 3. Managed Auth Admin Provisioning Contract (`scripts/provision-admin.ts`)

### Supabase Auth
- Generated for Express, Hono, and Elysia when `adminModule === true && authTarget === "supabase"`, exposed as `"admin:provision": "bun run scripts/provision-admin.ts"` (alongside `admin:enroll` and `admin:promote`).
- Reads `SUPABASE_URL` and `SUPABASE_ANON_KEY` from `.env`, and `QWYKZ_ADMIN_EMAIL` / `QWYKZ_ADMIN_PASSWORD` (or `ADMIN_EMAIL` / `ADMIN_PASSWORD`) from environment variables.
- Checks PostgreSQL (`prisma.user.findUnique({ where: { email } })`) first: if an enrolled user already exists for that email, ensures `role: "ADMIN"` without triggering Supabase's signup cooldown.
- Otherwise, attempts `supabase.auth.signInWithPassword({ email, password })` first so already-confirmed Supabase Auth users resolve without calling `signUp`.
- If sign-in reports an unconfirmed email, fails fast with actionable confirmation/`admin:enroll` guidance; otherwise calls `supabase.auth.signUp({ email, password, options: { data: { name: "Admin" } } })`.
- Upserts the resolved Supabase user ID in PostgreSQL via Prisma with `role: "ADMIN"` (`password` remains `null` in PostgreSQL).
- Does **not** require or store `SUPABASE_SERVICE_ROLE_KEY`.

### Clerk Auth
- Generated for Express, Hono, and Elysia when `adminModule === true && authTarget === "clerk"`, exposed as `"admin:provision": "bun run scripts/provision-admin.ts"` (alongside `admin:enroll` and `admin:promote`).
- Reads `CLERK_SECRET_KEY` from `.env`, and `QWYKZ_ADMIN_EMAIL` / `QWYKZ_ADMIN_PASSWORD` (or `ADMIN_EMAIL` / `ADMIN_PASSWORD`) from environment variables.
- Looks up an existing Clerk user by email (`GET https://api.clerk.com/v1/users?email_address=<email>`).
  - If found, updates `public_metadata: { role: "admin" }` via `PATCH https://api.clerk.com/v1/users/:id/metadata` and reuses that Clerk user ID.
  - If not found, creates the user via `POST https://api.clerk.com/v1/users` with `{ email_address: [email], password, public_metadata: { role: "admin" } }`.
- Upserts the resolved Clerk user ID in PostgreSQL via Prisma with `role: "ADMIN"` (`password` remains `null` in PostgreSQL).
- Requires no extra npm dependencies beyond the stack's existing Clerk setup (uses built-in `fetch`).

## 4. Security & Invariants

- Provided secrets (`supabaseDbUrl`, `supabaseDirectUrl`, `supabaseAnonKey`, `clerkSecretKey`, `adminPassword`) are stripped from `ScaffoldPlan.options` and **never** written to `.qwykz-manifest.json`, `AGENTS.md`, `LEARN.md`, or `.env.example`.
- `--dry-run` redacts `SUPABASE_ANON_KEY`, `VITE_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `CLERK_SECRET_KEY`, `DATABASE_URL`, and `DIRECT_URL`.
- Automatic setup (`promptForAutomaticSetup`) is offered for `dbTarget === "supabase"` **only** when `supabaseDbUrl` is populated.

## 5. Acceptance Criteria

1. Supplying Supabase or Clerk credentials interactively or via flags writes them into backend `.env` and frontend `.env` (while keeping `.env.example` placeholder-only and `.qwykz-manifest.json` / `AGENTS.md` / `--dry-run` free of secrets).
2. Enabling `--admin` with `authTarget === "supabase"` or `authTarget === "clerk"` on Express/Hono/Elysia generates `scripts/provision-admin.ts` (without `argon2` or `SUPABASE_SERVICE_ROLE_KEY`) and prompts for admin email + password + confirmation in interactive mode.
3. Both Supabase Auth and Clerk Auth `scripts/provision-admin.ts` scripts are verified via mocked runtime tests covering both new user creation and existing-user reuse/fallback.
4. Full verification triad (`tsc --noEmit`, `validate:templates`, `bun run test`), generated builds, `build:bin`, `sync:web`, and PR CI pass with 0 failures.
