import { prisma } from "./prisma";

function failure(status: 400 | 403 | 404 | 409, error: string) {
  return { status, body: { error } };
}

// A null role means deletion. Check authorization and the last-admin invariant
// after acquiring a lock that all writes to this table must respect.
export async function mutateAdminUser(actorId: string, id: string, role: "USER" | "ADMIN" | null) {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`LOCK TABLE "User" IN SHARE ROW EXCLUSIVE MODE`;
    const actor = await tx.user.findUnique({ where: { id: actorId }, select: { role: true } });
    if (actor?.role !== "ADMIN") return failure(403, "Administrator access is required.");
    if (actorId === id && role !== "ADMIN") {
      return failure(400, role === null ? "Cannot delete your own account." : "Cannot demote your own account.");
    }

    const target = await tx.user.findUnique({ where: { id }, select: { role: true } });
    if (!target) return failure(404, "User not found.");
    if (target.role === "ADMIN" && role !== "ADMIN" &&
        await tx.user.count({ where: { role: "ADMIN" } }) <= 1) {
      return failure(409, role === null ? "Cannot delete the last administrator." : "Cannot demote the last administrator.");
    }

    if (role === null) {
      await tx.user.delete({ where: { id } });
      return { status: 200 as const, body: { message: "User deleted successfully" } };
    }

    const user = await tx.user.update({
      where: { id },
      data: { role },
      select: { id: true, email: true, role: true },
    });
    return { status: 200 as const, body: { user } };
  }, { isolationLevel: "ReadCommitted" });
}
