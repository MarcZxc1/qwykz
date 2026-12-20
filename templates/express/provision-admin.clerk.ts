import { prisma } from "../src/lib/prisma";

const clerkSecretKey = (process.env.CLERK_SECRET_KEY ?? "").trim();
const email = (process.env.QWYKZ_ADMIN_EMAIL ?? process.env.ADMIN_EMAIL ?? "").trim().toLowerCase();
const password = process.env.QWYKZ_ADMIN_PASSWORD ?? process.env.ADMIN_PASSWORD ?? "";

if (!clerkSecretKey || clerkSecretKey === "YOUR_CLERK_SECRET_KEY") {
  console.error("Set a valid CLERK_SECRET_KEY in .env before provisioning a Clerk admin.");
  process.exit(2);
}

if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
  console.error("Set QWYKZ_ADMIN_EMAIL (or ADMIN_EMAIL) to a valid email address.");
  process.exit(2);
}

if (password.length < 8) {
  console.error("Set QWYKZ_ADMIN_PASSWORD (or ADMIN_PASSWORD) to at least 8 characters.");
  process.exit(2);
}

const clerkHeaders = {
  Authorization: `Bearer ${clerkSecretKey}`,
  "Content-Type": "application/json",
};

async function parseClerkError(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as {
      errors?: Array<{ long_message?: string; message?: string }>;
      message?: string;
    };
    const first = body.errors?.[0];
    return first?.long_message || first?.message || body.message || `HTTP ${response.status}`;
  } catch {
    return `HTTP ${response.status}`;
  }
}

try {
  let userId: string | undefined;

  const lookupResponse = await fetch(
    `https://api.clerk.com/v1/users?email_address=${encodeURIComponent(email)}`,
    { headers: clerkHeaders },
  );
  if (!lookupResponse.ok) {
    throw new Error(`Clerk user lookup failed: ${await parseClerkError(lookupResponse)}`);
  }
  const lookupData = (await lookupResponse.json()) as
    | Array<{ id?: string }>
    | { data?: Array<{ id?: string }> };
  const existingUsers = Array.isArray(lookupData) ? lookupData : lookupData.data ?? [];
  const existingUserId = existingUsers[0]?.id;

  if (existingUserId) {
    const patchResponse = await fetch(
      `https://api.clerk.com/v1/users/${encodeURIComponent(existingUserId)}/metadata`,
      {
        method: "PATCH",
        headers: clerkHeaders,
        body: JSON.stringify({ public_metadata: { role: "admin" } }),
      },
    );
    if (!patchResponse.ok) {
      throw new Error(`Clerk metadata update failed: ${await parseClerkError(patchResponse)}`);
    }
    userId = existingUserId;
  } else {
    const createResponse = await fetch("https://api.clerk.com/v1/users", {
      method: "POST",
      headers: clerkHeaders,
      body: JSON.stringify({
        email_address: [email],
        password,
        public_metadata: { role: "admin" },
      }),
    });
    if (!createResponse.ok) {
      throw new Error(`Clerk user creation failed: ${await parseClerkError(createResponse)}`);
    }
    const created = (await createResponse.json()) as { id?: string };
    if (!created.id) {
      throw new Error("Clerk did not return a user ID after creating the admin user.");
    }
    userId = created.id;
  }

  await prisma.user.upsert({
    where: { id: userId },
    update: { email, role: "ADMIN" },
    create: { id: userId, email, name: "Admin", role: "ADMIN" },
  });

  console.log(`Clerk administrator account provisioned for ${email} (id: ${userId})`);
} finally {
  await prisma.$disconnect();
}
