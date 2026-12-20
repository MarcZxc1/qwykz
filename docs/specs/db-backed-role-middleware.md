# Spec: DB-Backed Role Middleware (`requireRole`) for Node APIs

## 1. Goal

Ensure `requireRole(roles)` in generated Node/Bun APIs (**Express**, **Hono**, **Elysia**) reads the user's persisted application role from PostgreSQL (`prisma.user.findUnique`) rather than trusting token claims (`user.role` from Supabase `"authenticated"`, Clerk `sessionClaims.metadata.role`, or stale local JWT claims).

## 2. Contract

Applies to all generated `src/middlewares/auth.middleware.ts` variants:
- `templates/express/auth.middleware{,.supabase,.clerk}.ts`
- `templates/hono/auth.middleware{,.supabase,.clerk}.ts`
- `templates/elysia/auth.middleware{,.supabase,.clerk}.ts`

Behavior when `authMiddleware` runs:
1. All Node API variants (**Express**, **Hono**, **Elysia**) must fail closed with `401` JSON on unauthenticated API requests rather than redirecting to a browser sign-in URL (for Express + Clerk, use `clerkMiddleware()` + `getAuth(req)`, not `requireAuth()`).

Behavior when `requireRole(roles)` runs:
1. If no authenticated `user` (`user.id`) is attached, fail closed with `401` (`HttpError(401, "Authentication required")`).
2. Query `prisma.user.findUnique({ where: { id: user.id }, select: { role: true } })`.
3. If no record exists or `!roles.includes(account.role)`, fail closed with `403` (`HttpError(403, "Forbidden: Insufficient role permissions")`).
4. On success, update the request user's `role` to `account.role` and proceed to the route handler.

## 3. Security & Invariants

- Token verification establishes identity (`user.id`); PostgreSQL owns authorization (`role`).
- Role demotions or user deletions take effect immediately, even before a JWT or provider session expires.
- Express 4 async errors from Prisma must be caught and forwarded via `next(error)`.

## 4. Acceptance Criteria

1. With a verified Supabase token (`user.role === "authenticated"`) whose `prisma.user` row has `role: "ADMIN"`, `requireRole(["ADMIN"])` succeeds on Express, Hono, and Elysia.
2. With a verified Clerk token omitting custom `role` claims whose `prisma.user` row has `role: "ADMIN"`, `requireRole(["ADMIN"])` succeeds on Express, Hono, and Elysia.
3. With a verified token (local, Supabase, or Clerk) whose `prisma.user` row has `role: "USER"` or `null`, `requireRole(["ADMIN"])` fails closed with `403`.
4. All verification triad checks and generated builds pass.
