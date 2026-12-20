import { Hono } from "hono";
import { prisma } from "../lib/prisma";
import { mutateAdminUser } from "../lib/admin-users";
import { createAdminUser } from "../lib/admin-create-user";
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

adminRouter.post("/users", async (c) => {
  const body = await c.req.json().catch(() => null);
  const result = await createAdminUser(c.get("user").id, body);
  return c.json(result.body, result.status);
});

adminRouter.patch("/users/:id/role", async (c) => {
  const { id } = c.req.param();
  const actor = c.get("user");
  const body = await c.req.json<{ role?: string }>().catch(() => null);
  if (body?.role !== "USER" && body?.role !== "ADMIN") {
    return c.json({ error: "Invalid role. Must be USER or ADMIN." }, 400);
  }
  const result = await mutateAdminUser(actor.id, id, body.role);
  return c.json(result.body, result.status);
});

adminRouter.delete("/users/:id", async (c) => {
  const result = await mutateAdminUser(c.get("user").id, c.req.param("id"), null);
  return c.json(result.body, result.status);
});
