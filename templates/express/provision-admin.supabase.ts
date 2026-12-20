import { createClient } from "@supabase/supabase-js";
import { prisma } from "../src/lib/prisma";

const supabaseUrl = (process.env.SUPABASE_URL ?? "").trim();
const supabaseAnonKey = (process.env.SUPABASE_ANON_KEY ?? "").trim();
const email = (process.env.QWYKZ_ADMIN_EMAIL ?? process.env.ADMIN_EMAIL ?? "").trim().toLowerCase();
const password = process.env.QWYKZ_ADMIN_PASSWORD ?? process.env.ADMIN_PASSWORD ?? "";

if (
  !supabaseUrl ||
  !supabaseAnonKey ||
  supabaseUrl.includes("your-project.supabase.co") ||
  supabaseAnonKey === "your-anon-key"
) {
  console.error("Set valid SUPABASE_URL and SUPABASE_ANON_KEY in .env before provisioning a Supabase admin.");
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

const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

try {
  // Check PostgreSQL first so re-running admin:provision does not trigger Supabase's signup cooldown.
  const existingRecord = await prisma.user.findUnique({ where: { email } });
  if (existingRecord) {
    if (existingRecord.role !== "ADMIN") {
      await prisma.user.update({
        where: { id: existingRecord.id },
        data: { role: "ADMIN" },
      });
    }
    console.log(`Supabase administrator account already provisioned for ${email} (id: ${existingRecord.id})`);
  } else {
    let userId: string | undefined;
    let needsEmailConfirmation = false;

    const signInResult = await supabase.auth.signInWithPassword({ email, password });
    if (!signInResult.error && signInResult.data.user?.id) {
      userId = signInResult.data.user.id;
    } else if (/email not confirmed/i.test(signInResult.error?.message ?? "")) {
      throw new Error(
        `User ${email} already exists in Supabase Auth with an unconfirmed email. Confirm the email in Supabase Auth and retry, or run: bun run admin:enroll <user-id> ${email} && bun run admin:promote ${email}`,
      );
    } else {
      const signUpResult = await supabase.auth.signUp({
        email,
        password,
        options: { data: { name: "Admin" } },
      });

      if (!signUpResult.error && signUpResult.data.user?.id) {
        // Supabase returns empty identities when email confirmation is enabled and the account already exists.
        const identities = signUpResult.data.user.identities;
        if (Array.isArray(identities) && identities.length === 0) {
          throw new Error(
            `User ${email} already exists in Supabase Auth (with an unconfirmed email or different password). Confirm the email or check credentials, then retry.`,
          );
        }
        userId = signUpResult.data.user.id;
        needsEmailConfirmation = !signUpResult.data.session;
      } else {
        const errorMessage =
          signUpResult.error?.message ||
          signInResult.error?.message ||
          "Could not create or authenticate admin user in Supabase Auth.";
        if (/rate limit/i.test(errorMessage)) {
          throw new Error(
            `${errorMessage}. Supabase's built-in email limit was reached. Create/confirm the user in Supabase Dashboard (or disable Confirm Email), then run: bun run admin:enroll <user-id> ${email} && bun run admin:promote ${email}`,
          );
        }
        throw new Error(errorMessage);
      }
    }

    await prisma.user.upsert({
      where: { id: userId },
      update: { email, role: "ADMIN" },
      create: { id: userId, email, name: "Admin", role: "ADMIN" },
    });

    console.log(`Supabase administrator account provisioned for ${email} (id: ${userId})`);
    if (needsEmailConfirmation) {
      console.log("Note: Confirm this user's email in Supabase Auth (or disable email confirmation for dev) before signing in.");
    }
  }
} finally {
  await prisma.$disconnect();
}
