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

In interactive mode, enabling the Admin module on a local-auth backend or fullstack stack prompts for the initial administrator **email** and masked **password** (min 8 characters) before scaffolding. When you choose **Run the setup commands now? Yes**, `qwykz` runs the stack's provisioning script automatically after database migrations, passing credentials only via child-process environment variables (never written to `.qwykz-manifest.json`, `AGENTS.md`, or scaffolded files).

You can also pass credentials non-interactively via `--admin-email` and `--admin-password` (or `QWYKZ_ADMIN_EMAIL` / `QWYKZ_ADMIN_PASSWORD`), or provision/update an administrator later from a trusted terminal:

| Backend | Provision Command (`QWYKZ_ADMIN_EMAIL` & `QWYKZ_ADMIN_PASSWORD`) | Promote Existing User |
| --- | --- | --- |
| Express, Hono, Elysia, Next.js | `bun run admin:provision` | `bun run admin:promote <email>` |
| FastAPI | `python -m scripts.provision_admin` | `python -m scripts.promote_admin <email>` |
| Go Fiber | `go run ./cmd/provision-admin` | `go run ./cmd/promote-admin <email>` |
| Rust Axum | `cargo run --bin provision_admin` | `cargo run --bin promote_admin -- <email>` |
| Laravel | `php artisan qwykz:provision-admin` | `php artisan qwykz:promote-admin <email>` |

For Express, Hono, or Elysia with Clerk or Supabase, enroll each existing provider account you want to manage. Get the user ID and email from the configured provider's dashboard and run these commands from a trusted terminal in the backend directory:

```bash
bun run admin:enroll <provider-user-id> <email>
bun run admin:promote <email>
```

Enrollment creates a regular application user whose ID matches the verified provider identity. Run `admin:promote` for administrators only. The role and delete endpoints manage application records in PostgreSQL. Manage the provider account itself in Clerk or Supabase.

React/Vue SPAs call the `/api/admin` endpoints using the configured auth token. Standalone SPAs require `VITE_API_URL` to point to a compatible API. Next.js admin mode currently requires the built-in local auth provider.
