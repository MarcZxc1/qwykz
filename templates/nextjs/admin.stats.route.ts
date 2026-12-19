import { NextResponse } from "next/server";
import { isResponse, requireAdmin } from "@/lib/admin";
import { prisma } from "@/lib/prisma";

export async function GET(request: Request) {
  const actor = await requireAdmin(request);
  if (isResponse(actor)) return actor;

  const [total, admin, user] = await Promise.all([
    prisma.user.count(),
    prisma.user.count({ where: { role: "ADMIN" } }),
    prisma.user.count({ where: { role: "USER" } }),
  ]);
  return NextResponse.json({ users: { total, admin, user } });
}
