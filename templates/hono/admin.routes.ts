import { Hono } from "hono";
import { prisma } from "../lib/prisma";
import { authMiddleware } from "../middlewares/auth.middleware";
import { requireAdmin } from "../middlewares/admin.guard";

export const adminRouter = new Hono<{ Variables: { user: { id: string; role: string } } }>();

adminRouter.use("*", authMiddleware, requireAdmin);

adminRouter.get("/stats", async (c) => {
  const [total, admin, user] = await Promise.all([
    prisma.user.count(),
    prisma.user.count({ where: { role: "ADMIN" } }),
    prisma.user.count({ where: { role: "USER" } }),
  ]);
  return c.json({ users: { total, admin, user } });
});

adminRouter.get("/users", async (c) => {
  const users = await prisma.user.findMany({
    select: { id: true, email: true, name: true, role: true, createdAt: true },
    orderBy: { createdAt: "desc" },
  });
  return c.json({ users });
});

adminRouter.patch("/users/:id/role", async (c) => {
  const { id } = c.req.param();
  const actor = c.get("user");
  const body = await c.req.json<{ role?: string }>();
  if (body.role !== "USER" && body.role !== "ADMIN") {
    return c.json({ error: "Invalid role. Must be USER or ADMIN." }, 400);
  }
  if (actor.id === id && body.role !== "ADMIN") {
    return c.json({ error: "Cannot demote your own account." }, 400);
  }
  const target = await prisma.user.findUnique({ where: { id }, select: { role: true } });
  if (!target) return c.json({ error: "User not found." }, 404);
  if (target.role === "ADMIN" && body.role === "USER") {
    const admins = await prisma.user.count({ where: { role: "ADMIN" } });
    if (admins <= 1) return c.json({ error: "Cannot demote the last administrator." }, 409);
  }
  const user = await prisma.user.update({
    where: { id },
    data: { role: body.role },
    select: { id: true, email: true, role: true },
  });
  return c.json({ user });
});

adminRouter.delete("/users/:id", async (c) => {
  const { id } = c.req.param();
  const actor = c.get("user");
  if (actor.id === id) return c.json({ error: "Cannot delete your own account." }, 400);
  const target = await prisma.user.findUnique({ where: { id }, select: { role: true } });
  if (!target) return c.json({ error: "User not found." }, 404);
  if (target.role === "ADMIN") {
    const admins = await prisma.user.count({ where: { role: "ADMIN" } });
    if (admins <= 1) return c.json({ error: "Cannot delete the last administrator." }, 409);
  }
  await prisma.user.delete({ where: { id } });
  return c.json({ message: "User deleted successfully" });
});
