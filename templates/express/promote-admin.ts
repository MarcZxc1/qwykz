import { prisma } from "../src/lib/prisma";

const email = process.argv[2]?.trim().toLowerCase();
if (!email) {
  console.error("Usage: bun run admin:promote <email>");
  process.exitCode = 1;
} else {
  try {
    const result = await prisma.user.updateMany({
      where: { email },
      data: { role: "ADMIN" },
    });
    if (result.count === 0) {
      console.error(`No user found with email ${email}`);
      process.exitCode = 1;
    } else {
      console.log(`Administrator access granted to ${email}`);
    }
  } finally {
    await prisma.$disconnect();
  }
}
