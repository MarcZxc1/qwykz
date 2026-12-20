# Spec: Admin User Creation (`POST /api/admin/users`)

## 1. Goal

Allow authenticated administrators in `--admin` scaffolds to create user accounts directly from the Admin API and Admin UI (`React`, `Vue`, and `Next.js`) without leaving the dashboard.

## 2. API Contract

### Endpoint

`POST /api/admin/users`

### Authentication & Authorization

- Requires a valid bearer token and a persisted `ADMIN` role verified against PostgreSQL (fails closed with `401` / `403`).

### Request Body

#### Local Auth Backends (`express`, `hono`, `elysia`, `nextjs`, `python`, `go`, `rust`, `laravel`)

```json
{
  "name": "Jane Doe",
  "email": "jane@example.com",
  "password": "Password123!",
  "role": "USER"
}
```

- `name`: required string, trimmed length `>= 2` (max `100`).
- `email`: required valid email address, normalized to trimmed lowercase.
- `password`: required string, length `8..128`, hashed using the stack's native password hasher (`argon2`, `bcryptjs`, `bcrypt`, or Laravel `Hash::make`).
- `role`: optional `"USER" | "ADMIN"` (defaults to `"USER"`; any other value returns `400` or `422`).

#### Managed Auth Backends (`express`, `hono`, `elysia` with `clerk` or `supabase`)

Managed providers own passwords, so no password is stored or hashed in PostgreSQL.

```json
{
  "id": "provider-user-id",
  "email": "jane@example.com",
  "name": "Jane Doe",
  "role": "USER"
}
```

- `id`: required non-empty provider user ID.
- `email`: required valid email address, normalized to trimmed lowercase.
- `name`: optional trimmed string.
- `role`: optional `"USER" | "ADMIN"` (defaults to `"USER"`).

### Responses

- `201 Created`: `{ "user": { "id", "email", "name", "role", "createdAt" | "created_at" } }` — **never** includes `password`.
- `400 Bad Request` / `422 Unprocessable Entity`: validation error (invalid email, short password, invalid role, missing required field).
- `401 Unauthorized` / `403 Forbidden`: unauthenticated or non-admin actor.
- `409 Conflict`: a user with that email (or provider ID) already exists.

## 3. Admin UI Contract (`React`, `Vue`, `Next.js`)

- Renders a **Create user** form above the user table:
  - On **local auth** stacks (`React`, `Vue`, `Next.js`): inputs for `Name`, `Email`, `Password` (`type="password"`, min length 8), and `Role` (`USER` / `ADMIN`).
  - On **managed auth** stacks (`React`, `Vue`, `Next.js` with `clerk` or `supabase`): inputs for `Provider user ID` (`id`, required), `Name`, `Email`, and `Role` (`USER` / `ADMIN`) — no password field.
- Submits `POST /api/admin/users` with the active bearer token.
- Displays API errors inline in the alert banner, resets the form on success, and reloads `/api/admin/stats` and `/api/admin/users`.

## 4. Security & Invariants

- Never return password hashes in API responses.
- Re-verify the calling actor's persisted `ADMIN` role before writing.
- Never allow arbitrary roles outside `USER` and `ADMIN`.
- Keep Clerk/Supabase Node scaffolds free of undeclared `argon2` imports.

## 5. Acceptance Criteria

1. All 8 backend stacks (`express`, `hono`, `elysia`, `nextjs`, `python`, `go`, `rust`, `laravel`) expose `POST /api/admin/users` behind their admin guard.
2. React, Vue, and Next.js admin surfaces render the user creation form wired to `POST /api/admin/users`.
3. Generated build tests exercise `POST /api/admin/users` (valid creation returns `201` without password, duplicate returns `409`, invalid payload returns `400`, non-admin returns `403`).
4. Full verification triad (`tsc --noEmit`, `validate:templates`, `bun run test`) and CI build matrix pass with 0 failures.
