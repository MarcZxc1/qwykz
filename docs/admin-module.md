# Opt-in Admin Module

Use `--admin` to generate role-protected user management for a backend, a React/Vue SPA, a Next.js app, or a supported React/Vue + backend monorepo. The interactive flow asks whether to include it; it is off by default.

```bash
bunx qwykz --preset api-express --admin
bunx qwykz --framework monorepo --admin
```

The backend exposes these endpoints:

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/admin/stats` | Total users and role counts |
| GET | `/api/admin/users` | User list without password fields |
| PATCH | `/api/admin/users/:id/role` | Promote or demote a user |
| DELETE | `/api/admin/users/:id` | Delete a user |

Every endpoint requires authentication and the persisted `ADMIN` role. The API re-checks the database role for each request, rejects self-deletion, and prevents deleting or demoting the last administrator. Registration always creates a regular user; never assign an administrator role from public request data.

Create a regular account first, then grant administrator access from a trusted terminal. This uses the configured database and does not expose a public bootstrap endpoint:

| Backend | Command |
| --- | --- |
| Express, Hono, Elysia, Next.js | `bun run admin:promote <email>` |
| FastAPI | `python scripts/promote_admin.py <email>` |
| Go Fiber | `go run ./cmd/promote-admin <email>` |
| Rust Axum | `cargo run --bin promote_admin -- <email>` |
| Laravel | `php artisan qwykz:promote-admin <email>` |

React/Vue SPAs call the `/api/admin` endpoints using the configured auth token. For Supabase, set the trusted `app_metadata.qwykz_role` claim to `ADMIN`; for Clerk, include the role in the trusted session claim metadata used by the backend. Do not put an administrator role in user-editable metadata. Standalone SPAs require `VITE_API_URL` to point to a compatible API. Next.js admin mode currently requires the built-in local auth provider.
