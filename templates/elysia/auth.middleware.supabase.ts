import { Elysia } from "elysia";
import { createClient } from "@supabase/supabase-js";
import { HttpError } from "./error.middleware";
import { prisma } from "../lib/prisma";

const SUPABASE_URL = process.env.SUPABASE_URL || "";
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || "";

const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

export const authMiddleware = new Elysia().derive({ as: "scoped" }, async ({ request }) => {
  const authHeader = request.headers.get("authorization");

  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    throw new HttpError(401, "Missing or malformed Authorization header");
  }

  const token = authHeader.slice(7);

  try {
    const { data: { user }, error } = await supabase.auth.getUser(token);
    if (error || !user) {
      throw new HttpError(401, "Invalid or expired Supabase token");
    }
    return {
      user: { id: user.id, role: user.role },
    };
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(401, "Invalid or expired token");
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
