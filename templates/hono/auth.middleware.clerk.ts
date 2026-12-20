import type { MiddlewareHandler } from "hono";
import { verifyToken } from "@clerk/backend";
import { HttpError } from "./error.middleware";
import { prisma } from "../lib/prisma";

export const authMiddleware: MiddlewareHandler = async (c, next) => {
  const authHeader = c.req.header("authorization");

  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    throw new HttpError(401, "Missing or malformed Authorization header");
  }

  const token = authHeader.slice(7);

  try {
    const payload = await verifyToken(token, {
      secretKey: process.env.CLERK_SECRET_KEY,
    });
    c.set("user", { id: payload.sub, role: typeof payload.role === "string" ? payload.role : undefined });
    await next();
  } catch (error) {
    throw new HttpError(401, "Invalid or expired Clerk token");
  }
};

export const requireRole = (roles: string[]): MiddlewareHandler => async (c, next) => {
  const user = c.get("user");
  if (!user) {
    throw new HttpError(401, "Authentication required");
  }
  const account = await prisma.user.findUnique({
    where: { id: user.id },
    select: { role: true },
  });
  if (!account || !roles.includes(account.role)) {
    throw new HttpError(403, "Forbidden: Insufficient role permissions");
  }
  c.set("user", { ...user, role: account.role });
  await next();
};
