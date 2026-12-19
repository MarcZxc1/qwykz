import type { Context, Next } from "hono";
import { prisma } from "../lib/prisma";
import { HttpError } from "./error.middleware";

/**
 * Admin guard middleware for Hono.
 * Requires authentication and ADMIN role.
 * Fail closed: returns 403 Forbidden if role is not ADMIN.
 */
export async function requireAdmin(c: Context, next: Next) {
  const user = c.get("user");
  if (!user) {
    throw new HttpError(401, "Authentication required");
  }

  const account = await prisma.user.findUnique({
    where: { id: user.id },
    select: { role: true },
  });
  if (!account || account.role !== "ADMIN") {
    throw new HttpError(403, "Forbidden: Admin role required");
  }

  await next();
}
