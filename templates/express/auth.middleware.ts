import type { Request, Response, NextFunction } from "express";
import { verify } from "jsonwebtoken";
import { HttpError } from "./error.middleware";
import { prisma } from "../lib/prisma";

const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) {
  throw new Error("JWT_SECRET is not set in environment variables. Server cannot start.");
}

export interface AuthRequest extends Request {
  user?: { id: string; role: string };
}

export function authMiddleware(req: AuthRequest, _res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return next(new HttpError(401, "Missing or malformed Authorization header"));
  }

  const token = authHeader.slice(7);

  try {
    const payload = verify(token, JWT_SECRET!) as { sub: string; role: string };
    req.user = { id: payload.sub, role: payload.role };
    next();
  } catch {
    next(new HttpError(401, "Invalid or expired token"));
  }
}

export function requireRole(roles: string[]) {
  return async (req: AuthRequest, _res: Response, next: NextFunction) => {
    if (!req.user) {
      return next(new HttpError(401, "Authentication required"));
    }
    try {
      const account = await prisma.user.findUnique({
        where: { id: req.user.id },
        select: { role: true },
      });
      if (!account || !roles.includes(account.role)) {
        return next(new HttpError(403, "Forbidden: Insufficient role permissions"));
      }
      req.user.role = account.role;
      next();
    } catch (error) {
      next(error);
    }
  };
}
