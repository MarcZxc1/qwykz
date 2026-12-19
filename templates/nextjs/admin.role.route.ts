import { NextResponse } from "next/server";
import { z } from "zod";
import { isResponse, requireAdmin } from "@/lib/admin";
import { mutateAdminUser } from "@/lib/admin-users";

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
  const result = await mutateAdminUser(actor.id, id, parsed.data.role);
  return NextResponse.json(result.body, { status: result.status });
}
