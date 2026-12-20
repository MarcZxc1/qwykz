import type { Response, NextFunction } from "express";
import type { AuthRequest } from "../middlewares/auth.middleware";
import { prisma } from "../lib/prisma";
import { mutateAdminUser } from "../lib/admin-users";
import { createAdminUser } from "../lib/admin-create-user";
import { HttpError } from "../middlewares/error.middleware";

/**
 * GET /api/admin/stats
 * Returns system statistics (user counts by role).
 */
export async function getStats(_req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const totalUsers = await prisma.user.count();
    const adminCount = await prisma.user.count({ where: { role: "ADMIN" } });
    const userCount = await prisma.user.count({ where: { role: "USER" } });

    res.json({
      users: {
        total: totalUsers,
        admin: adminCount,
        user: userCount,
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/admin/users
 * Returns all users (without passwords).
 */
export async function listAllUsers(_req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const users = await prisma.user.findMany({
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        createdAt: true,
      },
      orderBy: { createdAt: "desc" },
    });

    res.json({ users });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/admin/users
 * Create a new user account as an administrator.
 */
export async function createUser(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const result = await createAdminUser(req.user!.id, req.body);
    res.status(result.status).json(result.body);
  } catch (error) {
    next(error);
  }
}

/**
 * PATCH /api/admin/users/:id/role
 * Update a user's role.
 * Body: { role: "USER" | "ADMIN" }
 */
export async function updateUserRole(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const rawId = req.params.id;
    const id = Array.isArray(rawId) ? rawId[0] : rawId;
    const role: unknown = req.body?.role;

    if (!id) return next(new HttpError(400, "A user ID is required."));
    if (role !== "USER" && role !== "ADMIN") {
      return next(new HttpError(400, "Invalid role. Must be USER or ADMIN."));
    }
    const result = await mutateAdminUser(req.user!.id, id, role);
    res.status(result.status).json(result.body);
  } catch (error) {
    next(error);
  }
}

/**
 * DELETE /api/admin/users/:id
 * Delete a user by ID.
 */
export async function deleteUser(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const rawId = req.params.id;
    const id = Array.isArray(rawId) ? rawId[0] : rawId;
    if (!id) return next(new HttpError(400, "A user ID is required."));

    const result = await mutateAdminUser(req.user!.id, id, null);
    res.status(result.status).json(result.body);
  } catch (error) {
    next(error);
  }
}
