import { NextResponse } from "next/server";
import { isResponse, requireAdmin } from "@/lib/admin";
import { mutateAdminUser } from "@/lib/admin-users";

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const actor = await requireAdmin(request);
  if (isResponse(actor)) return actor;

  const { id } = await context.params;
  const result = await mutateAdminUser(actor.id, id, null);
  return NextResponse.json(result.body, { status: result.status });
}
