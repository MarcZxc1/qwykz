import { describe, expect, it } from "bun:test";
import { generateGitHubCiWorkflow } from "../src/ci";
import { buildScaffoldPlan } from "../src/generator";
import type { ProjectOptions } from "../src/types";

function makeOptions(overrides: Partial<ProjectOptions> = {}): ProjectOptions {
  return {
    framework: "express",
    projectName: "ci-test-app",
    dbTarget: "local",
    authTarget: "local",
    cachingTarget: "none",
    extraPackages: [],
    dbPort: 54321,
    redisPort: 63791,
    ciTarget: "github",
    ...overrides,
  };
}

describe("GitHub Actions CI Workflow Generator", () => {
  it("generates a Bun + Prisma CI workflow for Express, Hono, and Elysia", () => {
    for (const framework of ["express", "hono", "elysia"] as const) {
      const yaml = generateGitHubCiWorkflow(makeOptions({ framework }));
      expect(yaml).toContain("name: CI");
      expect(yaml).toContain("actions/checkout@v4");
      expect(yaml).toContain("oven-sh/setup-bun@v2");
      expect(yaml).toContain("bun install");
      expect(yaml).toContain("bun run db:generate");
      expect(yaml).toContain("bun run typecheck");
      expect(yaml).toContain("bun test");
      expect(yaml).toContain("bun run build");
    }
  });

  it("generates a Rust Axum CI workflow with fmt, clippy, and test", () => {
    const yaml = generateGitHubCiWorkflow(makeOptions({ framework: "rust" }));
    expect(yaml).toContain("dtolnay/rust-toolchain@stable");
    expect(yaml).toContain("Swatinem/rust-cache@v2");
    expect(yaml).toContain("cargo fmt --check");
    expect(yaml).toContain("cargo clippy --all-targets -- -D warnings");
    expect(yaml).toContain("cargo test");
  });

  it("generates a Go Fiber CI workflow with vet, test, and build", () => {
    const yaml = generateGitHubCiWorkflow(makeOptions({ framework: "go" }));
    expect(yaml).toContain("actions/setup-go@v5");
    expect(yaml).toContain("go-version-file: go.mod");
    expect(yaml).toContain("cache-dependency-path: go.sum");
    expect(yaml).toContain("if [ ! -f go.sum ]; then");
    expect(yaml.indexOf("go mod tidy")).toBeGreaterThan(-1);
    expect(yaml.indexOf("go mod tidy")).toBeLessThan(yaml.indexOf("go vet ./..."));
    expect(yaml).toContain("go vet ./...");
    expect(yaml).toContain("go test -v ./...");
    expect(yaml).toContain("go build ./...");
  });

  it("generates a Python FastAPI CI workflow with ruff and pytest", () => {
    const yaml = generateGitHubCiWorkflow(makeOptions({ framework: "python" }));
    expect(yaml).toContain("actions/setup-python@v5");
    expect(yaml).toContain("pip install -r requirements.txt");
    expect(yaml).toContain("ruff check .");
    expect(yaml).toContain('DATABASE_URL: "postgresql://postgres:postgres@localhost:5432/ci_test"');
    expect(yaml).toContain('JWT_SECRET: "qwykz-ci-placeholder-for-import-checks"');
    expect(yaml).toContain("pytest");
  });

  it("generates a Laravel CI workflow with PHP setup, Composer, and artisan test", () => {
    const yaml = generateGitHubCiWorkflow(makeOptions({ framework: "laravel" }));
    expect(yaml).toContain("shivammathur/setup-php@v2");
    expect(yaml).toContain("php-version-file: .php-version");
    expect(yaml).toContain("composer install");
    expect(yaml).toContain("php artisan key:generate");
    expect(yaml).toContain("php artisan test");
  });

  it("generates a Next.js CI workflow with Prisma generate, typecheck, test, and build", () => {
    const yaml = generateGitHubCiWorkflow(makeOptions({ framework: "nextjs" }));
    expect(yaml).toContain("oven-sh/setup-bun@v2");
    expect(yaml).toContain("bun run db:generate");
    expect(yaml).toContain("bunx tsc --noEmit");
    expect(yaml).toContain("bun test");
    expect(yaml).toContain("bun run build");
  });

  it("generates Vite SPA CI workflows for React and Vue", () => {
    for (const framework of ["react", "vue"] as const) {
      const yaml = generateGitHubCiWorkflow(
        makeOptions({ framework, authTarget: "supabase" }),
      );
      expect(yaml).toContain("oven-sh/setup-bun@v2");
      expect(yaml).toContain("bun install");
      expect(yaml).toContain("bun run typecheck");
      expect(yaml).toContain("bun run build");
      expect(yaml).not.toContain("db:generate");
    }
  });

  it("generates parallel frontend and backend jobs for fullstack monorepos", () => {
    const reactRust = generateGitHubCiWorkflow(
      makeOptions({
        framework: "monorepo",
        frontendFramework: "react",
        backendFramework: "rust",
        dbTarget: "docker",
      }),
    );
    expect(reactRust).toContain("jobs:");
    expect(reactRust).toContain("  frontend:");
    expect(reactRust).toContain("  backend:");
    expect(reactRust).toContain("working-directory: frontend");
    expect(reactRust).toContain("working-directory: backend");
    expect(reactRust).toContain("bun run typecheck");
    expect(reactRust).toContain("bun run build");
    expect(reactRust).toContain("cargo fmt --check");
    expect(reactRust).toContain("cargo clippy --all-targets -- -D warnings");
    expect(reactRust).toContain("cargo test");

    const vueHono = generateGitHubCiWorkflow(
      makeOptions({
        framework: "monorepo",
        frontendFramework: "vue",
        backendFramework: "hono",
        dbTarget: "docker",
      }),
    );
    expect(vueHono).toContain("  frontend:");
    expect(vueHono).toContain("  backend:");
    expect(vueHono).toContain("working-directory: frontend");
    expect(vueHono).toContain("working-directory: backend");
    expect(vueHono).toContain("bun run db:generate");
    expect(vueHono).toContain("bun test");
  });

  it("handles monorepo with Go, Python, and Laravel backends with scoped working directories", () => {
    const goMono = generateGitHubCiWorkflow(
      makeOptions({
        framework: "monorepo",
        frontendFramework: "react",
        backendFramework: "go",
      }),
    );
    expect(goMono).toContain("go-version-file: backend/go.mod");
    expect(goMono).toContain("cache-dependency-path: backend/go.sum");
    expect(goMono).toContain("working-directory: backend");
    expect(goMono).toContain("go test -v ./...");

    const pyMono = generateGitHubCiWorkflow(
      makeOptions({
        framework: "monorepo",
        frontendFramework: "react",
        backendFramework: "python",
      }),
    );
    expect(pyMono).toContain("cache-dependency-path: backend/requirements.txt");
    expect(pyMono).toContain("working-directory: backend");
    expect(pyMono).toContain("ruff check .");

    const laravelMono = generateGitHubCiWorkflow(
      makeOptions({
        framework: "monorepo",
        frontendFramework: "vue",
        backendFramework: "laravel",
      }),
    );
    expect(laravelMono).toContain("working-directory: backend");
    expect(laravelMono).toContain("php-version-file: backend/.php-version");
    expect(laravelMono).toContain("php artisan test");
  });

  it("parses as valid YAML without unresolved placeholders across all supported stacks", () => {
    const frameworks = [
      makeOptions({ framework: "express" }),
      makeOptions({ framework: "hono" }),
      makeOptions({ framework: "elysia" }),
      makeOptions({ framework: "nextjs" }),
      makeOptions({ framework: "nextjs", authTarget: "supabase" }),
      makeOptions({ framework: "nextjs", authTarget: "clerk" }),
      makeOptions({ framework: "react", authTarget: "supabase" }),
      makeOptions({ framework: "vue", authTarget: "clerk" }),
      makeOptions({ framework: "python" }),
      makeOptions({ framework: "go" }),
      makeOptions({ framework: "rust" }),
      makeOptions({ framework: "laravel" }),
      makeOptions({
        framework: "monorepo",
        frontendFramework: "react",
        backendFramework: "rust",
      }),
      makeOptions({
        framework: "monorepo",
        frontendFramework: "vue",
        backendFramework: "express",
      }),
      makeOptions({ framework: "custom-plugin-stack" }),
    ];

    for (const opts of frameworks) {
      const yaml = generateGitHubCiWorkflow(opts);
      expect(yaml).not.toMatch(/\{\{[A-Z][A-Z0-9_]*\}\}/);

      const parsed = Bun.YAML.parse(yaml) as {
        name: string;
        on: { push: unknown; pull_request: unknown };
        jobs: Record<string, { "runs-on": string; steps: unknown[] }>;
      };
      expect(parsed.name).toBe("CI");
      expect(parsed.on.push).toBeDefined();
      expect(parsed.on.pull_request).toBeDefined();

      const jobEntries = Object.entries(parsed.jobs);
      expect(jobEntries.length).toBe(opts.framework === "monorepo" ? 2 : 1);
      for (const [, job] of jobEntries) {
        expect(job["runs-on"]).toBe("ubuntu-latest");
        expect(Array.isArray(job.steps)).toBe(true);
        expect(job.steps.length).toBeGreaterThanOrEqual(3);
      }
    }
  });
});

