import type { Context, Next } from "hono";
import { HttpError } from "./error.middleware";

export function requireAdmin(c: Context, next: Next) {
  const user = c.get("user");
  if (!user) throw new HttpError(401, "Authentication required");
  if (user.role !== "ADMIN") throw new HttpError(403, "Forbidden: Admin role required");
  return next();
}
