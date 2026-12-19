import { verify } from "jsonwebtoken";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function requireAdmin(request: Request): Promise<{ id: string } | NextResponse> {
  const secret = process.env.JWT_SECRET;
  const token = request.headers.get("authorization")?.replace(/^Bearer\s+/, "");
  if (!secret || !token || token === request.headers.get("authorization")) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  let subject: string;
  try {
    const claims = verify(token, secret);
    if (typeof claims === "string" || typeof claims.sub !== "string") {
      return NextResponse.json({ error: "Invalid token" }, { status: 401 });
    }
    subject = claims.sub;
  } catch {
    return NextResponse.json({ error: "Invalid or expired token" }, { status: 401 });
  }

  const user = await prisma.user.findUnique({ where: { id: subject }, select: { id: true, role: true } });
  if (!user) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  if (user.role !== "ADMIN") return NextResponse.json({ error: "Administrator access is required" }, { status: 403 });
  return { id: user.id };
}

export function isResponse(value: { id: string } | NextResponse): value is NextResponse {
  return value instanceof NextResponse;
}
