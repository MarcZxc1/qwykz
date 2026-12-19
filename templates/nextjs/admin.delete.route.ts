import { NextResponse } from "next/server";
import { isResponse, requireAdmin } from "@/lib/admin";
import { prisma } from "@/lib/prisma";

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const actor = await requireAdmin(request);
  if (isResponse(actor)) return actor;

  const { id } = await context.params;
  if (id === actor.id) return NextResponse.json({ error: "Cannot delete your own account" }, { status: 400 });
  const target = await prisma.user.findUnique({ where: { id }, select: { role: true } });
  if (!target) return NextResponse.json({ error: "User not found" }, { status: 404 });
  if (target.role === "ADMIN") {
    const count = await prisma.user.count({ where: { role: "ADMIN" } });
    if (count <= 1) return NextResponse.json({ error: "Cannot delete the last administrator" }, { status: 409 });
  }
  await prisma.user.delete({ where: { id } });
  return NextResponse.json({ message: "User deleted successfully" });
}
