import { prisma } from "./prisma";

const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export interface AdminCreateUserInput {
  id?: unknown;
  name?: unknown;
  email?: unknown;
  role?: unknown;
}

export async function createAdminUser(actorId: string, body: AdminCreateUserInput | null | undefined) {
  const actor = await prisma.user.findUnique({ where: { id: actorId }, select: { role: true } });
  if (actor?.role !== "ADMIN") {
    return { status: 403 as const, body: { error: "Administrator access is required." } };
  }

  const id = typeof body?.id === "string" ? body.id.trim() : "";
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  const name = typeof body?.name === "string" && body.name.trim() ? body.name.trim() : undefined;
  const role = body?.role === undefined ? "USER" : body.role;

  if (!id) {
    return { status: 400 as const, body: { error: "Provider user ID is required for managed auth." } };
  }
  if (!EMAIL_PATTERN.test(email)) {
    return { status: 400 as const, body: { error: "A valid email address is required." } };
  }
  if (role !== "USER" && role !== "ADMIN") {
    return { status: 400 as const, body: { error: "Invalid role. Must be USER or ADMIN." } };
  }

  const existingByEmail = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  const existingById = await prisma.user.findUnique({ where: { id }, select: { id: true } });
  if (existingByEmail || existingById) {
    return { status: 409 as const, body: { error: "A user with this email or provider ID already exists." } };
  }

  const user = await prisma.user.create({
    data: { id, email, ...(name ? { name } : {}), role },
    select: { id: true, email: true, name: true, role: true, createdAt: true },
  });
  return { status: 201 as const, body: { user } };
}
