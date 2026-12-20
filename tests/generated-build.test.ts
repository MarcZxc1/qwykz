import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildScaffoldPlan, writePlan } from "../src/generator";
import type { ProjectOptions } from "../src/types";

const enabled = process.env.QWYKZ_RUN_GENERATED_BUILDS === "1";
const buildAdmin = process.env.QWYKZ_BUILD_ADMIN === "1";
const adminAuthTarget = process.env.QWYKZ_BUILD_ADMIN_AUTH;
const filter = process.env.QWYKZ_BUILD_FILTER;
const frameworks = ["express", "hono", "elysia", "react", "vue", "nextjs", "monorepo"];
if (enabled && filter && !frameworks.includes(filter)) throw new Error(`Unknown build filter: ${filter}`);
if (adminAuthTarget && !["local", "supabase", "clerk"].includes(adminAuthTarget)) {
  throw new Error(`Unknown Admin build auth target: ${adminAuthTarget}`);
}

async function run(cmd: string[], cwd: string) {
  const child = Bun.spawn({
    cmd, cwd, stdout: "pipe", stderr: "pipe",
    env: {
      ...process.env,
      NEXT_TELEMETRY_DISABLED: "1",
      DATABASE_URL: "postgresql://postgres:postgres@localhost:5432/build_check",
      JWT_SECRET: "build-check-placeholder-not-a-deployed-secret",
      NEXT_PUBLIC_SUPABASE_URL: "https://build-check.supabase.co",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "build-check-placeholder",
      SUPABASE_URL: "https://build-check.supabase.co",
      SUPABASE_ANON_KEY: "build-check-placeholder",
      NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: `pk_test_${btoa("build-check.clerk.accounts.dev$")}`,
    },
  });
  const timeout = setTimeout(() => child.kill(), 240_000);
  try {
    const [code, stdout, stderr] = await Promise.all([
      child.exited, new Response(child.stdout).text(), new Response(child.stderr).text(),
    ]);
    if (code !== 0) throw new Error(`${cmd.join(" ")} exited ${code}\n${stdout.slice(-8000)}\n${stderr.slice(-8000)}`);
  } finally {
    clearTimeout(timeout);
  }
}

