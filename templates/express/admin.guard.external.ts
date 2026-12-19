import type { Response, NextFunction } from "express";
import { HttpError } from "./error.middleware";
import type { AuthRequest } from "./auth.middleware";

export function requireAdmin(req: AuthRequest, _res: Response, next: NextFunction) {
  if (!req.user) return next(new HttpError(401, "Authentication required"));
  if (req.user.role !== "ADMIN") return next(new HttpError(403, "Forbidden: Admin role required"));
  next();
}
