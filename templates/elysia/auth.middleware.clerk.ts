import { Elysia } from "elysia";
import { verifyToken } from "@clerk/backend";
import { HttpError } from "./error.middleware";
import { prisma } from "../lib/prisma";

export const authMiddleware = new Elysia().derive({ as: "scoped" }, async ({ request }) => {
  const authHeader = request.headers.get("authorization");

  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    throw new HttpError(401, "Missing or malformed Authorization header");
  }

  const token = authHeader.slice(7);

  try {
    const payload = await verifyToken(token, {
      secretKey: process.env.CLERK_SECRET_KEY,
    });
    return {
      user: { id: payload.sub, role: payload.role as string | undefined }
    };
  } catch {
    throw new HttpError(401, "Invalid or expired Clerk token");
  }
});

export const requireRole = (roles: string[]) => new Elysia()
  .use(authMiddleware)
  .onBeforeHandle(async ({ user }) => {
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
  })
  .as("scoped");
