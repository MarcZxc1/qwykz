import bcrypt from "bcryptjs";
import { prisma } from "./prisma";

const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export interface AdminCreateUserInput {
  name?: unknown;
  email?: unknown;
  password?: unknown;
  role?: unknown;
}

export async function createAdminUser(actorId: string, body: AdminCreateUserInput | null | undefined) {
  const actor = await prisma.user.findUnique({ where: { id: actorId }, select: { role: true } });
  if (actor?.role !== "ADMIN") {
    return { status: 403 as const, body: { error: "Administrator access is required." } };
  }

  const name = typeof body?.name === "string" ? body.name.trim() : "";
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body?.password === "string" ? body.password : "";
  const role = body?.role === undefined ? "USER" : body.role;

  if (name.length < 2 || name.length > 100) {
    return { status: 400 as const, body: { error: "Name must be between 2 and 100 characters." } };
  }
  if (!EMAIL_PATTERN.test(email)) {
    return { status: 400 as const, body: { error: "A valid email address is required." } };
  }
  if (password.length < 8 || password.length > 128) {
    return { status: 400 as const, body: { error: "Password must be between 8 and 128 characters." } };
  }
  if (role !== "USER" && role !== "ADMIN") {
    return { status: 400 as const, body: { error: "Invalid role. Must be USER or ADMIN." } };
  }

  const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (existing) {
    return { status: 409 as const, body: { error: "A user with this email already exists." } };
  }

  const hashedPassword = await bcrypt.hash(password, 10);
  const user = await prisma.user.create({
    data: { name, email, password: hashedPassword, role },
    select: { id: true, email: true, name: true, role: true, createdAt: true },
  });
  return { status: 201 as const, body: { user } };
}
