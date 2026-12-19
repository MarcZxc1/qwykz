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
      expect((await Bun.file(join(project, "routes/console.php")).text())).toContain("qwykz:promote-admin");
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
