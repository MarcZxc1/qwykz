import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { verifiedSubject } from "@/lib/identity";

export async function requireAdmin(request: Request): Promise<{ id: string } | NextResponse> {
  const subject = await verifiedSubject(request);
  if (!subject) return NextResponse.json({ error: "Authentication required" }, { status: 401 });

  const user = await prisma.user.findUnique({ where: { id: subject }, select: { id: true, role: true } });
  if (user?.role !== "ADMIN") return NextResponse.json({ error: "Administrator access is required" }, { status: 403 });
  return { id: user.id };
}

export function isResponse(value: { id: string } | NextResponse): value is NextResponse {
  return value instanceof NextResponse;
}
