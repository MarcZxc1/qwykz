import bcrypt from "bcryptjs";
import { prisma } from "../lib/prisma";

const email = (process.env.QWYKZ_ADMIN_EMAIL ?? process.env.ADMIN_EMAIL ?? "").trim().toLowerCase();
const password = process.env.QWYKZ_ADMIN_PASSWORD ?? process.env.ADMIN_PASSWORD ?? "";

if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
  console.error("Set QWYKZ_ADMIN_EMAIL (or ADMIN_EMAIL) to a valid email address.");
  process.exit(2);
}

if (password.length < 8) {
  console.error("Set QWYKZ_ADMIN_PASSWORD (or ADMIN_PASSWORD) to at least 8 characters.");
  process.exit(2);
}

try {
  const hashedPassword = await bcrypt.hash(password, 10);
  await prisma.user.upsert({
    where: { email },
    update: { password: hashedPassword, role: "ADMIN" },
    create: { email, name: "Admin", password: hashedPassword, role: "ADMIN" },
  });
  console.log(`Administrator account provisioned for ${email}`);
} finally {
  await prisma.$disconnect();
}