describe("ScaffoldPlan CI integration", () => {
  it("preserves uppercase Rust role values for API responses and PostgreSQL", async () => {
    const plan = await buildScaffoldPlan(makeOptions({ framework: "rust" }));
    const models = plan.files.find((file) => file.path === "src/db/models.rs")?.content;
    expect(models).toContain('#[serde(rename_all = "UPPERCASE")]');
    expect(models).toContain('#[sqlx(type_name = "user_role", rename_all = "UPPERCASE")]');
    expect(models).toContain("    Admin,");
  });

  it("keeps the administrator guard on the generated Rust users handler with Redis", async () => {
    const plan = await buildScaffoldPlan(makeOptions({ framework: "rust", cachingTarget: "docker" }));
    const handler = plan.files.find((file) => file.path === "src/api/handlers/users.rs")?.content;
    expect(handler).toContain("RequireAdmin(_claims): RequireAdmin");
    expect(handler).toContain("get_multiplexed_async_connection");
  });

  it("installs SQLAlchemy's asyncio dependency for the FastAPI import check", async () => {
    const plan = await buildScaffoldPlan(makeOptions({ framework: "python" }));
    const requirements = plan.files.find((file) => file.path === "requirements.txt")?.content;
    expect(requirements?.split("\n")).toContain("sqlalchemy[asyncio]");
  });

  it("omits .github/workflows/ci.yml when ciTarget is not set or none", async () => {
    const planDefault = await buildScaffoldPlan(makeOptions({ ciTarget: undefined }));
    expect(planDefault.files.some((f) => f.path === ".github/workflows/ci.yml")).toBe(false);

    const planNone = await buildScaffoldPlan(makeOptions({ ciTarget: "none" }));
    expect(planNone.files.some((f) => f.path === ".github/workflows/ci.yml")).toBe(false);
  });

  it("includes .github/workflows/ci.yml, manifest attribution, checksum, and AGENTS.md note when ciTarget is github", async () => {
    const plan = await buildScaffoldPlan(
      makeOptions({ framework: "rust", ciTarget: "github", recordPrompts: true }),
    );

    const ciFile = plan.files.find((f) => f.path === ".github/workflows/ci.yml");
    expect(ciFile).toBeDefined();
    expect(ciFile!.content).toContain("cargo test");
    expect(ciFile!.content).toContain("cargo clippy --all-targets -- -D warnings");
    expect(ciFile!.content).toContain("cargo fmt --check");

    const manifestFile = plan.files.find((f) => f.path === ".qwykz-manifest.json");
    expect(manifestFile).toBeDefined();
    const manifest = JSON.parse(manifestFile!.content);
    expect(manifest.scaffold.ciTarget).toBe("github");
    expect(manifest.promptAnswers.ciTarget).toBe("github");
    expect(manifest.templates.checksums[".github/workflows/ci.yml"]).toMatch(/^sha256:/);

    const agentsFile = plan.files.find((f) => f.path === "AGENTS.md");
    expect(agentsFile).toBeDefined();
    expect(agentsFile!.content).toContain("ci.yml");
    expect(agentsFile!.content).toContain("github");
  });

  it("preserves .github/workflows/ci.yml when combined with --learn mode", async () => {
    const plan = await buildScaffoldPlan(
      makeOptions({ framework: "hono", ciTarget: "github", learn: true }),
    );
    const ciFile = plan.files.find((f) => f.path === ".github/workflows/ci.yml");
    expect(ciFile).toBeDefined();
    expect(ciFile!.content).toContain("bun run typecheck");
    expect(ciFile!.content).toContain("bun run build");
  });
});
