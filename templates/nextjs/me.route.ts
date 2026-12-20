import { NextResponse } from "next/server";
import { verifiedSubject } from "@/lib/identity";

export async function GET(request: Request) {
  const id = await verifiedSubject(request);
  if (!id) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  return NextResponse.json({ id });
}
