import { Router } from "express";
import { authMiddleware } from "../middlewares/auth.middleware";
import { requireAdmin } from "../middlewares/admin.guard";
import {
  getStats,
  listAllUsers,
  createUser,
  updateUserRole,
  deleteUser,
} from "../controllers/admin.controller";

export const adminRouter = Router();

// All admin routes require authentication + ADMIN role
adminRouter.use(authMiddleware, requireAdmin);

// GET /api/admin/stats - System statistics
adminRouter.get("/stats", getStats);

// GET /api/admin/users - List all users
adminRouter.get("/users", listAllUsers);

// POST /api/admin/users - Create a new user
adminRouter.post("/users", createUser);

// PATCH /api/admin/users/:id/role - Update user role
adminRouter.patch("/users/:id/role", updateUserRole);

// DELETE /api/admin/users/:id - Delete user
adminRouter.delete("/users/:id", deleteUser);
