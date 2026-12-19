import type { Response, NextFunction } from "express";
import { HttpError } from "./error.middleware";
import type { AuthRequest } from "./auth.middleware";
import { prisma } from "../lib/prisma";

/**
 * Admin guard middleware.
 * Requires authentication and ADMIN role.
 * Fail closed: returns 403 Forbidden if role is not ADMIN.
 */
export async function requireAdmin(req: AuthRequest, _res: Response, next: NextFunction) {
  if (!req.user) {
    return next(new HttpError(401, "Authentication required"));
  }

  const user = await prisma.user.findUnique({
    where: { id: req.user.id },
    select: { role: true },
  });
  if (!user || user.role !== "ADMIN") {
    return next(new HttpError(403, "Forbidden: Admin role required"));
  }

  next();
}
