import { NextResponse } from "next/server";
import { z } from "zod";
import { isResponse, requireAdmin } from "@/lib/admin";
import { prisma } from "@/lib/prisma";

const roleSchema = z.object({ role: z.enum(["USER", "ADMIN"]) }).strict();

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const actor = await requireAdmin(request);
  if (isResponse(actor)) return actor;

  const { id } = await context.params;
  const body = await request.json().catch(() => null);
  const parsed = roleSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Invalid role. Must be USER or ADMIN." }, { status: 400 });
  if (id === actor.id && parsed.data.role !== "ADMIN") {
    return NextResponse.json({ error: "Cannot demote your own account" }, { status: 400 });
  }
  const target = await prisma.user.findUnique({ where: { id }, select: { role: true } });
  if (!target) return NextResponse.json({ error: "User not found" }, { status: 404 });
  if (target.role === "ADMIN" && parsed.data.role !== "ADMIN") {
    const count = await prisma.user.count({ where: { role: "ADMIN" } });
    if (count <= 1) return NextResponse.json({ error: "Cannot demote the last administrator" }, { status: 409 });
  }
  const user = await prisma.user.update({
    where: { id },
    data: { role: parsed.data.role },
    select: { id: true, email: true, role: true },
  });
  return NextResponse.json({ user });
}
