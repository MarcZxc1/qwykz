import type { Response, NextFunction } from "express";
import type { AuthRequest } from "../middlewares/auth.middleware";
import { prisma } from "../lib/prisma";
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
 * PATCH /api/admin/users/:id/role
 * Update a user's role.
 * Body: { role: "USER" | "ADMIN" }
 */
export async function updateUserRole(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const rawId = req.params.id;
    const id = Array.isArray(rawId) ? rawId[0] : rawId;
    const { role } = req.body;

    if (!id) return next(new HttpError(400, "A user ID is required."));
    if (!["USER", "ADMIN"].includes(role)) {
      return next(new HttpError(400, "Invalid role. Must be USER or ADMIN."));
    }
    if (req.user?.id === id && role !== "ADMIN") {
      return next(new HttpError(400, "Cannot demote your own account."));
    }

    const target = await prisma.user.findUnique({ where: { id }, select: { role: true } });
    if (!target) return next(new HttpError(404, "User not found."));
    if (target.role === "ADMIN" && role !== "ADMIN") {
      const adminCount = await prisma.user.count({ where: { role: "ADMIN" } });
      if (adminCount <= 1) return next(new HttpError(409, "Cannot demote the last administrator."));
    }

    const user = await prisma.user.update({
      where: { id },
      data: { role },
      select: { id: true, email: true, role: true },
    });

    res.json({ user });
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

    // Prevent self-deletion
    if (req.user?.id === id) {
      return next(new HttpError(400, "Cannot delete your own account via admin endpoint."));
    }

    const target = await prisma.user.findUnique({ where: { id }, select: { role: true } });
    if (!target) return next(new HttpError(404, "User not found."));
    if (target.role === "ADMIN") {
      const adminCount = await prisma.user.count({ where: { role: "ADMIN" } });
      if (adminCount <= 1) return next(new HttpError(409, "Cannot delete the last administrator."));
    }

    await prisma.user.delete({ where: { id } });

    res.json({ message: "User deleted successfully" });
  } catch (error) {
    next(error);
  }
}