for (const framework of frameworks) {
  const authTargets = buildAdmin
    ? [(adminAuthTarget ?? "local") as "local" | "supabase" | "clerk"]
    : ["local", "supabase", "clerk"] as const;
  for (const authTarget of authTargets) {
    if (framework === "monorepo" && authTarget !== "local") continue;
    const runner = enabled && (!filter || filter === framework) ? test : test.skip;
    runner(`generated build: ${framework} with ${authTarget} auth installs, typechecks, and builds`, async () => {
      const root = await mkdtemp(join(tmpdir(), "qwykz-build-"));
      try {
        const options: ProjectOptions = {
          projectName: "build-check", framework, authTarget,
          dbTarget: "local", cachingTarget: "none",
          extraPackages: ["cors", "helmet", "zod"],
          ...(buildAdmin ? { adminModule: true } : {}),
          ...(framework === "monorepo" ? { frontendFramework: "react", backendFramework: "hono" } : {}),
        };
        await writePlan(await buildScaffoldPlan(options), root);
        const project = join(root, options.projectName);
        await run(["bun", "install"], project);
        await run(["bun", "audit", "--audit-level=high"], project);
        // A second install must accept the lockfile produced by the first.
        await run(["bun", "install", "--frozen-lockfile"], project);
        if (framework === "hono" && authTarget === "clerk") {
          await run(["bun", "-e", `
            import { mock, expect } from "bun:test";
            import { Hono } from "hono";
            mock.module("@clerk/backend", () => ({ verifyToken: async (token) => {
              if (token === "invalid") throw new Error("Invalid token");
              return { sub: token };
            } }));
            mock.module("./src/lib/prisma.ts", () => ({
              prisma: {
                user: {
                  findUnique: async ({ where }) => ({ role: where.id }),
                  findMany: async () => [],
                },
              },
            }));
            const { userRouter } = await import("./src/routes/user.routes.ts");
            const { errorHandler } = await import("./src/middlewares/error.middleware.ts");
            const app = new Hono().onError(errorHandler).route("/api/users", userRouter);
            for (const [token, status] of [[null, 401], ["invalid", 401], ["USER", 403], ["ADMIN", 200]]) {
              const response = await app.request("/api/users", { headers: token ? { authorization: "Bearer " + token } : {} });
              expect(response.status).toBe(status);
            }
          `], project);
        }
        if (framework === "elysia") {
          await run(["bun", "-e", `
            import { mock, expect } from "bun:test";
            import { Elysia } from "elysia";
            mock.module("./src/lib/prisma.ts", () => ({
              prisma: {
                user: {
                  findUnique: async ({ where }) => ({ role: where.id }),
                  findMany: async () => [],
                },
              },
            }));
            const { userRouter } = await import("./src/routes/user.routes.ts");
            const { errorHandler } = await import("./src/middlewares/error.middleware.ts");
            const app = new Elysia().onError(errorHandler).get("/api/health", () => "ok").use(userRouter);
            expect((await app.handle(new Request("http://localhost/api/health"))).status).toBe(200);
            expect((await app.handle(new Request("http://localhost/api/users/"))).status).toBe(401);
            ${authTarget === "local" ? `const { sign } = await import("jsonwebtoken");
            for (const [role, status] of [["USER", 403], ["ADMIN", 200]]) {
              const token = sign({ sub: role, role }, process.env.JWT_SECRET);
              const response = await app.handle(new Request("http://localhost/api/users/", { headers: { authorization: "Bearer " + token } }));
              expect(response.status).toBe(status);
            }` : ""}
          `], project);
        }
        if (framework === "nextjs" && authTarget !== "local") {
          await run(["bun", "-e", `
            import { mock, expect } from "bun:test";
            mock.module("@clerk/backend", () => ({ verifyToken: async (token) => {
              if (token === "invalid") throw new Error("Invalid token");
              return { sub: token };
            } }));
            mock.module("@supabase/supabase-js", () => ({ createClient: () => ({ auth: { getUser: async (token) => ({
              data: { user: token === "invalid" ? null : { id: token } }, error: token === "invalid" ? new Error("Invalid token") : null,
            }) } }) }));
            let role = "USER";
            mock.module("./lib/prisma.ts", () => ({ prisma: { user: { findUnique: async ({ where }) =>
              where.id === "account" ? { id: where.id, role } : null,
            } } }));
            const { GET } = await import("./app/api/me/route.ts");
            const request = token => new Request("http://localhost/api/me", { headers: token ? { authorization: "Bearer " + token } : {} });
            for (const [token, status] of [[null, 401], ["invalid", 401], ["account", 200]]) {
              expect((await GET(request(token))).status).toBe(status);
            }
            ${buildAdmin ? `
              const { requireAdmin } = await import("./lib/admin.ts");
              expect((await requireAdmin(request(null))).status).toBe(401);
              expect((await requireAdmin(request("missing"))).status).toBe(403);
              expect((await requireAdmin(request("account"))).status).toBe(403);
              role = "ADMIN";
              expect((await requireAdmin(request("account"))).id).toBe("account");
              role = "USER";
              expect((await requireAdmin(request("account"))).status).toBe(403);
            ` : ""}
          `], project);
        }
        if (buildAdmin && authTarget === "local" && ["express", "hono", "elysia"].includes(framework)) {
          await run(["bun", "-e", `
            import { mock, expect } from "bun:test";
            const users = new Map([
              ["admin", { id: "admin", email: "admin@example.com", name: "Admin", role: "ADMIN", createdAt: new Date() }],
              ["regular", { id: "regular", email: "regular@example.com", name: "Regular", role: "USER", createdAt: new Date() }],
            ]);
            mock.module("./src/lib/prisma.ts", () => ({
              prisma: { user: {
                findUnique: async ({ where }) => {
                  if (where.id) return users.get(where.id) ?? null;
                  if (where.email) return [...users.values()].find((u) => u.email === where.email) ?? null;
                  return null;
                },
                count: async () => users.size,
                findMany: async () => [...users.values()],
                create: async ({ data }) => {
                  const created = { id: "new-user-1", email: data.email, name: data.name ?? null, role: data.role, createdAt: new Date() };
                  users.set(created.id, created);
                  return created;
                },
              } }
            }));
            const { sign } = await import("jsonwebtoken");
            const secret = process.env.JWT_SECRET;
            const regularToken = sign({ sub: "regular", role: "USER" }, secret);
            const adminToken = sign({ sub: "admin", role: "ADMIN" }, secret);
            const createPayload = JSON.stringify({ name: "New Member", email: "NewMember@Example.com", password: "NewPassword123!", role: "USER" });
            const badPayload = JSON.stringify({ name: "A", email: "bad", password: "short", role: "SUPERADMIN" });
            ${framework === "express" ? `
              const express = (await import("express")).default;
              const { adminRouter } = await import("./src/routes/admin.routes.ts");
              const { errorHandler } = await import("./src/middlewares/error.middleware.ts");
              const app = express();
              app.use(express.json());
              app.use("/api/admin", adminRouter);
              app.use(errorHandler);
              const server = app.listen(0);
              const { port } = server.address();
              const request = (token, path = "/stats", init = {}) => fetch("http://127.0.0.1:" + port + "/api/admin" + path, {
                ...init,
                headers: { ...(init.headers || {}), ...(token ? { authorization: "Bearer " + token } : {}) }
              });
              expect((await request(null)).status).toBe(401);
              expect((await request("invalid")).status).toBe(401);
              expect((await request(regularToken)).status).toBe(403);
              expect((await request(adminToken)).status).toBe(200);
              const created = await request(adminToken, "/users", { method: "POST", headers: { "content-type": "application/json" }, body: createPayload });
              expect(created.status).toBe(201);
              const createdBody = await created.json();
              expect(createdBody.user.email).toBe("newmember@example.com");
              expect(createdBody.user.password).toBeUndefined();
              const dup = await request(adminToken, "/users", { method: "POST", headers: { "content-type": "application/json" }, body: createPayload });
              expect(dup.status).toBe(409);
              const invalid = await request(adminToken, "/users", { method: "POST", headers: { "content-type": "application/json" }, body: badPayload });
              expect(invalid.status).toBe(400);
              server.close();
            ` : framework === "hono" ? `
              const { Hono } = await import("hono");
              const { adminRouter } = await import("./src/routes/admin.routes.ts");
              const { errorHandler } = await import("./src/middlewares/error.middleware.ts");
              const app = new Hono().onError(errorHandler).route("/api/admin", adminRouter);
              const request = (token, path = "/stats", init = {}) => app.request("/api/admin" + path, {
                ...init,
                headers: { ...(init.headers || {}), ...(token ? { authorization: "Bearer " + token } : {}) }
              });
              expect((await request(null)).status).toBe(401);
              expect((await request("invalid")).status).toBe(401);
              expect((await request(regularToken)).status).toBe(403);
              expect((await request(adminToken)).status).toBe(200);
              const created = await request(adminToken, "/users", { method: "POST", headers: { "content-type": "application/json" }, body: createPayload });
              expect(created.status).toBe(201);
              const createdBody = await created.json();
              expect(createdBody.user.email).toBe("newmember@example.com");
              expect(createdBody.user.password).toBeUndefined();
              const dup = await request(adminToken, "/users", { method: "POST", headers: { "content-type": "application/json" }, body: createPayload });
              expect(dup.status).toBe(409);
              const invalid = await request(adminToken, "/users", { method: "POST", headers: { "content-type": "application/json" }, body: badPayload });
              expect(invalid.status).toBe(400);
            ` : `
              const { Elysia } = await import("elysia");
              const { adminRouter } = await import("./src/routes/admin.routes.ts");
              const { errorHandler } = await import("./src/middlewares/error.middleware.ts");
              const app = new Elysia().onError(errorHandler).use(adminRouter);
              const request = (token, path = "/stats", init = {}) => app.handle(new Request("http://localhost/api/admin" + path, {
                ...init,
                headers: { ...(init.headers || {}), ...(token ? { authorization: "Bearer " + token } : {}) }
              }));
              expect((await request(null)).status).toBe(401);
              expect((await request("invalid")).status).toBe(401);
              expect((await request(regularToken)).status).toBe(403);
              expect((await request(adminToken)).status).toBe(200);
              const created = await request(adminToken, "/users", { method: "POST", headers: { "content-type": "application/json" }, body: createPayload });
              expect(created.status).toBe(201);
              const createdBody = await created.json();
              expect(createdBody.user.email).toBe("newmember@example.com");
              expect(createdBody.user.password).toBeUndefined();
              const dup = await request(adminToken, "/users", { method: "POST", headers: { "content-type": "application/json" }, body: createPayload });
              expect(dup.status).toBe(409);
              const invalid = await request(adminToken, "/users", { method: "POST", headers: { "content-type": "application/json" }, body: badPayload });
              expect(invalid.status).toBe(400);
            `}
          `], project);
        }
        if (buildAdmin && authTarget === "local" && ["express", "hono", "elysia", "nextjs", "monorepo"].includes(framework)) {
          const provisionCwd = framework === "monorepo" ? join(project, "backend") : project;
          const prismaModule = framework === "nextjs" ? "./lib/prisma.ts" : "./src/lib/prisma.ts";
          await run(["bun", "-e", `
            import { mock, expect } from "bun:test";
            let upserted = null;
            let disconnected = false;
            process.env.QWYKZ_ADMIN_EMAIL = "BuildAdmin@Example.com";
            process.env.QWYKZ_ADMIN_PASSWORD = "BuildAdminPass!123";
            mock.module(${JSON.stringify(prismaModule)}, () => ({
              prisma: {
                user: { upsert: async (args) => { upserted = args; return args.create; } },
                $disconnect: async () => { disconnected = true; },
              },
            }));
            await import("./scripts/provision-admin.ts");
            expect(disconnected).toBe(true);
            expect(upserted?.where?.email).toBe("buildadmin@example.com");
            expect(upserted?.create?.role).toBe("ADMIN");
            expect(upserted?.update?.role).toBe("ADMIN");
            expect(upserted?.create?.password).toBeString();
            expect(upserted?.create?.password).not.toBe("BuildAdminPass!123");
          `], provisionCwd);
        }
        if (["express", "hono", "elysia", "nextjs"].includes(framework) && authTarget === "local") {
          // A profile created without local credentials must never reach the
          // password verifier or authenticate. Run in its own process so module
          // mocks cannot affect other generated applications.
          const next = framework === "nextjs";
          await run(["bun", "-e", `
            import { mock, expect } from "bun:test";
            mock.module(${JSON.stringify(next ? "./lib/prisma.ts" : "./src/lib/prisma.ts")}, () => ({
              prisma: { user: { findUnique: async () => ({ id: "profile", password: null }) } }
            }));
            const controller = await import(${JSON.stringify(next ? "./app/api/auth/login/route.ts" : "./src/controllers/auth.controller.ts")});
            const body = { email: "profile@example.com", password: "wrong-password" };
            ${next
              ? 'const response = await controller.POST(new Request("http://localhost/api/auth/login", { method: "POST", body: JSON.stringify(body) })); expect(response.status).toBe(401);'
              : `try {
                  await controller.login(${framework === "hono" ? '{ req: { json: async () => body } }' : '{ body }'});
                  throw new Error("Passwordless profile authenticated");
                } catch (error) { expect(error.statusCode).toBe(401); }`}
          `], project);
        }
        for (const relative of framework === "monorepo" ? ["backend", "frontend"] : [""]) {
          const cwd = join(project, relative);
          await run(["bun", "run", "--bun", framework === "vue" ? "vue-tsc" : "tsc", "--noEmit"], cwd);
          await run(["bun", "run", "build"], cwd);
          expect(await Bun.file(join(cwd, framework === "nextjs" ? ".next/BUILD_ID" : "dist/index.js")).exists() ||
            await Bun.file(join(cwd, "dist/index.html")).exists()).toBe(true);
        }
      } finally {
        await rm(root, { recursive: true, force: true });
      }
    }, 600_000);
  }
}
