import { afterAll, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { buildScaffoldPlan, writePlan } from "../src/generator";
import { tmpdir } from "node:os";

const ROOT = import.meta.dir.replace("/tests", "");
const CLI_PATH = join(ROOT, "src/index.ts");
const TMP_ROOT = join(tmpdir(), "qwykz-managed-credentials");
const BUN_TMPDIR = join(TMP_ROOT, "bun-tmp");
const RUN_PROVIDER_SMOKE = process.env.QWYKZ_RUN_MANAGED_CREDENTIAL_SMOKE === "1";

const MANAGED_ENV_KEYS = [
  "NEON_DATABASE_URL",
  "NEON_DIRECT_URL",
  "QWYKZ_NEON_DB_URL",
  "QWYKZ_NEON_DIRECT_URL",
  "QWYKZ_UPSTASH_URL",
  "QWYKZ_UPSTASH_TOKEN",
  "QWYKZ_UPSTASH_REDIS_URL",
  "SUPABASE_URL",
  "SUPABASE_ANON_KEY",
  "SUPABASE_DB_URL",
  "SUPABASE_DIRECT_URL",
  "CLERK_PUBLISHABLE_KEY",
  "CLERK_SECRET_KEY",
  "NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY",
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "UPSTASH_REDIS_REST_URL",
  "UPSTASH_REDIS_REST_TOKEN",
  "UPSTASH_REDIS_HOST",
  "UPSTASH_REDIS_PASSWORD",
  "UPSTASH_REDIS_PORT",
] as const;

mkdirSync(BUN_TMPDIR, { recursive: true });

afterAll(() => {
  if (process.env.QWYKZ_KEEP_MANAGED_PROJECTS !== "1") {
    rmSync(TMP_ROOT, { recursive: true, force: true });
  }
});

describe("managed provider credential safety", () => {
  test("generated managed-provider scaffold keeps credentials as env placeholders", async () => {
    const projectName = "managed-env-placeholders";
    rmSync(join(TMP_ROOT, projectName), { recursive: true, force: true });

    await runCommand([
      "bun",
      "run",
      CLI_PATH,
      "--yes",
      "--name",
      projectName,
      "--framework",
      "express",
      "--db",
      "supabase",
      "--auth",
      "clerk",
      "--caching",
      "upstash",
      "--experimental",
    ], TMP_ROOT);

    const envPath = join(TMP_ROOT, projectName, ".env");
    expect(existsSync(envPath)).toBe(true);

    const envContent = readFileSync(envPath, "utf-8");
    expect(envContent).toContain("DATABASE_URL=");
    expect(envContent).toContain("DIRECT_URL=");
    expect(envContent).toContain("CLERK_PUBLISHABLE_KEY=");
    expect(envContent).toContain("CLERK_SECRET_KEY=");
    expect(envContent).toContain("UPSTASH_REDIS_REST_URL=");
    expect(envContent).toContain("UPSTASH_REDIS_REST_TOKEN=");

    for (const key of MANAGED_ENV_KEYS) {
      const value = process.env[key];
      if (value) expect(envContent).not.toContain(value);
    }
  });

  test("legacy helper scripts do not contain committed provider credentials", () => {
    const scriptPaths = [
      "tests/scripts/test-matrix.sh",
      "tests/scripts/test-qwykz.sh",
      "tests/scripts/run-all-maximized.ts",
      "tests/scripts/test-rust-endpoints.sh",
    ];
    const forbiddenPatterns = [
      /sk_(test|live)_[A-Za-z0-9_-]+/,
      /pk_(test|live)_[A-Za-z0-9_-]+/,
      /gQ[A-Za-z0-9_-]{20,}/,
      /eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/,
      /postgresql:\/\/postgres\.[^:\s]+:[^@\s]+@/,
      /https:\/\/(?!your-endpoint\.upstash\.io)[a-z0-9-]+\.upstash\.io/,
    ];

    for (const scriptPath of scriptPaths) {
      const content = readFileSync(join(ROOT, scriptPath), "utf-8");
      for (const pattern of forbiddenPatterns) {
        expect(content, `${scriptPath} contains a hardcoded provider credential`).not.toMatch(pattern);
      }
    }
  });

  test("legacy helper scripts handle Laravel split database and Predis env keys", () => {
    const scriptPaths = [
      "tests/scripts/test-matrix.sh",
      "tests/scripts/test-qwykz.sh",
    ];

    for (const scriptPath of scriptPaths) {
      const content = readFileSync(join(ROOT, scriptPath), "utf-8");
      expect(content).toContain("pg_url_field");
      expect(content).toContain("sed_escape");
      expect(content).toContain("DB_CONNECTION=pgsql");
      expect(content).toContain('DB_HOST=$(sed_escape "$(pg_url_field host)")');
      expect(content).toContain('DB_PORT=$(sed_escape "$(pg_url_field port)")');
      expect(content).toContain('DB_DATABASE=$(sed_escape "$(pg_url_field database)")');
      expect(content).toContain('DB_USERNAME=$(sed_escape "$(pg_url_field username)")');
      expect(content).toContain('DB_PASSWORD=$(sed_escape "$(pg_url_field password)")');
      expect(content).toContain("REDIS_CLIENT=predis");
      expect(content).toContain("UPSTASH_REDIS_HOST");
      expect(content).toContain("UPSTASH_REDIS_PASSWORD");
      expect(content).toContain("UPSTASH_REDIS_PORT");
    }
  });
});

describe("managed provider credential smoke tests", () => {
  providerTest("Supabase URL and anon key can reach Auth settings", ["SUPABASE_URL", "SUPABASE_ANON_KEY"], async () => {
    const supabaseUrl = trimSlash(requiredEnv("SUPABASE_URL"));
    const anonKey = requiredEnv("SUPABASE_ANON_KEY");
    const response = await fetch(`${supabaseUrl}/auth/v1/settings`, {
      headers: {
        apikey: anonKey,
        authorization: `Bearer ${anonKey}`,
      },
    });
    await expectOk(response, "Supabase Auth settings request failed");
  });

  providerTest("Clerk secret key can reach the users API", ["CLERK_SECRET_KEY"], async () => {
    const response = await fetch("https://api.clerk.com/v1/users?limit=1", {
      headers: {
        authorization: `Bearer ${requiredEnv("CLERK_SECRET_KEY")}`,
      },
    });
    await expectOk(response, "Clerk users request failed");
  });

  providerTest("Neon generated Prisma schema pushes to an isolated live schema", ["NEON_DATABASE_URL", "NEON_DIRECT_URL"], async () => {
    const name = `neon-smoke-${randomUUID()}`;
    const schema = name.replaceAll("-", "_");
    const pooled = new URL(requiredEnv("NEON_DATABASE_URL"));
    const direct = new URL(requiredEnv("NEON_DIRECT_URL"));
    pooled.searchParams.set("schema", schema);
    direct.searchParams.set("schema", schema);
    await writePlan(await buildScaffoldPlan({
      projectName: name, framework: "express", dbTarget: "neon", authTarget: "local", cachingTarget: "none",
      extraPackages: [], neonDbUrl: pooled.toString(), neonDirectUrl: direct.toString(),
    }), TMP_ROOT);
    const project = join(TMP_ROOT, name);
    await runCommand(["bun", "install"], project);
    try {
      await runCommand(["bun", "run", "db:push"], project);
      await runCommand(["bun", "-e", `
        import { Client } from "pg";
        for (const connectionString of [process.env.DATABASE_URL, process.env.DIRECT_URL]) {
          const client = new Client({ connectionString });
          await client.connect();
          try {
            const { rows } = await client.query("select 1 from information_schema.tables where table_schema = $1 and table_name = 'User'", [${JSON.stringify(schema)}]);
            if (rows.length !== 1) throw new Error("Generated User table missing");
          } finally { await client.end(); }
        }
      `], project);
    } finally {
      await runCommand(["bun", "-e", `
        import { Client } from "pg";
        const client = new Client({ connectionString: process.env.DIRECT_URL });
        await client.connect();
        try { await client.query('DROP SCHEMA IF EXISTS "${schema}" CASCADE'); } finally { await client.end(); }
      `], project);
    }
  });

  providerTest("Generated Next.js cache route uses live Upstash credentials", ["UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN"], async () => {
    const name = `upstash-smoke-${randomUUID()}`;
    await writePlan(await buildScaffoldPlan({
      projectName: name, framework: "nextjs", dbTarget: "local", authTarget: "local", cachingTarget: "upstash",
      extraPackages: [], upstashUrl: requiredEnv("UPSTASH_REDIS_REST_URL"), upstashToken: requiredEnv("UPSTASH_REDIS_REST_TOKEN"),
    }), TMP_ROOT);
    const project = join(TMP_ROOT, name);
    await runCommand(["bun", "install"], project);
    await runCommand(["bun", "-e", `
      import { GET } from "./app/api/cache/route";
      const response = await GET();
      if (response.status !== 200 || (await response.json()).status !== "ok") throw new Error("Cache probe failed");
    `], project);
  });

  providerTest("Upstash Redis REST credentials can set, get, and delete a smoke key", [
    "UPSTASH_REDIS_REST_URL",
    "UPSTASH_REDIS_REST_TOKEN",
  ], async () => {
    const baseUrl = trimSlash(requiredEnv("UPSTASH_REDIS_REST_URL"));
    const token = requiredEnv("UPSTASH_REDIS_REST_TOKEN");
    const key = `qwykz:managed-smoke:${Date.now()}:${Math.random().toString(16).slice(2)}`;
    const value = `ok-${Date.now()}`;
    const headers = { authorization: `Bearer ${token}` };

    try {
      await expectOk(await fetch(`${baseUrl}/set/${encodeURIComponent(key)}/${encodeURIComponent(value)}`, { method: "POST", headers }), "Upstash SET failed");
      const getResponse = await fetch(`${baseUrl}/get/${encodeURIComponent(key)}`, { headers });
      await expectOk(getResponse, "Upstash GET failed");
      const body = await getResponse.json() as { result?: string };
      expect(body.result).toBe(value);
    } finally {
      await fetch(`${baseUrl}/del/${encodeURIComponent(key)}`, { method: "POST", headers }).catch(() => {});
    }
  });
});

function providerTest(name: string, requiredKeys: string[], fn: () => Promise<void>) {
  const missing = requiredKeys.filter((key) => !process.env[key]);
  const runner = RUN_PROVIDER_SMOKE && missing.length === 0 ? test : test.skip;
  const reason = !RUN_PROVIDER_SMOKE
    ? "set QWYKZ_RUN_MANAGED_CREDENTIAL_SMOKE=1"
    : missing.length > 0
      ? `missing env: ${missing.join(", ")}`
      : "";

  runner(reason ? `${name} (${reason})` : name, fn, 180_000);
}

async function runCommand(command: string[], cwd: string) {
  const proc = Bun.spawn({
    cmd: command,
    cwd,
    stdout: "pipe",
    stderr: "pipe",
    stdin: "ignore",
    env: childEnv(),
  });
  const [stdout, stderr, code] = await Promise.all([
    proc.stdout ? new Response(proc.stdout).text() : "",
    proc.stderr ? new Response(proc.stderr).text() : "",
    proc.exited,
  ]);
  if (code !== 0) {
    throw new Error(redact(`Command failed (${code}): ${command.join(" ")}\n${stderr}\n${stdout}`));
  }
}

function childEnv() {
  const env: Record<string, string | undefined> = { ...process.env, BUN_TMPDIR, NO_COLOR: "1" };
  delete env.DATABASE_URL;
  delete env.DIRECT_URL;
  for (const key of MANAGED_ENV_KEYS) {
    delete (env as any)[key];
  }
  return env;
}

function requiredEnv(key: string) {
  const value = process.env[key];
  if (!value) throw new Error(`Missing required env var: ${key}`);
  return value;
}

function trimSlash(value: string) {
  return value.replace(/\/+$/, "");
}

async function expectOk(response: Response, message: string) {
  if (response.ok) return;
  const body = await response.text().catch(() => "");
  throw new Error(redact(`${message}: HTTP ${response.status} ${body.slice(0, 500)}`));
}

function redact(message: string) {
  let redacted = message;
  for (const key of MANAGED_ENV_KEYS) {
    const value = process.env[key];
    if (value) {
      redacted = redacted.split(value).join(`[redacted:${key}]`);
      if (key.includes("URL")) {
        try {
          const password = new URL(value).password;
          if (password) redacted = redacted.split(password).join("[redacted:password]");
        } catch { /* Not a connection URL. */ }
      }
    }
  }
  return redacted;
}
