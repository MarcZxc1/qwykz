import { Elysia } from "elysia";
import { prisma } from "../lib/prisma";
import { mutateAdminUser } from "../lib/admin-users";
import { createAdminUser } from "../lib/admin-create-user";
import { authMiddleware } from "../middlewares/auth.middleware";
import { HttpError } from "../middlewares/error.middleware";

export const adminRouter = new Elysia({ prefix: "/api/admin" })
  .use(authMiddleware)
  .onBeforeHandle(async ({ user }) => {
    const account = await prisma.user.findUnique({
      where: { id: user.id },
      select: { role: true },
    });
    if (!account || account.role !== "ADMIN") {
      throw new HttpError(403, "Forbidden: Admin role required");
    }
  })
  .get("/stats", async () => {
    const [total, admin, user] = await Promise.all([
      prisma.user.count(),
      prisma.user.count({ where: { role: "ADMIN" } }),
      prisma.user.count({ where: { role: "USER" } }),
    ]);
    return { users: { total, admin, user } };
  })
  .get("/users", async () => {
    const users = await prisma.user.findMany({
      select: { id: true, email: true, name: true, role: true, createdAt: true },
      orderBy: { createdAt: "desc" },
    });
    return { users };
  })
  .post("/users", async ({ body, user: authUser, set }) => {
    const result = await createAdminUser(
      authUser.id,
      body as Record<string, unknown> | undefined,
    );
    set.status = result.status;
    return result.body;
  })
  .patch("/users/:id/role", async ({ params, body, user: authUser, set }) => {
    const role = (body as { role?: string } | undefined)?.role;
    if (role !== "USER" && role !== "ADMIN") {
      set.status = 400;
      return { error: "Invalid role. Must be USER or ADMIN." };
    }
    const result = await mutateAdminUser(authUser.id, params.id, role);
    set.status = result.status;
    return result.body;
  })
  .delete("/users/:id", async ({ params, user, set }) => {
    const result = await mutateAdminUser(user.id, params.id, null);
    set.status = result.status;
    return result.body;
  });
