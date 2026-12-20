import { test, expect, afterEach, beforeEach, describe } from "bun:test";
import { join } from "node:path";
import { mkdirSync, rmSync, existsSync } from "node:fs";

const CLI_PATH = join(import.meta.dirname!, "..", "src", "index.ts");
const TMP_BASE = join(import.meta.dirname!, "..", ".test-tmp");
const BUN_TMPDIR = join(TMP_BASE, "bun-tmp");

mkdirSync(BUN_TMPDIR, { recursive: true });
process.env.BUN_TMPDIR = BUN_TMPDIR;

let testDir: string;
let testCounter = 0;

beforeEach(() => {
  testCounter++;
  testDir = join(TMP_BASE, `run-${testCounter}-${Date.now()}`);
  mkdirSync(testDir, { recursive: true });
});

afterEach(() => {
  // Clean up temp directory even on failure
  try {
    if (existsSync(testDir)) {
      rmSync(testDir, { recursive: true, force: true });
    }
  } catch {
    // Best-effort cleanup
  }
});

describe("qwykz CLI integration", () => {
  test("generates project with default options via --yes", async () => {
    const projectName = "test-app";

    const proc = Bun.spawn({
      cmd: ["bun", "run", CLI_PATH, "--yes", "--name", projectName],
      cwd: testDir,
      stdout: "pipe",
      stderr: "pipe",
      env: { ...process.env, NO_COLOR: "1" },
    });

    const exitCode = await proc.exited;
    expect(exitCode).toBe(0);

    const projectDir = join(testDir, projectName);

    // Assert core files were created
    expect(existsSync(join(projectDir, "package.json"))).toBe(true);
    expect(existsSync(join(projectDir, "src/index.ts"))).toBe(true);
    expect(existsSync(join(projectDir, "tsconfig.json"))).toBe(true);
    expect(existsSync(join(projectDir, "prisma/schema.prisma"))).toBe(true);
    expect(existsSync(join(projectDir, ".env"))).toBe(true);
    expect(existsSync(join(projectDir, "src/lib/prisma.ts"))).toBe(true);
    expect(existsSync(join(projectDir, "src/middlewares/error.middleware.ts"))).toBe(true);
    expect(existsSync(join(projectDir, "src/routes/health.routes.ts"))).toBe(true);
    expect(existsSync(join(projectDir, "src/routes/user.routes.ts"))).toBe(true);
    expect(existsSync(join(projectDir, "src/controllers/user.controller.ts"))).toBe(true);
    expect(existsSync(join(projectDir, "src/services/user.service.ts"))).toBe(true);

    // Assert package.json contains the correct project name
    const pkgJson = JSON.parse(await Bun.file(join(projectDir, "package.json")).text());
    expect(pkgJson.name).toBe(projectName);
  });

  test("generates project with custom name", async () => {
    const projectName = "my-cool-api";

    const proc = Bun.spawn({
      cmd: ["bun", "run", CLI_PATH, "--yes", "--name", projectName],
      cwd: testDir,
      stdout: "pipe",
      stderr: "pipe",
      env: { ...process.env, NO_COLOR: "1" },
    });

    const exitCode = await proc.exited;
    expect(exitCode).toBe(0);

    const projectDir = join(testDir, projectName);
    const pkgJson = JSON.parse(await Bun.file(join(projectDir, "package.json")).text());
    expect(pkgJson.name).toBe(projectName);
  });

  test("generates docker-compose.yml when --db docker is specified", async () => {
    const projectName = "docker-app";

    const proc = Bun.spawn({
      cmd: ["bun", "run", CLI_PATH, "--yes", "--name", projectName, "--db", "docker"],
      cwd: testDir,
      stdout: "pipe",
      stderr: "pipe",
      env: { ...process.env, NO_COLOR: "1" },
    });

    const exitCode = await proc.exited;
    expect(exitCode).toBe(0);

    const projectDir = join(testDir, projectName);
    expect(existsSync(join(projectDir, "docker-compose.yml"))).toBe(true);
    expect(existsSync(join(projectDir, "src/lib/wait-for-postgres.ts"))).toBe(true);

    // Verify docker-compose content has the project name injected
    const dockerContent = await Bun.file(join(projectDir, "docker-compose.yml")).text();
    expect(dockerContent).toContain(projectName);
    expect(dockerContent).not.toContain("{{");
    expect(dockerContent).toContain("mem_limit: 512m");
    expect(dockerContent).toContain("max_connections=50");
    expect(dockerContent).toContain('max-size: "10m"');
    expect(dockerContent).toContain('io.qwykz.managed: "true"');
  });

  test("generates a bounded ephemeral Docker Redis cache", async () => {
    const projectName = "docker-cache-app";

    const proc = Bun.spawn({
      cmd: [
        "bun", "run", CLI_PATH,
        "--yes", "--name", projectName,
        "--db", "local", "--caching", "docker",
      ],
      cwd: testDir,
      stdout: "pipe",
      stderr: "pipe",
      env: { ...process.env, NO_COLOR: "1" },
    });

    const exitCode = await proc.exited;
    expect(exitCode).toBe(0);

    const dockerContent = await Bun.file(
      join(testDir, projectName, "docker-compose.yml"),
    ).text();
    expect(dockerContent).toContain("mem_limit: 128m");
    expect(dockerContent).toContain("- 96mb");
    expect(dockerContent).toContain("- allkeys-lru");
    expect(dockerContent).toContain('- "no"');
    expect(dockerContent).not.toContain("redis_data:/data");
    expect(dockerContent).not.toContain("volumes:\n");
  });

  test("includes zod in controller when --zod is specified", async () => {
    const projectName = "zod-app";

    const proc = Bun.spawn({
      cmd: ["bun", "run", CLI_PATH, "--yes", "--name", projectName, "--zod"],
      cwd: testDir,
      stdout: "pipe",
      stderr: "pipe",
      env: { ...process.env, NO_COLOR: "1" },
    });

    const exitCode = await proc.exited;
    expect(exitCode).toBe(0);

    const projectDir = join(testDir, projectName);
    const controller = await Bun.file(join(projectDir, "src/controllers/user.controller.ts")).text();
    expect(controller).toContain('from "zod"');

    const pkgJson = JSON.parse(await Bun.file(join(projectDir, "package.json")).text());
    expect(pkgJson.dependencies.zod).toBeDefined();
  });

  test("includes helmet and cors imports when flags are specified", async () => {
    const projectName = "full-app";

    const proc = Bun.spawn({
      cmd: [
        "bun", "run", CLI_PATH,
        "--yes", "--name", projectName,
        "--helmet", "--cors",
      ],
      cwd: testDir,
      stdout: "pipe",
      stderr: "pipe",
      env: { ...process.env, NO_COLOR: "1" },
    });

    const exitCode = await proc.exited;
    expect(exitCode).toBe(0);

    const projectDir = join(testDir, projectName);
    const serverSource = await Bun.file(join(projectDir, "src/index.ts")).text();
    expect(serverSource).toContain('import helmet from "helmet"');
    expect(serverSource).toContain('import cors from "cors"');
    expect(serverSource).toContain("app.use(helmet())");
    expect(serverSource).toContain("app.use(cors(");
    expect(serverSource).not.toContain("{{");
  });

  test("supabase variant uses correct prisma client", async () => {
    const projectName = "supa-app";

    const proc = Bun.spawn({
      cmd: ["bun", "run", CLI_PATH, "--yes", "--name", projectName, "--db", "supabase"],
      cwd: testDir,
      stdout: "pipe",
      stderr: "pipe",
      env: { ...process.env, NO_COLOR: "1" },
    });

    const exitCode = await proc.exited;
    expect(exitCode).toBe(0);

    const projectDir = join(testDir, projectName);
    const prismaClient = await Bun.file(join(projectDir, "src/lib/prisma.ts")).text();
    expect(prismaClient).toContain('throw new Error("DATABASE_URL is not defined');
    expect(prismaClient).not.toContain("DB URL DETECTED");
    expect(prismaClient).not.toContain("console.log");

    // Supabase should NOT have docker-compose
    expect(existsSync(join(projectDir, "docker-compose.yml"))).toBe(false);
  });

  test("generates Next.js app without external create-next-app bootstrap", async () => {
    const projectName = "next-local";

    const proc = Bun.spawn({
      cmd: ["bun", "run", CLI_PATH, "--yes", "--name", projectName, "--framework", "nextjs", "--db", "local", "--auth", "local"],
      cwd: testDir,
      stdout: "pipe",
      stderr: "pipe",
      env: { ...process.env, NO_COLOR: "1" },
    });

    const exitCode = await proc.exited;
    expect(exitCode).toBe(0);

    const projectDir = join(testDir, projectName);
    expect(existsSync(join(projectDir, "package.json"))).toBe(true);
    expect(existsSync(join(projectDir, "app", "layout.tsx"))).toBe(true);
    expect(existsSync(join(projectDir, "app", "api", "auth", "register", "route.ts"))).toBe(true);
    const pkgJson = JSON.parse(await Bun.file(join(projectDir, "package.json")).text());
    expect(pkgJson.dependencies.next).toBeDefined();
    expect(pkgJson.scripts.dev).toBe("next dev");
  });

  test("generates auth module files with correct content", async () => {
    const projectName = "auth-app";

    const proc = Bun.spawn({
      cmd: ["bun", "run", CLI_PATH, "--yes", "--name", projectName],
      cwd: testDir,
      stdout: "pipe",
      stderr: "pipe",
      env: { ...process.env, NO_COLOR: "1" },
    });

    const exitCode = await proc.exited;
    expect(exitCode).toBe(0);

    const projectDir = join(testDir, projectName);

    // Auth files exist
    expect(existsSync(join(projectDir, "src/controllers/auth.controller.ts"))).toBe(true);
    expect(existsSync(join(projectDir, "src/middlewares/auth.middleware.ts"))).toBe(true);
    expect(existsSync(join(projectDir, "src/routes/auth.routes.ts"))).toBe(true);

    // Auth controller uses argon2 and JWT
    const authController = await Bun.file(join(projectDir, "src/controllers/auth.controller.ts")).text();
    expect(authController).toContain('from "argon2"');
    expect(authController).toContain('from "jsonwebtoken"');
    expect(authController).toContain("JWT_SECRET");
    expect(authController).toContain('expiresIn: "15m"');

    // Auth middleware verifies Bearer token
    const authMiddleware = await Bun.file(join(projectDir, "src/middlewares/auth.middleware.ts")).text();
    expect(authMiddleware).toContain("Bearer ");
    expect(authMiddleware).toContain("JWT_SECRET");

    // Server has auth routes mounted
    const serverSource = await Bun.file(join(projectDir, "src/index.ts")).text();
    expect(serverSource).toContain('"/api/auth"');

    // .env has JWT_SECRET
    const envContent = await Bun.file(join(projectDir, ".env")).text();
    expect(envContent).toContain("JWT_SECRET");

    // Prisma schema has password field
    const schema = await Bun.file(join(projectDir, "prisma/schema.prisma")).text();
    expect(schema).toContain("password");

    // package.json has auth deps
    const pkgJson = JSON.parse(await Bun.file(join(projectDir, "package.json")).text());
    expect(pkgJson.dependencies.argon2).toBeDefined();
    expect(pkgJson.dependencies.jsonwebtoken).toBeDefined();
    expect(pkgJson.devDependencies["@types/jsonwebtoken"]).toBeDefined();
    expect(pkgJson.devDependencies.effect).toBeUndefined();
    const userService = await Bun.file(join(projectDir, "src/services/user.service.ts")).text();
    expect(userService).toContain("select: publicUserSelect");
  });

  test("installs only the dependencies required by Clerk Node auth", async () => {
    const projectName = "clerk-api";

    const proc = Bun.spawn({
      cmd: ["bun", "run", CLI_PATH, "--yes", "--name", projectName, "--auth", "clerk"],
      cwd: testDir,
      stdout: "pipe",
      stderr: "pipe",
      env: { ...process.env, NO_COLOR: "1" },
    });

    expect(await proc.exited).toBe(0);

    const pkgJson = JSON.parse(await Bun.file(join(testDir, projectName, "package.json")).text());
    expect(pkgJson.dependencies["@clerk/express"]).toBeDefined();
    expect(pkgJson.dependencies["@clerk/clerk-sdk-node"]).toBeUndefined();
    expect(pkgJson.dependencies["@clerk/backend"]).toBeUndefined();
    expect(pkgJson.dependencies.zod).toBeUndefined();
    expect(pkgJson.dependencies.argon2).toBeUndefined();
    expect(pkgJson.dependencies.jsonwebtoken).toBeUndefined();
  });

  test("uses Hono-specific dependencies for Clerk auth", async () => {
    const projectName = "clerk-hono";

    const proc = Bun.spawn({
      cmd: ["bun", "run", CLI_PATH, "--yes", "--name", projectName, "--framework", "hono", "--auth", "clerk"],
      cwd: testDir,
      stdout: "pipe",
      stderr: "pipe",
      env: { ...process.env, NO_COLOR: "1" },
    });

    expect(await proc.exited).toBe(0);

    const pkgJson = JSON.parse(await Bun.file(join(testDir, projectName, "package.json")).text());
    expect(pkgJson.dependencies["@clerk/backend"]).toBeDefined();
    expect(pkgJson.dependencies["@clerk/clerk-sdk-node"]).toBeUndefined();
    expect(pkgJson.dependencies["@clerk/express"]).toBeUndefined();
    expect(pkgJson.devDependencies["@prisma/config"]).toBeDefined();
  });

  test("uses backend-appropriate scripts in a fullstack monorepo", async () => {
    const projectName = "python-monorepo";

    const proc = Bun.spawn({
      cmd: [
        "bun", "run", CLI_PATH,
        "--yes", "--name", projectName,
        "--framework", "monorepo",
        "--frontend", "react",
        "--backend", "python",
      ],
      cwd: testDir,
      stdout: "pipe",
      stderr: "pipe",
      env: { ...process.env, NO_COLOR: "1" },
    });

    expect(await proc.exited).toBe(0);

    const rootPackage = JSON.parse(await Bun.file(join(testDir, projectName, "package.json")).text());
    expect(rootPackage.scripts.dev).toContain("venv/bin/uvicorn app.main:app --reload");
    expect(rootPackage.devDependencies.concurrently).toBeDefined();
    expect(rootPackage.scripts["db:generate"]).toBeUndefined();
    expect(rootPackage.scripts["db:push"]).toBeUndefined();
    expect(rootPackage.scripts["db:studio"]).toBeUndefined();

    const backendEnv = await Bun.file(join(testDir, projectName, "backend", ".env")).text();
    expect(backendEnv).toContain("python-monorepo-backend");
  });

  test("pins matching stable Prisma 7 packages", async () => {
    const projectName = "prisma7-version-guard";

    const proc = Bun.spawn({
      cmd: [
        "bun", "run", CLI_PATH,
        "--yes", "--name", projectName,
        "--framework", "express",
      ],
      cwd: testDir,
      stdout: "pipe",
      stderr: "pipe",
      env: { ...process.env, NO_COLOR: "1" },
    });

    expect(await proc.exited).toBe(0);

    const pkgJson = JSON.parse(await Bun.file(join(testDir, projectName, "package.json")).text());
    const prismaVersion = pkgJson.devDependencies.prisma;
    expect(prismaVersion).toMatch(/^7\.\d+\.\d+$/);
    expect(pkgJson.dependencies["@prisma/client"]).toBe(prismaVersion);
    expect(pkgJson.devDependencies["@prisma/config"]).toBe(prismaVersion);
    expect(pkgJson.dependencies["@prisma/adapter-pg"]).toBe(prismaVersion);
    expect(pkgJson.overrides?.effect).toBe("3.22.5");
  });

  test("pins transitive effect override on Next.js and Prisma monorepo roots", async () => {
    const nextProc = Bun.spawn({
      cmd: [
        "bun", "run", CLI_PATH,
        "--yes", "--name", "prisma-next-override",
        "--framework", "nextjs",
      ],
      cwd: testDir,
      stdout: "pipe",
      stderr: "pipe",
      env: { ...process.env, NO_COLOR: "1" },
    });
    expect(await nextProc.exited).toBe(0);
    const nextPkg = JSON.parse(await Bun.file(join(testDir, "prisma-next-override", "package.json")).text());
    expect(nextPkg.overrides?.effect).toBe("3.22.5");

    const monoProc = Bun.spawn({
      cmd: [
        "bun", "run", CLI_PATH,
        "--yes", "--name", "prisma-mono-override",
        "--framework", "monorepo",
        "--frontend", "react",
        "--backend", "hono",
      ],
      cwd: testDir,
      stdout: "pipe",
      stderr: "pipe",
      env: { ...process.env, NO_COLOR: "1" },
    });
    expect(await monoProc.exited).toBe(0);
    const monoPkg = JSON.parse(await Bun.file(join(testDir, "prisma-mono-override", "package.json")).text());
    expect(monoPkg.overrides?.effect).toBe("3.22.5");
  });

  test("generates a project directly via --preset flag", async () => {
    const projectName = "preset-cli-express";

    const proc = Bun.spawn({
      cmd: [
        "bun", "run", CLI_PATH,
        "--preset", "express",
        "--name", projectName,
      ],
      cwd: testDir,
      stdout: "pipe",
      stderr: "pipe",
      env: { ...process.env, NO_COLOR: "1" },
    });

    expect(await proc.exited).toBe(0);

    const manifest = JSON.parse(await Bun.file(join(testDir, projectName, ".qwykz-manifest.json")).text());
    expect(manifest.scaffold.preset).toBe("api-express");
    expect(manifest.scaffold.framework).toBe("express");
    expect(manifest.scaffold.extraPackages).toContain("zod");
    expect(manifest.scaffold.extraPackages).toContain("helmet");
    expect(manifest.scaffold.extraPackages).toContain("cors");

    const agentsMd = await Bun.file(join(testDir, projectName, "AGENTS.md")).text();
    expect(agentsMd).toContain("- **Preset**    : api-express");
    expect(agentsMd).toContain("## Agent Guidelines");
  });

  test("generates a hands-on learning workspace via --learn flag", async () => {
    const projectName = "cli-learn-hono";

    const proc = Bun.spawn({
      cmd: [
        "bun", "run", CLI_PATH,
        "--preset", "hono",
        "--name", projectName,
        "--learn",
      ],
      cwd: testDir,
      stdout: "pipe",
      stderr: "pipe",
      env: { ...process.env, NO_COLOR: "1" },
    });

    expect(await proc.exited).toBe(0);

    const projectDir = join(testDir, projectName);
    expect(existsSync(join(projectDir, "GUIDE.md"))).toBe(true);
    expect(existsSync(join(projectDir, "LEARN.md"))).toBe(true);

    const guideMd = await Bun.file(join(projectDir, "GUIDE.md")).text();
    expect(guideMd).toContain("Hands-On Developer Guide");
    expect(guideMd).toContain("Milestone 1");

    const serverSource = await Bun.file(join(projectDir, "src/index.ts")).text();
    expect(serverSource).toContain("GUIDE.md");

    // Finished routes stripped
    expect(existsSync(join(projectDir, "src/controllers/user.controller.ts"))).toBe(false);
    expect(existsSync(join(projectDir, "src/routes/user.routes.ts"))).toBe(false);

    const manifest = JSON.parse(await Bun.file(join(projectDir, ".qwykz-manifest.json")).text());
    expect(manifest.scaffold.learn).toBe(true);
  });

  test("prints version with --version flag", async () => {
    const proc = Bun.spawn({
      cmd: ["bun", "run", CLI_PATH, "--version"],
      cwd: testDir,
      stdout: "pipe",
      stderr: "pipe",
      env: { ...process.env, NO_COLOR: "1" },
    });

    expect(await proc.exited).toBe(0);
    const stdout = await new Response(proc.stdout).text();
    expect(stdout).toMatch(/qwykz v\d+\.\d+\.\d+/);
  });

  test("prints help with --help flag", async () => {
    const proc = Bun.spawn({
      cmd: ["bun", "run", CLI_PATH, "--help"],
      cwd: testDir,
      stdout: "pipe",
      stderr: "pipe",
      env: { ...process.env, NO_COLOR: "1" },
    });

    expect(await proc.exited).toBe(0);
    const stdout = await new Response(proc.stdout).text();
    expect(stdout).toContain("qwykz — Inspectable multi-stack project scaffolder");
    expect(stdout).toContain("--preset");
    expect(stdout).toContain("--list-presets");
    expect(stdout).toContain("--ci");
  });

  test("generates .github/workflows/ci.yml via --ci github with --preset", async () => {
    const projectName = "cli-ci-rust";

    const proc = Bun.spawn({
      cmd: [
        "bun", "run", CLI_PATH,
        "--preset", "rust",
        "--name", projectName,
        "--ci", "github",
        "--record-prompts",
      ],
      cwd: testDir,
      stdout: "pipe",
      stderr: "pipe",
      env: { ...process.env, NO_COLOR: "1" },
    });

    expect(await proc.exited).toBe(0);

    const projectDir = join(testDir, projectName);
    const ciPath = join(projectDir, ".github/workflows/ci.yml");
    expect(existsSync(ciPath)).toBe(true);

    const ciContent = await Bun.file(ciPath).text();
    expect(ciContent).toContain("cargo test");
    expect(ciContent).toContain("cargo clippy --all-targets -- -D warnings");
    expect(ciContent).toContain("cargo fmt --check");

    const manifest = JSON.parse(await Bun.file(join(projectDir, ".qwykz-manifest.json")).text());
    expect(manifest.scaffold.ciTarget).toBe("github");
    expect(manifest.promptAnswers.ciTarget).toBe("github");
  });

  test("generates parallel monorepo workflow via --yes --ci=github", async () => {
    const projectName = "cli-ci-mono";

    const proc = Bun.spawn({
      cmd: [
        "bun", "run", CLI_PATH,
        "--yes",
        "--name", projectName,
        "--framework", "monorepo",
        "--frontend", "react",
        "--backend", "go",
        "--ci=github",
      ],
      cwd: testDir,
      stdout: "pipe",
      stderr: "pipe",
      env: { ...process.env, NO_COLOR: "1" },
    });

    expect(await proc.exited).toBe(0);

    const ciPath = join(testDir, projectName, ".github/workflows/ci.yml");
    expect(existsSync(ciPath)).toBe(true);

    const ciContent = await Bun.file(ciPath).text();
    expect(ciContent).toContain("working-directory: frontend");
    expect(ciContent).toContain("working-directory: backend");
    expect(ciContent).toContain("go test -v ./...");
    expect(ciContent).toContain("go vet ./...");

    const cwd = join(testDir, projectName);
    expect(Bun.spawnSync(["git", "init", "--quiet"], { cwd }).exitCode).toBe(0);
    const emptyGlobalIgnore = join(testDir, "empty-gitignore");
    await Bun.write(emptyGlobalIgnore, "");
    const ignored = Bun.spawnSync([
      "git", "-c", `core.excludesFile=${emptyGlobalIgnore}`, "check-ignore",
      "backend/.env", "backend/.env.local", "frontend/.env", "frontend/.env.example",
    ], { cwd });
    expect(ignored.exitCode).toBe(0);
    expect(ignored.stdout.toString().trim().split(/\r?\n/)).toEqual([
      "backend/.env", "backend/.env.local", "frontend/.env",
    ]);
  });

  test("rejects unknown --ci target with non-zero exit code", async () => {
    const proc = Bun.spawn({
      cmd: [
        "bun", "run", CLI_PATH,
        "--yes",
        "--name", "invalid-ci-app",
        "--ci", "jenkins",
      ],
      cwd: testDir,
      stdout: "pipe",
      stderr: "pipe",
      env: { ...process.env, NO_COLOR: "1" },
    });

    expect(await proc.exited).toBe(1);
    const stderr = await new Response(proc.stderr).text();
    expect(stderr).toContain("Unknown CI target");
  });

  test.each([[["--ci"]], [["--ci="]], [["--ci", "--learn"]]])(
    "rejects --ci without a value before generating files (%p)",
    async (flags) => {
      const projectName = "missing-ci-value";
      const proc = Bun.spawn({
        cmd: ["bun", "run", CLI_PATH, "--yes", "--name", projectName, ...flags],
        cwd: testDir,
        stderr: "pipe",
      });

      expect(await proc.exited).toBe(1);
      expect(await new Response(proc.stderr).text()).toContain("--ci requires a target");
      expect(existsSync(join(testDir, projectName))).toBe(false);
    },
  );

  test("accepts --admin-email and --admin-password without leaking password to disk", async () => {
    const projectName = "cli-admin-creds";
    const secret = "TopSecretAdminPass42!";
    const proc = Bun.spawn({
      cmd: [
        "bun", "run", CLI_PATH,
        "--yes",
        "--name", projectName,
        "--framework", "express",
        "--admin",
        "--admin-email", "Admin@Example.com",
        "--admin-password", secret,
        "--record-prompts",
      ],
      cwd: testDir,
      stdout: "pipe",
      stderr: "pipe",
      env: { ...process.env, NO_COLOR: "1" },
    });

    expect(await proc.exited).toBe(0);
    const projectDir = join(testDir, projectName);
    expect(existsSync(join(projectDir, "scripts/provision-admin.ts"))).toBe(true);
    const manifestText = await Bun.file(join(projectDir, ".qwykz-manifest.json")).text();
    const agentsText = await Bun.file(join(projectDir, "AGENTS.md")).text();
    const stdout = await new Response(proc.stdout).text();
    expect(manifestText).not.toContain(secret);
    expect(agentsText).not.toContain(secret);
    expect(stdout).not.toContain(secret);
  });

  test.each([
    [["--admin", "--admin-email", "not-an-email", "--admin-password", "ValidPass123!"], "Invalid --admin-email"],
    [["--admin", "--admin-email", "admin@example.com", "--admin-password", "short"], "at least 8 characters"],
    [["--admin", "--admin-email", "admin@example.com"], "Both --admin-email and --admin-password"],
  ])("rejects invalid admin provisioning flags (%p)", async (flags, expectedMessage) => {
    const proc = Bun.spawn({
      cmd: ["bun", "run", CLI_PATH, "--yes", "--name", "bad-admin-flags", ...flags],
      cwd: testDir,
      stdout: "pipe",
      stderr: "pipe",
      env: { ...process.env, NO_COLOR: "1" },
    });

    expect(await proc.exited).toBe(1);
    const stderr = await new Response(proc.stderr).text();
    expect(stderr).toContain(expectedMessage);
  });

  test("loads Supabase and Clerk credentials into monorepo .env files while keeping .env.example placeholder-only", async () => {
    const supaName = "cli-supa-creds";
    const dbCred = ["fixture", "db", "token"].join("-");
    const supaDbUrl = `postgresql://postgres:${dbCred}@db.example.invalid:5432/postgres`;
    const supaAnonKey = ["fixture", "anon", "token"].join("-");
    const adminValue = ["Fixture", "Admin", "Input", "1!"].join("-");
    const supaProc = Bun.spawn({
      cmd: [
        "bun", "run", CLI_PATH,
        "--yes",
        "--name", supaName,
        "--framework", "monorepo",
        "--frontend", "react",
        "--backend", "elysia",
        "--db", "supabase",
        "--auth", "supabase",
        "--admin",
        "--supabase-db-url", supaDbUrl,
        "--supabase-url", "https://myproj.example.invalid",
        "--supabase-anon-key", supaAnonKey,
        "--admin-email", "admin@myproj.invalid",
        "--admin-password", adminValue,
      ],
      cwd: testDir,
      stdout: "pipe",
      stderr: "pipe",
      env: { ...process.env, NO_COLOR: "1" },
    });

    expect(await supaProc.exited).toBe(0);
    const supaDir = join(testDir, supaName);
    const backendEnv = await Bun.file(join(supaDir, "backend/.env")).text();
    const frontendEnv = await Bun.file(join(supaDir, "frontend/.env")).text();
    const frontendEnvExample = await Bun.file(join(supaDir, "frontend/.env.example")).text();
    const manifest = await Bun.file(join(supaDir, ".qwykz-manifest.json")).text();

    expect(backendEnv).toContain(`DATABASE_URL="${supaDbUrl}"`);
    expect(backendEnv).toContain('SUPABASE_URL="https://myproj.example.invalid"');
    expect(backendEnv).toContain(`SUPABASE_ANON_KEY="${supaAnonKey}"`);
    expect(frontendEnv).toContain('VITE_SUPABASE_URL="https://myproj.example.invalid"');
    expect(frontendEnv).toContain(`VITE_SUPABASE_ANON_KEY="${supaAnonKey}"`);
    expect(frontendEnvExample).not.toContain(supaAnonKey);
    expect(manifest).not.toContain(supaAnonKey);
    expect(manifest).not.toContain(dbCred);
    expect(manifest).not.toContain(adminValue);

    const clerkName = "cli-clerk-creds";
    const clerkPub = ["pk", "test", "fixture", "pub"].join("_");
    const clerkSec = ["sk", "test", "fixture", "sec"].join("_");
    const clerkProc = Bun.spawn({
      cmd: [
        "bun", "run", CLI_PATH,
        "--yes",
        "--name", clerkName,
        "--framework", "monorepo",
        "--frontend", "react",
        "--backend", "express",
        "--auth", "clerk",
        "--clerk-publishable-key", clerkPub,
        "--clerk-secret-key", clerkSec,
      ],
      cwd: testDir,
      stdout: "pipe",
      stderr: "pipe",
      env: { ...process.env, NO_COLOR: "1" },
    });

    expect(await clerkProc.exited).toBe(0);
    const clerkDir = join(testDir, clerkName);
    const clerkBackendEnv = await Bun.file(join(clerkDir, "backend/.env")).text();
    const clerkFrontendEnv = await Bun.file(join(clerkDir, "frontend/.env")).text();
    const clerkFrontendExample = await Bun.file(join(clerkDir, "frontend/.env.example")).text();
    expect(clerkBackendEnv).toContain(`CLERK_PUBLISHABLE_KEY="${clerkPub}"`);
    expect(clerkBackendEnv).toContain(`CLERK_SECRET_KEY="${clerkSec}"`);
    expect(clerkFrontendEnv).toContain(`VITE_CLERK_PUBLISHABLE_KEY="${clerkPub}"`);
    expect(clerkFrontendExample).not.toContain(clerkPub);
  });
});

