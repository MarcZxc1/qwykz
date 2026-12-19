import { Elysia } from "elysia";
import { prisma } from "../lib/prisma";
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
  .patch("/users/:id/role", async ({ params, body, user: authUser, set }) => {
    const role = (body as { role?: string }).role;
    if (role !== "USER" && role !== "ADMIN") {
      set.status = 400;
      return { error: "Invalid role. Must be USER or ADMIN." };
    }
    if (authUser.id === params.id && role !== "ADMIN") {
      set.status = 400;
      return { error: "Cannot demote your own account." };
    }
    const target = await prisma.user.findUnique({ where: { id: params.id }, select: { role: true } });
    if (!target) {
      set.status = 404;
      return { error: "User not found." };
    }
    if (target.role === "ADMIN" && role === "USER") {
      const admins = await prisma.user.count({ where: { role: "ADMIN" } });
      if (admins <= 1) {
        set.status = 409;
        return { error: "Cannot demote the last administrator." };
      }
    }
    const user = await prisma.user.update({
      where: { id: params.id },
      data: { role },
      select: { id: true, email: true, role: true },
    });
    return { user };
  })
  .delete("/users/:id", async ({ params, user, set }) => {
    if (user.id === params.id) {
      set.status = 400;
      return { error: "Cannot delete your own account." };
    }
    const target = await prisma.user.findUnique({ where: { id: params.id }, select: { role: true } });
    if (!target) {
      set.status = 404;
      return { error: "User not found." };
    }
    if (target.role === "ADMIN") {
      const admins = await prisma.user.count({ where: { role: "ADMIN" } });
      if (admins <= 1) {
        set.status = 409;
        return { error: "Cannot delete the last administrator." };
      }
    }
    await prisma.user.delete({ where: { id: params.id } });
    return { message: "User deleted successfully" };
  });
