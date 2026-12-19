import { prisma } from "../src/lib/prisma";

const id = process.argv[2]?.trim();
const email = process.argv[3]?.trim().toLowerCase();

if (process.argv.length !== 4 || !id || !email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
  console.error("Usage: bun run admin:enroll <provider-user-id> <email>");
  process.exitCode = 2;
} else {
  try {
    await prisma.user.create({ data: { id, email, role: "USER" } });
    console.log("Provider user enrolled with the USER role.");
  } catch (error) {
    console.error("Could not enroll the provider user:", error instanceof Error ? error.message : error);
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}
