import { NextResponse } from "next/server";
import { isResponse, requireAdmin } from "@/lib/admin";
import { createAdminUser } from "@/lib/admin-create-user";
import { prisma } from "@/lib/prisma";

export async function GET(request: Request) {
  const actor = await requireAdmin(request);
  if (isResponse(actor)) return actor;

  const users = await prisma.user.findMany({
    select: { id: true, email: true, name: true, role: true, createdAt: true },
    orderBy: { createdAt: "desc" },
  });
  return NextResponse.json({ users });
}

export async function POST(request: Request) {
  const actor = await requireAdmin(request);
  if (isResponse(actor)) return actor;

  const body = await request.json().catch(() => null);
  const result = await createAdminUser(actor.id, body);
  return NextResponse.json(result.body, { status: result.status });
}
