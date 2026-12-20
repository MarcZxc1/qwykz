import { describe, expect, it } from "bun:test";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { applyAdminModule } from "../src/generator/admin-module";
import { buildScaffoldPlan } from "../src/generator/scaffold-plan";
import type { Framework, ProjectOptions } from "../src/types";

function options(framework: Framework, overrides: Partial<ProjectOptions> = {}): ProjectOptions {
  return {
    framework,
    projectName: "admin-check",
    dbTarget: "local",
    authTarget: "local",
    cachingTarget: "none",
    extraPackages: [],
    noAiContext: true,
    ...overrides,
  };
}

async function build(framework: Framework, overrides: Partial<ProjectOptions> = {}) {
  return buildScaffoldPlan(options(framework, overrides));
}

describe("opt-in Admin module", () => {
  it("does not add admin files or metadata when disabled", async () => {
    const plan = await build("express");
    const paths = plan.files.map((file) => file.path);
    const manifest = JSON.parse(plan.files.find((file) => file.path === ".qwykz-manifest.json")!.content);

    expect(paths.some((path) => path.includes("admin"))).toBe(false);
    expect(manifest.scaffold.adminModule).toBeUndefined();
  });

  it.each([
    ["express", "src/routes/admin.routes.ts", "/api/admin"],
    ["hono", "src/routes/admin.routes.ts", 'get("/stats"'],
    ["elysia", "src/routes/admin.routes.ts", "/api/admin"],
    ["python", "app/api/routes/admin.py", '@router.get("/stats")'],
    ["go", "internal/handlers/admin.go", "func AdminStats"],
    ["rust", "src/api/handlers/admin.rs", "pub async fn stats"],
  ] as const)("generates protected management endpoints for %s", async (framework, routePath, routeMarker) => {
    const plan = await build(framework, { adminModule: true });
    const files = new Map(plan.files.map((file) => [file.path, file.content]));
    const manifest = JSON.parse(files.get(".qwykz-manifest.json")!);

    expect(files.get(routePath)).toContain(routeMarker);
    expect(files.get(".qwykz-manifest.json")).toContain('"adminModule": true');
    expect(manifest.scaffold.adminModule).toBe(true);
    expect(files.has("scripts/promote-admin.ts") || files.has("scripts/promote_admin.py") ||
      files.has("cmd/promote-admin/main.go") || files.has("src/bin/promote_admin.rs")).toBe(true);
  });

  it.each(["react", "vue"] as const)("generates a connected %s admin surface", async (framework) => {
    const plan = await build(framework, { adminModule: true });
    const files = new Map(plan.files.map((file) => [file.path, file.content]));
    const panelPath = framework === "react" ? "src/components/AdminPanel.tsx" : "src/components/AdminPanel.vue";

    expect(files.get(panelPath)).toContain("api/admin");
    expect(files.get(framework === "react" ? "src/App.tsx" : "src/App.vue")).toContain("Admin Panel");
  });

  it("generates Next.js admin API routes and UI", async () => {
    const plan = await build("nextjs", { adminModule: true });
    const paths = new Set(plan.files.map((file) => file.path));

    expect(paths.has("app/api/admin/stats/route.ts")).toBe(true);
    expect(paths.has("app/api/admin/users/route.ts")).toBe(true);
    expect(paths.has("app/api/admin/users/[id]/role/route.ts")).toBe(true);
    expect(paths.has("app/admin/page.tsx")).toBe(true);
    expect(paths.has("scripts/promote-admin.ts")).toBe(true);
  });

  it.each(["supabase", "clerk"] as const)("generates managed Next.js admin with provider bearer verification (%s)", async (authTarget) => {
    const plan = await build("nextjs", { adminModule: true, authTarget });
    const files = new Map(plan.files.map(file => [file.path, file.content]));
    expect(files.get("lib/admin.ts")).toContain("verifiedSubject");
    expect(files.get("lib/admin-create-user.ts")).toContain("Provider user ID");
    expect(files.get("scripts/provision-admin.ts")).toContain("../lib/prisma");
    expect(files.has("scripts/enroll-admin-user.ts")).toBe(true);
    expect(files.get("app/admin/page.tsx")).toContain("managedAuth");
    expect(files.get("app/admin/AdminPanel.tsx")).toContain("/api/admin");
  });

  it("adds backend endpoints and frontend UI in a monorepo", async () => {
    const plan = await build("monorepo", {
      adminModule: true,
      backendFramework: "express",
      frontendFramework: "react",
    });
    const paths = new Set(plan.files.map((file) => file.path));

    expect(paths.has("backend/src/routes/admin.routes.ts")).toBe(true);
    expect(paths.has("frontend/src/components/AdminPanel.tsx")).toBe(true);
  });

  it.each(["standalone", "monorepo"] as const)("uses the generated Go module for %s Admin imports", async (layout) => {
    const monorepo = layout === "monorepo";
    const plan = await build(monorepo ? "monorepo" : "go", {
      adminModule: true,
      ...(monorepo ? { backendFramework: "go", frontendFramework: "react" } : {}),
    });
    const prefix = monorepo ? "backend/" : "";
    const files = new Map(plan.files.map(({ path, content }) => [path, content]));
    const module = files.get(`${prefix}go.mod`)!.match(/^module (.+)$/m)![1];
    for (const path of ["internal/handlers/admin.go", "cmd/promote-admin/main.go"]) {
      expect(files.get(`${prefix}${path}`)).toContain(`"${module}/internal/database"`);
    }
    expect(files.get(`${prefix}cmd/promote-admin/main.go`)).toContain("godotenv.Load()");
  });

  it("keeps the Rust API as the default executable", async () => {
    const plan = await build("rust", { adminModule: true });
    const cargo = plan.files.find(({ path }) => path === "Cargo.toml")!.content;
    expect(cargo).toContain(`default-run = ${cargo.match(/^name = (.+)$/m)![1]}`);
  });

  it("documents the FastAPI promotion script as a package module", async () => {
    const plan = await build("python", { adminModule: true });
    expect(plan.files.find(({ path }) => path === "LEARN.md")!.content).toContain("python -m scripts.promote_admin <email>");
  });

  it("rejects combined Admin and hands-on scaffolding before generation", async () => {
    await expect(build("python", { adminModule: true, learn: true })).rejects.toThrow("--admin cannot be combined with --learn");
  });

  it.each(["--admin", "--learn", ""])("resolves Admin for the interactive curated preset (%s)", async (flag) => {
    const child = Bun.spawn(["bun", "-e", `
      import { mock, expect } from "bun:test";
      const flag = ${JSON.stringify(flag)};
      if (flag) process.argv.push(flag);
      process.argv.push("--ci", "none");
      const selections = ["preset", "api-express", "standard"];
      const texts = ["interactive-admin", "Admin@Example.com"];
      const confirm = mock(async () => true);
      const passwordCalls: Array<{ message: string; validate?: (value: string | undefined) => string | Error | undefined }> = [];
      const password = mock(async (opts: { message: string; validate?: (value: string | undefined) => string | Error | undefined }) => {
        passwordCalls.push(opts);
        return "AdminPass123!";
      });
      mock.module("@clack/prompts", () => ({
        text: async () => texts.shift(), select: async () => selections.shift(),
        password,
        intro() {}, outro() {}, cancel() {}, isCancel: () => false, confirm,
      }));
      const { promptForProjectOptions } = await import("./src/prompts");
      const result = await promptForProjectOptions();
      expect(result.framework).toBe("express");
      expect(Boolean(result.adminModule)).toBe(flag !== "--learn");
      expect(confirm).toHaveBeenCalledTimes(flag ? 0 : 1);
      if (flag === "--learn") {
        expect(password).toHaveBeenCalledTimes(0);
        expect(result.adminEmail).toBeUndefined();
      } else {
        expect(password).toHaveBeenCalledTimes(2);
        expect(passwordCalls[1]?.validate?.("WrongPass123!")).toBe("Passwords do not match.");
        expect(passwordCalls[1]?.validate?.("AdminPass123!")).toBeUndefined();
        expect(result.adminEmail).toBe("admin@example.com");
        expect(result.adminPassword).toBe("AdminPass123!");
      }
    `], { stderr: "pipe", stdout: "ignore" });
    const [code, stderr] = await Promise.all([child.exited, new Response(child.stderr).text()]);
    if (code !== 0) throw new Error(stderr);
  });

  it("generates stack-native admin provisioning scripts and never leaks adminPassword into scaffold files", async () => {
    const secret = "SuperSecretAdminPass!99";
    const checks: Array<[ProjectOptions["framework"], string, string]> = [
      ["express", "scripts/provision-admin.ts", "argon2"],
      ["hono", "scripts/provision-admin.ts", "prisma.user.upsert"],
      ["elysia", "scripts/provision-admin.ts", "prisma.user.upsert"],
      ["nextjs", "scripts/provision-admin.ts", "bcryptjs"],
      ["python", "scripts/provision_admin.py", "get_password_hash"],
      ["go", "cmd/provision-admin/main.go", "bcrypt.GenerateFromPassword"],
      ["rust", "src/bin/provision_admin.rs", "ON CONFLICT (email) DO UPDATE"],
    ];

    for (const [framework, expectedPath, expectedSnippet] of checks) {
      const plan = await build(framework, {
        adminModule: true,
        adminEmail: "owner@example.com",
        adminPassword: secret,
        recordPrompts: true,
      });
      const files = new Map(plan.files.map(({ path, content }) => [path, content]));
      expect(files.get(expectedPath)).toContain(expectedSnippet);
      expect(plan.options.adminPassword).toBeUndefined();
      for (const file of plan.files) {
        expect(file.content).not.toContain(secret);
      }
    }
  });

  it("checks the current actor and applies user changes within the same locked transaction", async () => {
    const root = await mkdtemp(join(tmpdir(), "qwykz-admin-transaction-"));
    try {
      const plan = await build("express", { adminModule: true });
      const helper = plan.files.find(({ path }) => path === "src/lib/admin-users.ts")!;
      await writeFile(join(root, "admin-users.ts"), helper.content);
      await writeFile(join(root, "prisma.ts"), `
        export const events: string[] = [];
        export const roles = new Map([["actor", "ADMIN"], ["member", "USER"]]);
        export const prisma = {
          async $transaction(run: (tx: object) => Promise<unknown>) {
            events.push("begin");
            const result = await run({
              async $executeRaw(sql: TemplateStringsArray) { events.push(sql[0]!); },
              user: {
                async findUnique({ where: { id } }: { where: { id: string } }) {
                  events.push("read " + id);
                  return { role: roles.get(id) };
                },
                async update({ where: { id }, data: { role } }: { where: { id: string }; data: { role: string } }) {
                  events.push("update " + id);
                  roles.set(id, role);
                  return { id, role };
                },
              },
            });
            events.push("commit");
            return result;
          },
        };
      `);
      const { mutateAdminUser } = await import(join(root, "admin-users.ts"));
      const { roles, events } = await import(join(root, "prisma.ts"));
      expect(await mutateAdminUser("actor", "member", "ADMIN")).toMatchObject({ status: 200 });
      expect(roles.get("member")).toBe("ADMIN");
      expect(events).toEqual(["begin", 'LOCK TABLE "User" IN SHARE ROW EXCLUSIVE MODE', "read actor", "read member", "update member", "commit"]);
      roles.set("actor", "USER");
      expect(await mutateAdminUser("actor", "member", null)).toMatchObject({ status: 403 });
      expect(roles.get("member")).toBe("ADMIN");
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it.each(["express", "hono", "elysia"] as const)("uses persisted roles for managed %s Admin requests", async (framework) => {
    const plan = await build(framework, { authTarget: "clerk", adminModule: true });
    const files = new Map(plan.files.map(({ path, content }) => [path, content]));
    const guard = framework === "elysia" ? "src/routes/admin.routes.ts" : "src/middlewares/admin.guard.ts";
    expect(files.get(guard)).toContain("prisma.user.findUnique");
    expect(files.get("scripts/enroll-admin-user.ts")).toContain("prisma.user.create");
    expect(files.get("scripts/provision-admin.ts")).toContain("CLERK_SECRET_KEY");
    expect(files.get("scripts/provision-admin.ts")).not.toContain("argon2");
    expect(files.get("package.json")).toContain('"admin:enroll"');
    expect(files.get("package.json")).toContain('"admin:provision"');
  });

  it.each(["react", "vue"] as const)("gets the current Clerk token for each %s Admin request", async (framework) => {
    const plan = await build(framework, { authTarget: "clerk", adminModule: true });
    const files = new Map(plan.files.map(({ path, content }) => [path, content]));
    const react = framework === "react";
    const app = files.get(react ? "src/App.tsx" : "src/App.vue")!;
    expect(app).toContain(react ? "getToken={getToken}" : ':get-token="getToken"');
    expect(app).not.toContain("adminToken");
    expect(files.get(react ? "src/components/AdminPanel.tsx" : "src/components/AdminPanel.vue")).toContain("getToken");
  });

  it("generates Laravel role migration, protected routes, and bootstrap command", async () => {
    const root = await mkdtemp(join(tmpdir(), "qwykz-admin-laravel-"));
    const project = join(root, "laravel-check");
    try {
      await mkdir(join(project, "routes"), { recursive: true });
      await writeFile(join(project, "routes/api.php"), "<?php\n");
      await writeFile(join(project, "routes/console.php"), "<?php\n");
      await applyAdminModule(root, options("laravel", { adminModule: true, projectName: "laravel-check" }));

      expect(await Bun.file(join(project, "app/Http/Controllers/Api/AdminController.php")).exists()).toBe(true);
      expect(await Bun.file(join(project, "database/migrations/2026_12_20_000000_add_role_to_users_table.php")).exists()).toBe(true);
      expect((await Bun.file(join(project, "routes/api.php")).text())).toContain("auth:sanctum");
      expect((await Bun.file(join(project, "routes/api.php")).text())).toContain("Route::post('/users'");
      expect((await Bun.file(join(project, "app/Http/Controllers/Api/AdminController.php")).text())).toContain("createUser");
      expect((await Bun.file(join(project, "routes/console.php")).text())).toContain("qwykz:promote-admin");
      expect((await Bun.file(join(project, "routes/console.php")).text())).toContain("qwykz:provision-admin");
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it.each(["web-react", "web-vue"] as const)(
    "skips admin email and password prompts for standalone SPA preset %s",
    async (preset) => {
      const child = Bun.spawn(["bun", "-e", `
        import { mock, expect } from "bun:test";
        process.argv.push("--admin", "--ci", "none");
        const selections = ["preset", ${JSON.stringify(preset)}, "standard"];
        const password = mock(async () => "ShouldNotBeCalled!");
        mock.module("@clack/prompts", () => ({
          text: async () => "spa-admin-app", select: async () => selections.shift(),
          password,
          intro() {}, outro() {}, cancel() {}, isCancel: () => false, confirm: async () => true,
        }));
        const { promptForProjectOptions } = await import("./src/prompts");
        const result = await promptForProjectOptions();
        expect(result.adminModule).toBe(true);
        expect(password).toHaveBeenCalledTimes(0);
        expect(result.adminEmail).toBeUndefined();
        expect(result.adminPassword).toBeUndefined();
      `], { stderr: "pipe", stdout: "ignore" });
      const [code, stderr] = await Promise.all([child.exited, new Response(child.stderr).text()]);
      if (code !== 0) throw new Error(stderr);
    },
  );

  it("prompts for Neon and Upstash credentials with masked inputs", async () => {
    const child = Bun.spawn(["bun", "-e", `
      import { mock, expect } from "bun:test";
      process.argv.push("--ci", "none");
      const selections = ["custom", "backend", "express", "neon", "local", "upstash", "standard"];
      const answers = ["postgresql://user:fake@demo-pooler.example.invalid/db", "", "https://cache.example.invalid", "demo-cache-token"];
      const password = mock(async () => answers.shift());
      mock.module("@clack/prompts", () => ({
        text: async () => "provider-demo", select: async () => selections.shift(), confirm: async () => false,
        password, intro() {}, outro() {}, cancel() {}, isCancel: () => false,
      }));
      const { promptForProjectOptions } = await import("./src/prompts");
      const result = await promptForProjectOptions();
      expect(password).toHaveBeenCalledTimes(4);
      expect(result.neonDbUrl).toContain("demo-pooler.example.invalid");
      expect(result.neonDirectUrl).toBeUndefined();
      expect(result.upstashUrl).toBe("https://cache.example.invalid");
      expect(result.upstashToken).toBe("demo-cache-token");
    `], { stderr: "pipe", stdout: "ignore" });
    const [code, stderr] = await Promise.all([child.exited, new Response(child.stderr).text()]);
    if (code !== 0) throw new Error(stderr);
  });

  it.each(["clerk", "supabase", "local"] as const)(
    "prompts provider credentials and admin provisioning credentials appropriately (%s)",
    async (authTarget) => {
      const child = Bun.spawn(["bun", "-e", `
        import { mock, expect } from "bun:test";
        process.argv.push("--ci", "none");
        const authTarget = ${JSON.stringify(authTarget)};
        const selections = ["custom", "backend", "express", "docker", authTarget, "none", "standard"];
        const texts = authTarget === "supabase"
          ? ["custom-admin-app", "https://demo.example.invalid", "Owner@Example.com"]
          : authTarget === "clerk"
            ? ["custom-admin-app", "pk_test_demo", "Owner@Example.com"]
            : ["custom-admin-app", "Owner@Example.com"];
        const confirms = [false, false, false, true]; // zod, helmet, cors, includeAdmin
        const passwordAnswers = authTarget === "supabase"
          ? ["anon-key-demo", "CustomPass123!", "CustomPass123!"]
          : authTarget === "clerk"
            ? ["sk_test_demo", "CustomPass123!", "CustomPass123!"]
            : ["CustomPass123!", "CustomPass123!"];
        const password = mock(async () => passwordAnswers.shift());
        mock.module("@clack/prompts", () => ({
          text: async () => texts.shift(),
          select: async () => selections.shift(),
          confirm: async () => confirms.shift(),
          password,
          intro() {}, outro() {}, cancel() {}, isCancel: () => false,
        }));
        const { promptForProjectOptions } = await import("./src/prompts");
        const result = await promptForProjectOptions();
        expect(result.adminModule).toBe(true);
        if (authTarget === "local") {
          expect(password).toHaveBeenCalledTimes(2);
          expect(result.adminEmail).toBe("owner@example.com");
          expect(result.adminPassword).toBe("CustomPass123!");
        } else if (authTarget === "supabase") {
          expect(password).toHaveBeenCalledTimes(3);
          expect(result.supabaseUrl).toBe("https://demo.example.invalid");
          expect(result.supabaseAnonKey).toBe("anon-key-demo");
          expect(result.adminEmail).toBe("owner@example.com");
          expect(result.adminPassword).toBe("CustomPass123!");
        } else {
          expect(password).toHaveBeenCalledTimes(3);
          expect(result.clerkPublishableKey).toBe("pk_test_demo");
          expect(result.clerkSecretKey).toBe("sk_test_demo");
          expect(result.adminEmail).toBe("owner@example.com");
          expect(result.adminPassword).toBe("CustomPass123!");
        }
      `], { stderr: "pipe", stdout: "ignore" });
      const [code, stderr] = await Promise.all([child.exited, new Response(child.stderr).text()]);
      if (code !== 0) throw new Error(stderr);
    },
  );

  it.each(["express", "hono", "elysia"] as const)(
    "generates Supabase Auth admin:provision script without argon2 or service role key (%s)",
    async (framework) => {
      const dbHost = "db.example.invalid:5432/postgres";
      const dbToken = ["fixture", "db", "cred"].join("-");
      const testDbUrl = `postgresql://postgres:${dbToken}@${dbHost}`;
      const testAnonKey = ["fixture", "anon", "key"].join("-");
      const testAdminSecret = ["Fixture", "Admin", "Value", "1!"].join("-");
      const plan = await build(framework, {
        dbTarget: "supabase",
        authTarget: "supabase",
        adminModule: true,
        supabaseDbUrl: testDbUrl,
        supabaseUrl: "https://demo.example.invalid",
        supabaseAnonKey: testAnonKey,
        adminEmail: "supa-admin@example.com",
        adminPassword: testAdminSecret,
        recordPrompts: true,
      });
      const files = new Map(plan.files.map(({ path, content }) => [path, content]));
      const provision = files.get("scripts/provision-admin.ts");
      expect(provision).toBeDefined();
      expect(provision).toContain("@supabase/supabase-js");
      expect(provision).toContain("signUp");
      expect(provision).toContain("signInWithPassword");
      expect(provision).not.toContain("argon2");
      expect(provision).not.toContain("SUPABASE_SERVICE_ROLE_KEY");
      expect(files.get("package.json")).toContain('"admin:provision"');
      expect(files.get(".env")).toContain('SUPABASE_URL="https://demo.example.invalid"');
      expect(files.get(".env")).toContain(`SUPABASE_ANON_KEY="${testAnonKey}"`);
      expect(files.get(".env")).toContain(`DATABASE_URL="${testDbUrl}"`);
      expect(files.get(".qwykz-manifest.json")).not.toContain(testAnonKey);
      expect(files.get(".qwykz-manifest.json")).not.toContain(dbToken);
      expect(files.get(".qwykz-manifest.json")).not.toContain(testAdminSecret);
    },
  );

  it.each(["express", "hono", "elysia"] as const)(
    "generates Clerk Auth admin:provision script using Clerk Backend API without argon2 (%s)",
    async (framework) => {
      const testPubKey = ["pk", "test", "fixture", "pub"].join("_");
      const testSecKey = ["sk", "test", "fixture", "sec"].join("_");
      const testAdminSecret = ["Fixture", "Clerk", "Admin", "1!"].join("-");
      const plan = await build(framework, {
        authTarget: "clerk",
        adminModule: true,
        clerkPublishableKey: testPubKey,
        clerkSecretKey: testSecKey,
        adminEmail: "clerk-admin@example.invalid",
        adminPassword: testAdminSecret,
        recordPrompts: true,
      });
      const files = new Map(plan.files.map(({ path, content }) => [path, content]));
      const provision = files.get("scripts/provision-admin.ts");
      expect(provision).toBeDefined();
      expect(provision).toContain("https://api.clerk.com/v1/users");
      expect(provision).toContain("CLERK_SECRET_KEY");
      expect(provision).not.toContain("argon2");
      expect(files.get("package.json")).toContain('"admin:provision"');
      expect(files.get(".env")).toContain(`CLERK_PUBLISHABLE_KEY="${testPubKey}"`);
      expect(files.get(".env")).toContain(`CLERK_SECRET_KEY="${testSecKey}"`);
      expect(files.get(".qwykz-manifest.json")).not.toContain(testSecKey);
      expect(files.get(".qwykz-manifest.json")).not.toContain(testAdminSecret);
    },
  );

  it("generates POST /api/admin/users across all backends and Create user UI across frontends", async () => {
    const backendChecks: Array<[ProjectOptions["framework"], string, string]> = [
      ["express", "src/routes/admin.routes.ts", 'adminRouter.post("/users"'],
      ["express", "src/lib/admin-create-user.ts", "argon2"],
      ["hono", "src/routes/admin.routes.ts", 'adminRouter.post("/users"'],
      ["elysia", "src/routes/admin.routes.ts", '.post("/users"'],
      ["nextjs", "app/api/admin/users/route.ts", "export async function POST"],
      ["nextjs", "lib/admin-create-user.ts", "bcryptjs"],
      ["python", "app/api/routes/admin.py", '@router.post("/users"'],
      ["go", "cmd/api/main.go", 'admin.Post("/users", handlers.AdminCreateUser)'],
      ["go", "internal/handlers/admin.go", "func AdminCreateUser"],
      ["rust", "src/main.rs", ".post(admin::create_user)"],
      ["rust", "src/api/handlers/admin.rs", "pub async fn create_user"],
    ];

    for (const [framework, path, snippet] of backendChecks) {
      const plan = await build(framework, { adminModule: true });
      const files = new Map(plan.files.map(({ path: p, content }) => [p, content]));
      expect(files.get(path)).toContain(snippet);
    }

    // Managed auth Node backends expose POST /api/admin/users without importing argon2
    for (const framework of ["express", "hono", "elysia"] as const) {
      const plan = await build(framework, { authTarget: "clerk", adminModule: true });
      const files = new Map(plan.files.map(({ path: p, content }) => [p, content]));
      expect(files.get("src/lib/admin-create-user.ts")).toBeDefined();
      expect(files.get("src/lib/admin-create-user.ts")).not.toContain("argon2");
    }

    // Frontend Admin UIs include Create user form wired to POST /api/admin/users
    const uiChecks: Array<[ProjectOptions["framework"], string, ProjectOptions["authTarget"]]> = [
      ["react", "src/components/AdminPanel.tsx", "supabase"],
      ["vue", "src/components/AdminPanel.vue", "clerk"],
      ["nextjs", "app/admin/page.tsx", "local"],
    ];
    for (const [framework, path, authTarget] of uiChecks) {
      const plan = await build(framework, { authTarget, adminModule: true });
      const files = new Map(plan.files.map(({ path: p, content }) => [p, content]));
      const ui = files.get(path)!;
      expect(ui).toContain("Create user");
      expect(ui).toContain("POST");
    }
  });

  it("executes generated Supabase Auth provision-admin.ts for new signup and existing-user fallback", async () => {
    const plan = await build("elysia", {
      dbTarget: "supabase",
      authTarget: "supabase",
      adminModule: true,
    });
    const scriptContent = plan.files.find((f) => f.path === "scripts/provision-admin.ts")?.content;
    expect(scriptContent).toBeDefined();

    const tempRoot = await mkdtemp(join(tmpdir(), "qwykz-supa-prov-"));
    try {
      await mkdir(join(tempRoot, "scripts"), { recursive: true });
      await mkdir(join(tempRoot, "src/lib"), { recursive: true });
      const scriptPath = join(tempRoot, "scripts/provision-admin.ts");
      const prismaStubPath = join(tempRoot, "src/lib/prisma.ts");
      await writeFile(scriptPath, scriptContent!);
      await writeFile(prismaStubPath, "export const prisma = {};\n");

      for (const mode of ["signup", "existing-confirmed-signin", "existing-db-row", "unconfirmed-existing", "rate-limited"] as const) {
        const child = Bun.spawn(["bun", "-e", `
          import { mock, expect } from "bun:test";
          const mode = ${JSON.stringify(mode)};
          const upserts: any[] = [];
          const updates: any[] = [];
          let disconnected = false;
          let signInCalls = 0;
          let signUpCalls = 0;
          mock.module("@supabase/supabase-js", () => ({
            createClient: () => ({
              auth: {
                signUp: async () => {
                  signUpCalls += 1;
                  if (mode === "signup") {
                    return { data: { user: { id: "uuid-new-1", identities: [{ id: "id-1" }] }, session: { access_token: "tok" } }, error: null };
                  }
                  if (mode === "rate-limited") {
                    return { data: { user: null, session: null }, error: { message: "email rate limit exceeded" } };
                  }
                  if (mode === "unconfirmed-existing") {
                    return { data: { user: { id: "uuid-fake", identities: [] }, session: null }, error: null };
                  }
                  throw new Error("signUp should not be called for " + mode);
                },
                signInWithPassword: async () => {
                  signInCalls += 1;
                  if (mode === "existing-confirmed-signin") {
                    return { data: { user: { id: "uuid-existing-2" }, session: { access_token: "tok2" } }, error: null };
                  }
                  if (mode === "unconfirmed-existing") {
                    return { data: { user: null, session: null }, error: { message: "Email not confirmed" } };
                  }
                  return { data: { user: null, session: null }, error: { message: "Invalid login credentials" } };
                },
              },
            }),
          }));
          mock.module(${JSON.stringify(prismaStubPath)}, () => ({
            prisma: {
              user: {
                findUnique: async () =>
                  mode === "existing-db-row"
                    ? { id: "uuid-db-3", email: "admin@supa.test", role: "USER" }
                    : null,
                update: async (args: any) => {
                  updates.push(args);
                  return { id: "uuid-db-3", email: "admin@supa.test", role: "ADMIN" };
                },
                upsert: async (args: any) => {
                  upserts.push(args);
                  return args.create;
                },
              },
              $disconnect: async () => {
                disconnected = true;
              },
            },
          }));
          if (mode === "unconfirmed-existing") {
            let caught: unknown;
            try {
              await import(${JSON.stringify(scriptPath)});
            } catch (err) {
              caught = err;
            }
            expect(disconnected).toBe(true);
            expect(caught).toBeInstanceOf(Error);
            expect((caught as Error).message).toContain("Confirm");
            expect(signUpCalls).toBe(0);
          } else if (mode === "rate-limited") {
            let caught: unknown;
            try {
              await import(${JSON.stringify(scriptPath)});
            } catch (err) {
              caught = err;
            }
            expect(disconnected).toBe(true);
            expect(caught).toBeInstanceOf(Error);
            expect((caught as Error).message).toContain("admin:enroll");
            expect((caught as Error).message).toContain("email rate limit exceeded");
          } else {
            await import(${JSON.stringify(scriptPath)});
            expect(disconnected).toBe(true);
            if (mode === "existing-db-row") {
              expect(signInCalls).toBe(0);
              expect(signUpCalls).toBe(0);
              expect(updates).toHaveLength(1);
              expect(updates[0]).toEqual({ where: { id: "uuid-db-3" }, data: { role: "ADMIN" } });
            } else {
              expect(upserts).toHaveLength(1);
              const expectedId = mode === "signup" ? "uuid-new-1" : "uuid-existing-2";
              expect(upserts[0].where).toEqual({ id: expectedId });
              expect(upserts[0].create).toEqual({ id: expectedId, email: "admin@supa.test", name: "Admin", role: "ADMIN" });
              expect(upserts[0].update).toEqual({ email: "admin@supa.test", role: "ADMIN" });
              expect(signInCalls).toBe(1);
              expect(signUpCalls).toBe(mode === "signup" ? 1 : 0);
            }
          }
        `], {
          stderr: "pipe",
          stdout: "pipe",
          env: {
            ...process.env,
            SUPABASE_URL: "https://realproj.supabase.co",
            SUPABASE_ANON_KEY: "real-anon-key-123",
            QWYKZ_ADMIN_EMAIL: "Admin@Supa.Test",
            QWYKZ_ADMIN_PASSWORD: "SupaPassword123!",
          },
        });
        const [code, stderr] = await Promise.all([child.exited, new Response(child.stderr).text()]);
        if (code !== 0) throw new Error(`Mode ${mode} failed:\n${stderr}`);
      }
    } finally {
      await rm(tempRoot, { recursive: true, force: true });
    }
  });

  it("executes generated Clerk Auth provision-admin.ts for new user creation and existing user reuse", async () => {
    const plan = await build("express", {
      authTarget: "clerk",
      adminModule: true,
    });
    const scriptContent = plan.files.find((f) => f.path === "scripts/provision-admin.ts")?.content;
    expect(scriptContent).toBeDefined();

    const tempRoot = await mkdtemp(join(tmpdir(), "qwykz-clerk-prov-"));
    try {
      await mkdir(join(tempRoot, "scripts"), { recursive: true });
      await mkdir(join(tempRoot, "src/lib"), { recursive: true });
      const scriptPath = join(tempRoot, "scripts/provision-admin.ts");
      const prismaStubPath = join(tempRoot, "src/lib/prisma.ts");
      await writeFile(scriptPath, scriptContent!);
      await writeFile(prismaStubPath, "export const prisma = {};\n");

      for (const mode of ["create", "existing"] as const) {
        const clerkSecret = ["sk", "test", "runtime", "fixture"].join("_");
        const adminInput = ["Fixture", "Clerk", "Run", "1!"].join("-");
        const child = Bun.spawn(["bun", "-e", `
          import { mock, expect } from "bun:test";
          const mode = ${JSON.stringify(mode)};
          const upserts: any[] = [];
          const requests: Array<{ url: string; method: string }> = [];
          let disconnected = false;
          globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
            const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
            const method = init?.method ?? "GET";
            requests.push({ url, method });
            if (method === "GET" && url.startsWith("https://api.clerk.com/v1/users?")) {
              if (mode === "existing") {
                return new Response(JSON.stringify([{ id: "user_existing_99" }]), { status: 200 });
              }
              return new Response(JSON.stringify([]), { status: 200 });
            }
            if (method === "POST" && url === "https://api.clerk.com/v1/users") {
              return new Response(JSON.stringify({ id: "user_created_42" }), { status: 200 });
            }
            if (method === "PATCH" && url === "https://api.clerk.com/v1/users/user_existing_99/metadata") {
              return new Response(JSON.stringify({ id: "user_existing_99" }), { status: 200 });
            }
            return new Response("unexpected", { status: 500 });
          }) as typeof fetch;
          mock.module(${JSON.stringify(prismaStubPath)}, () => ({
            prisma: {
              user: {
                upsert: async (args: any) => {
                  upserts.push(args);
                  return args.create;
                },
              },
              $disconnect: async () => {
                disconnected = true;
              },
            },
          }));
          await import(${JSON.stringify(scriptPath)});
          expect(disconnected).toBe(true);
          expect(upserts).toHaveLength(1);
          const expectedId = mode === "create" ? "user_created_42" : "user_existing_99";
          expect(upserts[0].where).toEqual({ id: expectedId });
          expect(upserts[0].create).toEqual({ id: expectedId, email: "admin@clerk.invalid", name: "Admin", role: "ADMIN" });
          expect(upserts[0].update).toEqual({ email: "admin@clerk.invalid", role: "ADMIN" });
          if (mode === "create") {
            expect(requests.map((r) => r.method)).toEqual(["GET", "POST"]);
          } else {
            expect(requests.map((r) => r.method)).toEqual(["GET", "PATCH"]);
          }
        `], {
          stderr: "pipe",
          stdout: "pipe",
          env: {
            ...process.env,
            CLERK_SECRET_KEY: clerkSecret,
            QWYKZ_ADMIN_EMAIL: "Admin@Clerk.Invalid",
            QWYKZ_ADMIN_PASSWORD: adminInput,
          },
        });
        const [code, stderr] = await Promise.all([child.exited, new Response(child.stderr).text()]);
        if (code !== 0) throw new Error(`Clerk mode ${mode} failed:\n${stderr}`);
      }
    } finally {
      await rm(tempRoot, { recursive: true, force: true });
    }
  });

  it("offers automatic setup for Supabase DB only when DATABASE_URL is supplied and redacts anon keys in dry-run", async () => {
    const child = Bun.spawn(["bun", "-e", `
      import { mock, expect } from "bun:test";
      const confirmMock = mock(async () => true);
      mock.module("@clack/prompts", () => ({
        confirm: confirmMock,
        intro() {}, outro() {}, cancel() {}, isCancel: () => false,
        text: async () => "", select: async () => "", password: async () => "",
      }));
      const { promptForAutomaticSetup } = await import("./src/prompts");
      const base = {
        framework: "elysia",
        projectName: "supa-auto",
        dbTarget: "supabase",
        authTarget: "supabase",
        cachingTarget: "none",
        extraPackages: [],
      };
      expect(await promptForAutomaticSetup(base)).toBe(false);
      expect(confirmMock).toHaveBeenCalledTimes(0);

      const autoDbUrl = "postgresql://postgres:" + ["fixture", "pw"].join("-") + "@db.example.invalid:5432/postgres";
      expect(await promptForAutomaticSetup({ ...base, supabaseDbUrl: autoDbUrl })).toBe(true);
      expect(confirmMock).toHaveBeenCalledTimes(1);
    `], { stderr: "pipe", stdout: "ignore" });
    const [code, stderr] = await Promise.all([child.exited, new Response(child.stderr).text()]);
    if (code !== 0) throw new Error(stderr);

    const dryRunDbToken = ["fixture", "dryrun", "db"].join("-");
    const dryRunDbUrl = `postgresql://postgres:${dryRunDbToken}@db.example.invalid:5432/postgres`;
    const dryRunAnonKey = ["fixture", "dryrun", "anon"].join("-");
    const dryRunProc = Bun.spawn({
      cmd: [
        "bun", "run", join(process.cwd(), "src/index.ts"),
        "--yes",
        "--dry-run",
        "--show-diff",
        "--name", "dry-run-supa",
        "--framework", "monorepo",
        "--frontend", "react",
        "--backend", "elysia",
        "--db", "supabase",
        "--auth", "supabase",
        "--supabase-db-url", dryRunDbUrl,
        "--supabase-url", "https://demo.example.invalid",
        "--supabase-anon-key", dryRunAnonKey,
      ],
      stdout: "pipe",
      stderr: "pipe",
      env: { ...process.env, NO_COLOR: "1" },
    });
    const [exitCode, stdout, dryErr] = await Promise.all([
      dryRunProc.exited,
      new Response(dryRunProc.stdout).text(),
      new Response(dryRunProc.stderr).text(),
    ]);
    if (exitCode !== 0) throw new Error(dryErr);
    expect(stdout).toContain("SUPABASE_ANON_KEY=<redacted>");
    expect(stdout).toContain("VITE_SUPABASE_ANON_KEY=<redacted>");
    expect(stdout).toContain("DATABASE_URL=<redacted>");
    expect(stdout).not.toContain(dryRunAnonKey);
    expect(stdout).not.toContain(dryRunDbToken);
  });

  it("shows a local-only privacy notice, masks Supabase DB URLs, skips DIRECT_URL for Session Pooler, and surfaces IPv6 P1001 hints", async () => {
    for (const poolerMode of ["session", "transaction"] as const) {
      const child = Bun.spawn(["bun", "-e", `
        import { mock, expect } from "bun:test";
        process.argv.push("--ci", "none");
        const mode = ${JSON.stringify(poolerMode)};
        const dbToken = ["fixture", "supa", "token"].join("-");
        const sessionUrl = "postgresql://postgres:" + dbToken + "@aws-0-region.pooler.example.invalid:5432/postgres";
        const txUrl = "postgresql://postgres:" + dbToken + "@aws-0-region.pooler.example.invalid:6543/postgres?pgbouncer=true";
        const selections = ["custom", "backend", "express", "supabase", "supabase", "none", "standard"];
        const texts = ["supa-ux-app", "https://demo.example.invalid"];
        const confirms = [false, false, false, false]; // zod, helmet, cors, includeAdmin
        const passwordAnswers = mode === "session"
          ? [sessionUrl, "anon-key-demo"]
          : [txUrl, sessionUrl, "anon-key-demo"];
        const password = mock(async () => passwordAnswers.shift());
        mock.module("@clack/prompts", () => ({
          text: async () => texts.shift(),
          select: async () => selections.shift(),
          confirm: async () => confirms.shift(),
          password,
          intro() {}, outro() {}, cancel() {}, isCancel: () => false,
        }));
        const { promptForProjectOptions } = await import("./src/prompts");
        const result = await promptForProjectOptions();
        if (mode === "session") {
          expect(password).toHaveBeenCalledTimes(2);
          expect(result.supabaseDbUrl).toBe(sessionUrl);
          expect(result.supabaseDirectUrl).toBeUndefined();
        } else {
          expect(password).toHaveBeenCalledTimes(3);
          expect(result.supabaseDbUrl).toBe(txUrl);
          expect(result.supabaseDirectUrl).toBe(sessionUrl);
        }
      `], { stderr: "pipe", stdout: "pipe" });
      const [code, stdout, stderr] = await Promise.all([
        child.exited,
        new Response(child.stdout).text(),
        new Response(child.stderr).text(),
      ]);
      if (code !== 0) throw new Error(`Mode ${poolerMode} failed:\n${stderr}`);
      expect(stdout).toContain("Privacy note:");
      expect(stdout).toContain(".env");
      expect(stdout).toContain("AI-assisted development");
      // Privacy note should only be printed once per session even when both DB and Auth are Supabase
      expect(stdout.match(/Privacy note:/g)?.length).toBe(1);
    }

    const { formatCommandFailure } = await import("../src/cli");
    const formatted = formatCommandFailure(
      ["bun", "run", "db:push"],
      1,
      "Error: P1001: Can't reach database server at `db.demo.supabase.co:5432`",
    );
    expect(formatted).toContain("IPv6");
    expect(formatted).toContain("Session Pooler");
    expect(formatted).not.toContain("npm registry access");
  });

  it.each(["express", "hono", "elysia"] as const)(
    "enforces persisted DB roles in requireRole for %s across local, supabase, and clerk",
    async (framework) => {
      for (const authTarget of ["local", "supabase", "clerk"] as const) {
        const plan = await build(framework, { authTarget });
        const middlewareFile = plan.files.find((f) => f.path === "src/middlewares/auth.middleware.ts")?.content;
        const errorFile = plan.files.find((f) => f.path === "src/middlewares/error.middleware.ts")?.content;
        expect(middlewareFile).toBeDefined();
        expect(errorFile).toBeDefined();
        expect(middlewareFile).toContain("prisma.user.findUnique");

        const tempRoot = await mkdtemp(join(tmpdir(), `qwykz-role-${framework}-${authTarget}-`));
        try {
          await mkdir(join(tempRoot, "src/middlewares"), { recursive: true });
          await mkdir(join(tempRoot, "src/lib"), { recursive: true });
          const mwPath = join(tempRoot, "src/middlewares/auth.middleware.ts");
          const prismaPath = join(tempRoot, "src/lib/prisma.ts");
          await writeFile(join(tempRoot, "src/middlewares/error.middleware.ts"), errorFile!);
          await writeFile(join(tempRoot, "src/lib/prisma.ts"), "export const prisma = {};\n");
          await writeFile(mwPath, middlewareFile!);

          const child = Bun.spawn(["bun", "-e", `
            import { expect, mock } from "bun:test";
            const framework = ${JSON.stringify(framework)};
            let currentRole: string | null = "ADMIN";
            const queries: string[] = [];
            mock.module(${JSON.stringify(prismaPath)}, () => ({
              prisma: {
                user: {
                  findUnique: async (args: any) => {
                    queries.push(args.where.id);
                    return currentRole ? { role: currentRole } : null;
                  },
                },
              },
            }));
            mock.module("jsonwebtoken", () => ({
              verify: () => ({ sub: "u-1", role: "ADMIN" }),
            }));
            mock.module("@supabase/supabase-js", () => ({
              createClient: () => ({
                auth: {
                  getUser: async () => ({ data: { user: { id: "u-1", role: "authenticated" } }, error: null }),
                },
              }),
            }));
            mock.module("@clerk/express", () => ({
              clerkMiddleware: () => (_req: any, _res: any, next: any) => next(),
              getAuth: () => ({ userId: "u-1", sessionClaims: {} }),
            }));
            mock.module("@clerk/backend", () => ({
              verifyToken: async () => ({ sub: "u-1" }),
            }));
            mock.module("elysia", () => ({
              Elysia: class MockElysia {
                _beforeHandle: any;
                derive() { return this; }
                use() { return this; }
                onBeforeHandle(fn: any) { this._beforeHandle = fn; return this; }
                as() { return this; }
              },
            }));

            const { requireRole } = await import(${JSON.stringify(mwPath)});
            const tokenRoleClaim = ${authTarget === "supabase" ? '"authenticated"' : authTarget === "clerk" ? '"user"' : '"ADMIN"'};

            async function invoke(roleInDb: string | null) {
              currentRole = roleInDb;
              if (framework === "express") {
                const handler = requireRole(["ADMIN"]);
                let passed: unknown = "unset";
                const req = { user: { id: "u-1", role: tokenRoleClaim } };
                await handler(req, {}, (err?: unknown) => { passed = err; });
                return passed === undefined ? 200 : (passed as { statusCode: number }).statusCode;
              }
              if (framework === "hono") {
                const handler = requireRole(["ADMIN"]);
                let nextCalled = false;
                const vars = new Map<string, any>([["user", { id: "u-1", role: tokenRoleClaim }]]);
                const c = { get: (k: string) => vars.get(k), set: (k: string, v: any) => vars.set(k, v) };
                try {
                  await handler(c, async () => { nextCalled = true; });
                  return nextCalled ? 200 : 500;
                } catch (err) {
                  return (err as { statusCode: number }).statusCode;
                }
              }
              const guard = requireRole(["ADMIN"]);
              try {
                await guard._beforeHandle({ user: { id: "u-1", role: tokenRoleClaim } });
                return 200;
              } catch (err) {
                return (err as { statusCode: number }).statusCode;
              }
            }

            expect(await invoke("ADMIN")).toBe(200);
            expect(await invoke("USER")).toBe(403);
            expect(await invoke(null)).toBe(403);
            expect(queries).toEqual(["u-1", "u-1", "u-1"]);
          `], {
            stderr: "pipe",
            stdout: "pipe",
            env: {
              ...process.env,
              JWT_SECRET: "fixture-jwt-secret",
              SUPABASE_URL: "https://demo.example.invalid",
              SUPABASE_ANON_KEY: "fixture-anon-key",
            },
          });
          const [code, stderr] = await Promise.all([child.exited, new Response(child.stderr).text()]);
          if (code !== 0) throw new Error(`${framework}/${authTarget} failed:\n${stderr}`);
        } finally {
          await rm(tempRoot, { recursive: true, force: true });
        }
      }
    },
  );

  it("wires managedAuth create-user fields, mount selector, and post-login backend checks in React and Vue templates", async () => {
    for (const frontend of ["react", "vue"] as const) {
      for (const authTarget of ["supabase", "clerk"] as const) {
        const plan = await build(frontend, { authTarget, adminModule: true });
        const files = new Map(plan.files.map(({ path, content }) => [path, content]));
        const app = files.get(frontend === "react" ? "src/App.tsx" : "src/App.vue")!;
        const panel = files.get(frontend === "react" ? "src/components/AdminPanel.tsx" : "src/components/AdminPanel.vue")!;
        const html = files.get("index.html")!;
        const entry = files.get(frontend === "react" ? "src/main.tsx" : "src/main.ts")!;
        expect(app).toContain(frontend === "react" ? "managedAuth={true}" : ':managed-auth="true"');
        expect(panel).toContain("Provider user ID");
        if (frontend === "react") {
          expect(html).toContain('<div id="root"></div>');
          expect(entry).toContain('getElementById("root")');
        } else {
          expect(html).toContain('<div id="app"></div>');
          expect(entry).toContain("mount('#app')");
          expect(app).toContain("watch(");
        }
      }
    }
  });

  it("uses non-redirecting clerkMiddleware in Express Clerk auth middleware so unauthenticated API calls return 401", async () => {
    const plan = await build("express", { authTarget: "clerk", adminModule: true });
    const mw = plan.files.find((f) => f.path === "src/middlewares/auth.middleware.ts")?.content ?? "";
    expect(mw).toContain("clerkMiddleware");
    expect(mw).not.toContain("requireAuth");

    const tempRoot = await mkdtemp(join(tmpdir(), "qwykz-express-clerk-401-"));
    try {
      await mkdir(join(tempRoot, "src/lib"), { recursive: true });
      await mkdir(join(tempRoot, "src/middlewares"), { recursive: true });
      for (const file of plan.files) {
        if (file.path === "src/middlewares/auth.middleware.ts" || file.path === "src/middlewares/error.middleware.ts") {
          await writeFile(join(tempRoot, file.path), file.content, "utf8");
        }
      }
      await writeFile(join(tempRoot, "src/lib/prisma.ts"), "export const prisma = { user: { findUnique: async () => null } };\n", "utf8");

      const child = Bun.spawn(["bun", "-e", `
        import { mock } from "bun:test";
        mock.module("@clerk/express", () => ({
          clerkMiddleware: () => (_req: any, _res: any, next: any) => next(),
          getAuth: () => ({ userId: null, sessionClaims: {} }),
        }));
        const { authMiddleware } = await import(${JSON.stringify(join(tempRoot, "src/middlewares/auth.middleware.ts"))});
        let passed: unknown = null;
        await new Promise<void>((resolve) => {
          authMiddleware({ headers: {} } as any, {} as any, (err?: unknown) => {
            passed = err;
            resolve();
          });
        });
        if (!(passed instanceof Error) || (passed as any).statusCode !== 401) {
          throw new Error("Expected 401 HttpError, got " + String(passed));
        }
      `], { stderr: "pipe", stdout: "pipe" });
      const [code, stderr] = await Promise.all([child.exited, new Response(child.stderr).text()]);
      if (code !== 0) throw new Error(`Express Clerk 401 check failed:\n${stderr}`);
    } finally {
      await rm(tempRoot, { recursive: true, force: true });
    }
  });
});
