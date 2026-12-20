import { describe, test, expect, afterAll } from "bun:test";
import { execSync } from "node:child_process";
import { existsSync, readFileSync, rmSync, mkdirSync, mkdtempSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { buildScaffoldPlan, resolveFrontendApiUrl } from "../src/generator";

const ROOT = import.meta.dir.replace("/tests", "");
const CLI = `bun run ${join(ROOT, "src/index.ts")}`;
const TEST_ROOT = mkdtempSync(join(tmpdir(), "qwykz-full-matrix-"));
const BUN_TMPDIR = join(TEST_ROOT, "bun-tmp");
const RUN_EXTERNAL_BOOTSTRAPS = process.env.QWYKZ_RUN_EXTERNAL_BOOTSTRAPS === "1";

mkdirSync(BUN_TMPDIR, { recursive: true });
process.env.BUN_TMPDIR = BUN_TMPDIR;

function scaffold(name: string, flags: string): boolean {
  try {
    execSync(`${CLI} -y --name ${name} ${flags}`, {
      cwd: TEST_ROOT,
      stdio: "pipe",
      timeout: 120_000,
    });
    return true;
  } catch (e: any) {
    console.error(`Scaffold failed for ${name}: ${e.stderr?.toString() || e.message}`);
    return false;
  }
}

function fileExists(project: string, path: string): boolean {
  return existsSync(join(TEST_ROOT, project, path));
}

function fileContains(project: string, path: string, needle: string): boolean {
  if (!fileExists(project, path)) return false;
  const content = readFileSync(join(TEST_ROOT, project, path), "utf-8");
  return content.includes(needle);
}

function cleanup(project: string) {
  try {
    rmSync(join(TEST_ROOT, project), { recursive: true, force: true });
  } catch {}
}

// Track all projects for cleanup
const allProjects: string[] = [];

afterAll(() => {
  for (const p of allProjects) cleanup(p);
  rmSync(TEST_ROOT, { recursive: true, force: true });
});

// ─── Backend Frameworks × DB Targets ────────────────────────────────────────

describe("Express", () => {
  test("local DB", () => {
    const name = "t-express-local";
    allProjects.push(name);
    expect(scaffold(name, "--framework express --db local")).toBe(true);
    expect(fileExists(name, "src/index.ts")).toBe(true);
    expect(fileExists(name, "prisma/schema.prisma")).toBe(true);
    expect(fileExists(name, "package.json")).toBe(true);
    expect(fileExists(name, ".env")).toBe(true);
    expect(fileContains(name, ".env", "DATABASE_URL")).toBe(true);
    expect(fileContains(name, "package.json", '"dev": "bun --watch src/index.ts"')).toBe(true);
  });

  test("docker DB", () => {
    const name = "t-express-docker";
    allProjects.push(name);
    expect(scaffold(name, "--framework express --db docker")).toBe(true);
    expect(fileExists(name, "docker-compose.yml")).toBe(true);
    expect(fileExists(name, "src/lib/wait-for-postgres.ts")).toBe(true);
    expect(fileContains(name, "package.json", '"db:wait": "bun src/lib/wait-for-postgres.ts"')).toBe(true);
  });

  test("supabase DB", () => {
    const name = "t-express-supa";
    allProjects.push(name);
    expect(scaffold(name, "--framework express --db supabase")).toBe(true);
    expect(fileExists(name, "src/index.ts")).toBe(true);
    expect(fileContains(name, ".env", "YOUR-PROJECT-ID")).toBe(true);
    expect(fileContains(name, "package.json", '"@prisma/client"')).toBe(true);
  });

  test("neon DB", () => {
    const name = "t-express-neon";
    allProjects.push(name);
    expect(scaffold(name, "--framework express --db neon")).toBe(true);
    expect(fileExists(name, "src/index.ts")).toBe(true);
    expect(fileContains(name, ".env", "neon.tech")).toBe(true);
    expect(fileContains(name, ".env", "DIRECT_URL")).toBe(true);
    expect(fileContains(name, "package.json", '"@prisma/client"')).toBe(true);
  });

  test("clerk auth", () => {
    const name = "t-express-clerk";
    allProjects.push(name);
    expect(scaffold(name, "--framework express --auth clerk")).toBe(true);
    expect(fileExists(name, "src/middlewares/auth.middleware.ts")).toBe(true);
    expect(fileContains(name, "package.json", '"@clerk/express"')).toBe(true);
    expect(fileContains(name, "package.json", '"@clerk/clerk-sdk-node"')).toBe(false);
  });

  test("supabase auth", () => {
    const name = "t-express-supabase-auth";
    allProjects.push(name);
    expect(scaffold(name, "--framework express --auth supabase")).toBe(true);
    expect(fileExists(name, "src/middlewares/auth.middleware.ts")).toBe(true);
    expect(fileContains(name, "package.json", '"@supabase/supabase-js"')).toBe(true);
  });

  test("local DB + docker redis", () => {
    const name = "t-express-local-redis";
    allProjects.push(name);
    expect(scaffold(name, "--framework express --db local --caching docker")).toBe(true);
    expect(fileExists(name, "src/lib/redis.ts")).toBe(true);
    expect(fileContains(name, "src/lib/redis.ts", "ioredis")).toBe(true);
    expect(fileContains(name, "package.json", "ioredis")).toBe(true);
  });

  test("local DB + upstash redis", () => {
    const name = "t-express-local-upstash";
    allProjects.push(name);
    expect(scaffold(name, "--framework express --db local --caching upstash")).toBe(true);
    expect(fileExists(name, "src/lib/redis.ts")).toBe(true);
    expect(fileContains(name, "src/lib/redis.ts", "@upstash/redis")).toBe(true);
    expect(fileContains(name, "package.json", "@upstash/redis")).toBe(true);
  });
});

describe("Hono", () => {
  test("local DB", () => {
    const name = "t-hono-local";
    allProjects.push(name);
    expect(scaffold(name, "--framework hono --db local")).toBe(true);
    expect(fileExists(name, "src/index.ts")).toBe(true);
    expect(fileExists(name, "src/routes/auth.routes.ts")).toBe(true);
    expect(fileExists(name, "src/routes/health.routes.ts")).toBe(true);
    expect(fileContains(name, "package.json", '"hono"')).toBe(true);
    expect(fileContains(name, "package.json", '"@prisma/config"')).toBe(true);
    expect(fileContains(name, "src/services/user.service.ts", "select: publicUserSelect")).toBe(true);
  });

  test("docker DB", () => {
    const name = "t-hono-docker";
    allProjects.push(name);
    expect(scaffold(name, "--framework hono --db docker")).toBe(true);
    expect(fileExists(name, "docker-compose.yml")).toBe(true);
  });

  test("supabase DB", () => {
    const name = "t-hono-supa";
    allProjects.push(name);
    expect(scaffold(name, "--framework hono --db supabase")).toBe(true);
    expect(fileContains(name, ".env", "YOUR-PROJECT-ID")).toBe(true);
  });

  test("neon DB", () => {
    const name = "t-hono-neon";
    allProjects.push(name);
    expect(scaffold(name, "--framework hono --db neon")).toBe(true);
    expect(fileContains(name, ".env", "neon.tech")).toBe(true);
    expect(fileContains(name, ".env", "DIRECT_URL")).toBe(true);
  });

  test("clerk auth", () => {
    const name = "t-hono-clerk";
    allProjects.push(name);
    expect(scaffold(name, "--framework hono --auth clerk")).toBe(true);
    expect(fileExists(name, "src/middlewares/auth.middleware.ts")).toBe(true);
    expect(fileContains(name, "package.json", '"@clerk/backend"')).toBe(true);
  });

  test("supabase auth", () => {
    const name = "t-hono-supabase-auth";
    allProjects.push(name);
    expect(scaffold(name, "--framework hono --auth supabase")).toBe(true);
    expect(fileExists(name, "src/middlewares/auth.middleware.ts")).toBe(true);
    expect(fileContains(name, "package.json", '"@supabase/supabase-js"')).toBe(true);
  });
});

describe("Elysia", () => {
  test("local DB", () => {
    const name = "t-elysia-local";
    allProjects.push(name);
    expect(scaffold(name, "--framework elysia --db local")).toBe(true);
    expect(fileExists(name, "src/index.ts")).toBe(true);
    // Verify no template placeholders leaked
    expect(fileContains(name, "src/index.ts", "{{")).toBe(false);
    expect(fileContains(name, "package.json", '"elysia"')).toBe(true);
    expect(fileContains(name, "package.json", '"@prisma/config"')).toBe(true);
    expect(fileContains(name, "src/services/user.service.ts", "select: publicUserSelect")).toBe(true);
  });

  test("docker DB", () => {
    const name = "t-elysia-docker";
    allProjects.push(name);
    expect(scaffold(name, "--framework elysia --db docker")).toBe(true);
    expect(fileExists(name, "docker-compose.yml")).toBe(true);
  });

  test("supabase DB", () => {
    const name = "t-elysia-supa";
    allProjects.push(name);
    expect(scaffold(name, "--framework elysia --db supabase")).toBe(true);
    expect(fileContains(name, ".env", "YOUR-PROJECT-ID")).toBe(true);
  });

  test("neon DB", () => {
    const name = "t-elysia-neon";
    allProjects.push(name);
    expect(scaffold(name, "--framework elysia --db neon")).toBe(true);
    expect(fileContains(name, ".env", "neon.tech")).toBe(true);
    expect(fileContains(name, ".env", "DIRECT_URL")).toBe(true);
  });

  test("clerk auth", () => {
    const name = "t-elysia-clerk";
    allProjects.push(name);
    expect(scaffold(name, "--framework elysia --auth clerk")).toBe(true);
    expect(fileExists(name, "src/middlewares/auth.middleware.ts")).toBe(true);
    expect(fileContains(name, "package.json", '"@clerk/backend"')).toBe(true);
  });

  test("supabase auth", () => {
    const name = "t-elysia-supabase-auth";
    allProjects.push(name);
    expect(scaffold(name, "--framework elysia --auth supabase")).toBe(true);
    expect(fileExists(name, "src/middlewares/auth.middleware.ts")).toBe(true);
    expect(fileContains(name, "package.json", '"@supabase/supabase-js"')).toBe(true);
  });
});

const describeLaravel = RUN_EXTERNAL_BOOTSTRAPS ? describe : describe.skip;

describeLaravel("Laravel", () => {
  test("local DB", () => {
    const name = "t-laravel-local";
    allProjects.push(name);
    expect(scaffold(name, "--framework laravel --db local")).toBe(true);
    expect(fileExists(name, "artisan")).toBe(true);
    expect(fileExists(name, "routes/api.php")).toBe(true);
    expect(fileExists(name, "app/Http/Controllers/Api/AuthController.php")).toBe(true);
  });

  test("docker DB", () => {
    const name = "t-laravel-docker";
    allProjects.push(name);
    expect(scaffold(name, "--framework laravel --db docker")).toBe(true);
    expect(fileExists(name, "docker-compose.yml")).toBe(true);
  });

  test("supabase DB", () => {
    const name = "t-laravel-supa";
    allProjects.push(name);
    expect(scaffold(name, "--framework laravel --db supabase")).toBe(true);
    expect(fileExists(name, ".env")).toBe(true);
  });
});

describe("Next.js", () => {
  test("local DB", () => {
    const name = "t-nextjs-local";
    allProjects.push(name);
    expect(scaffold(name, "--framework nextjs --db local")).toBe(true);
    expect(fileExists(name, "app/api/auth/register/route.ts")).toBe(true);
    expect(fileExists(name, "app/api/auth/login/route.ts")).toBe(true);
    expect(fileExists(name, "app/api/health/route.ts")).toBe(true);
    expect(fileExists(name, "prisma/schema.prisma")).toBe(true);
    expect(fileContains(name, "package.json", '"postinstall": "prisma generate"')).toBe(true);
    expect(fileContains(name, "package.json", '"@prisma/client"')).toBe(true);
  });

  test("docker DB", () => {
    const name = "t-nextjs-docker";
    allProjects.push(name);
    expect(scaffold(name, "--framework nextjs --db docker")).toBe(true);
    expect(fileExists(name, "docker-compose.yml")).toBe(true);
  });

  test("supabase DB", () => {
    const name = "t-nextjs-supa";
    allProjects.push(name);
    expect(scaffold(name, "--framework nextjs --db supabase")).toBe(true);
    expect(fileContains(name, ".env", "supabase")).toBe(true);
    expect(fileContains(name, "package.json", '"@prisma/client"')).toBe(true);
  });

  test("neon DB", () => {
    const name = "t-nextjs-neon";
    allProjects.push(name);
    expect(scaffold(name, "--framework nextjs --db neon")).toBe(true);
    expect(fileExists(name, "app/api/health/route.ts")).toBe(true);
    expect(fileContains(name, ".env", "neon.tech")).toBe(true);
    expect(fileContains(name, ".env", "DIRECT_URL")).toBe(true);
    expect(fileContains(name, "package.json", '"@prisma/client"')).toBe(true);
  });

  test("clerk auth", () => {
    const name = "t-nextjs-clerk";
    allProjects.push(name);
    expect(scaffold(name, "--framework nextjs --auth clerk")).toBe(true);
    expect(fileExists(name, "middleware.ts")).toBe(true);
    expect(fileContains(name, "package.json", '"@clerk/nextjs"')).toBe(true);
  });

  test("supabase auth", () => {
    const name = "t-nextjs-supabase-auth";
    allProjects.push(name);
    expect(scaffold(name, "--framework nextjs --auth supabase")).toBe(true);
    expect(fileExists(name, "lib/supabase.ts")).toBe(true);
    expect(fileContains(name, "package.json", '"@supabase/supabase-js"')).toBe(true);
  });
});

// ─── Frontend Frameworks × Auth Providers ────────────────────────────────────

describe("React", () => {
  test("supabase auth", () => {
    const name = "t-react-supa";
    allProjects.push(name);
    expect(scaffold(name, "--framework react --auth supabase")).toBe(true);
    expect(fileExists(name, "src/App.tsx")).toBe(true);
    expect(fileExists(name, "src/lib/supabase.ts")).toBe(true);
    expect(fileContains(name, "package.json", '"zod"')).toBe(true);
    expect(fileContains(name, "package.json", '"@supabase/supabase-js"')).toBe(true);
  });

  test("clerk auth", () => {
    const name = "t-react-clerk";
    allProjects.push(name);
    expect(scaffold(name, "--framework react --auth clerk")).toBe(true);
    expect(fileExists(name, "src/App.tsx")).toBe(true);
    // Clerk provider content is written directly into App.tsx
    expect(fileContains(name, "src/App.tsx", "clerk") || fileContains(name, "src/App.tsx", "Clerk")).toBe(true);
    // The generated manifest must match the package imported by App.tsx.
    expect(fileContains(name, "package.json", '"@clerk/react"')).toBe(true);
    expect(fileContains(name, "package.json", '"@clerk/clerk-react"')).toBe(false);
    expect(fileContains(name, "package.json", '"@clerk/vue"')).toBe(false);
    expect(fileContains(name, "package.json", '"zod"')).toBe(false);
  });

  test("no auth (local)", () => {
    const name = "t-react-local";
    allProjects.push(name);
    expect(scaffold(name, "--framework react --auth local")).toBe(true);
    expect(fileExists(name, "src/App.tsx")).toBe(true);
    expect(fileContains(name, "package.json", '"zod"')).toBe(false);
    expect(fileContains(name, "package.json", '"@clerk/react"')).toBe(false);
    expect(fileContains(name, "src/App.tsx", "getApiErrorMessage")).toBe(true);
    expect(fileContains(name, "src/App.tsx", "minLength={isLogin ? 1 : 8}")).toBe(true);
  });
});

describe("Vue", () => {
  test("supabase auth", () => {
    const name = "t-vue-supa";
    allProjects.push(name);
    expect(scaffold(name, "--framework vue --auth supabase")).toBe(true);
    expect(fileExists(name, "src/App.vue")).toBe(true);
    expect(fileExists(name, "src/lib/supabase.ts")).toBe(true);
    expect(fileContains(name, "package.json", '"zod"')).toBe(true);
    expect(fileContains(name, "package.json", '"@supabase/supabase-js"')).toBe(true);
  });

  test("clerk auth", () => {
    const name = "t-vue-clerk";
    allProjects.push(name);
    expect(scaffold(name, "--framework vue --auth clerk")).toBe(true);
    expect(fileExists(name, "src/App.vue")).toBe(true);
    expect(fileContains(name, "package.json", '"zod"')).toBe(false);
    expect(fileContains(name, "package.json", '"@clerk/vue"')).toBe(true);
  });

  test("no auth (local)", () => {
    const name = "t-vue-local";
    allProjects.push(name);
    expect(scaffold(name, "--framework vue --auth local")).toBe(true);
    expect(fileExists(name, "src/App.vue")).toBe(true);
    expect(fileContains(name, "package.json", '"zod"')).toBe(false);
    expect(fileContains(name, "package.json", '"@clerk/vue"')).toBe(false);
    expect(fileContains(name, "src/App.vue", "getApiErrorMessage")).toBe(true);
    expect(fileContains(name, "src/App.vue", ':minlength="isLogin ? 1 : 8"')).toBe(true);
  });
});

describe("Fullstack frontend API contract", () => {
  test("maps every supported backend to its development URL", () => {
    expect(resolveFrontendApiUrl("express")).toBe("http://localhost:3000/");
    expect(resolveFrontendApiUrl("hono")).toBe("http://localhost:3000/");
    expect(resolveFrontendApiUrl("elysia")).toBe("http://localhost:3000/");
    expect(resolveFrontendApiUrl("go")).toBe("http://localhost:3000/");
    expect(resolveFrontendApiUrl("laravel")).toBe("http://localhost:8000/");
    expect(resolveFrontendApiUrl("python")).toBe("http://localhost:8000/");
    expect(resolveFrontendApiUrl("rust")).toBe("http://localhost:8080/");
  });

  test.each(["local", "docker", "neon", "supabase"] as const)("points React at the generated Rust port with %s Postgres", async (dbTarget) => {
    const plan = await buildScaffoldPlan({
      framework: "monorepo",
      projectName: "react-rust-port",
      frontendFramework: "react",
      backendFramework: "rust",
      dbTarget,
      authTarget: "local",
      cachingTarget: "none",
      extraPackages: [],
    });
    const backendEnv = plan.files.find(({ path }) => path === "backend/.env")?.content;
    const frontendEnv = plan.files.find(({ path }) => path === "frontend/.env")?.content;
    expect(backendEnv?.match(/^PORT=(\d+)$/m)?.[1]).toBe("8080");
    expect(frontendEnv).toContain('VITE_API_URL="http://localhost:8080/"');
  });
});

// ─── Multi-Language Frameworks ────────────────────────────────────────────────

describe("Python (FastAPI)", () => {
  test("scaffold", () => {
    const name = "t-python";
    allProjects.push(name);
    expect(scaffold(name, "--framework python")).toBe(true);
    expect(fileExists(name, "app/main.py")).toBe(true);
    expect(fileExists(name, "app/api/routes/auth.py")).toBe(true);
    expect(fileExists(name, "app/api/routes/health.py")).toBe(true);
    expect(fileExists(name, "requirements.txt")).toBe(true);
    expect(fileExists(name, "Dockerfile")).toBe(true);
    expect(fileExists(name, ".dockerignore")).toBe(true);
    expect(fileExists(name, ".env")).toBe(true);
    expect(fileContains(name, "Dockerfile", "COPY --chown=10001:10001 app ./app")).toBe(true);
    expect(fileContains(name, "requirements.txt", "fastapi[standard]")).toBe(false);
    expect(fileContains(name, "Dockerfile", '"app.main:app"')).toBe(true);
    expect(fileContains(name, "Dockerfile", "USER 10001:10001")).toBe(true);
    expect(fileContains(name, ".dockerignore", ".env*")).toBe(true);
    expect(fileContains(name, "app/api/routes/auth.py", "register")).toBe(true);
    expect(fileContains(name, "app/api/routes/auth.py", "login")).toBe(true);
    expect(fileContains(name, "app/api/routes/health.py", "health")).toBe(true);
  });

  test("redis caching", () => {
    const name = "t-python-redis";
    allProjects.push(name);
    expect(scaffold(name, "--framework python --caching docker")).toBe(true);
    expect(fileExists(name, "app/core/redis.py")).toBe(true);
    expect(fileExists(name, "docker-compose.yml")).toBe(true);
    expect(fileContains(name, "requirements.txt", "redis")).toBe(true);
    expect(fileContains(name, ".env", "REDIS_URL")).toBe(true);
  });

  test("neon DB", () => {
    const name = "t-python-neon";
    allProjects.push(name);
    expect(scaffold(name, "--framework python --db neon")).toBe(true);
    expect(fileExists(name, "app/main.py")).toBe(true);
    expect(fileContains(name, ".env", "neon.tech")).toBe(true);
    expect(fileContains(name, ".env", "sslmode=require")).toBe(true);
  });
});

describe("Go (Fiber)", () => {
  test("scaffold", () => {
    const name = "t-go";
    allProjects.push(name);
    expect(scaffold(name, "--framework go")).toBe(true);
    expect(fileExists(name, "cmd/api/main.go")).toBe(true);
    expect(fileExists(name, "go.mod")).toBe(true);
    expect(fileExists(name, "Dockerfile")).toBe(true);
    expect(fileExists(name, ".dockerignore")).toBe(true);
    expect(fileExists(name, ".env")).toBe(true);
    expect(fileContains(name, "Dockerfile", "./cmd/api")).toBe(true);
    expect(fileContains(name, "Dockerfile", "go mod tidy &&")).toBe(true);
    expect(fileContains(name, "Dockerfile", "CGO_ENABLED=0")).toBe(true);
    expect(fileContains(name, "Dockerfile", 'USER 10001:10001')).toBe(true);
    expect(fileContains(name, ".dockerignore", ".env*")).toBe(true);
    expect(fileContains(name, "cmd/api/main.go", "register")).toBe(true);
    expect(fileContains(name, "cmd/api/main.go", "login")).toBe(true);
    expect(fileContains(name, "cmd/api/main.go", "health")).toBe(true);
    expect(fileContains(name, "cmd/api/main.go", 'api.Get("/users", middleware.RequireRole(models.RoleAdmin), handlers.GetUsers)')).toBe(true);
    expect(fileContains(name, "internal/models/user.go", 'json:"-"')).toBe(true);
  });

  test("redis caching", () => {
    const name = "t-go-redis";
    allProjects.push(name);
    expect(scaffold(name, "--framework go --caching docker")).toBe(true);
    expect(fileExists(name, "internal/cache/redis.go")).toBe(true);
    expect(fileExists(name, "docker-compose.yml")).toBe(true);
    expect(fileContains(name, "go.mod", "redis")).toBe(true);
    expect(fileContains(name, ".env", "REDIS_URL")).toBe(true);
  });

  test("neon DB", () => {
    const name = "t-go-neon";
    allProjects.push(name);
    expect(scaffold(name, "--framework go --db neon")).toBe(true);
    expect(fileExists(name, "cmd/api/main.go")).toBe(true);
    expect(fileContains(name, ".env", "neon.tech")).toBe(true);
    expect(fileContains(name, ".env", "sslmode=require")).toBe(true);
  });
});

describe("Rust (Axum)", () => {
  test("scaffold", () => {
    const name = "t-rust";
    allProjects.push(name);
    expect(scaffold(name, "--framework rust")).toBe(true);
    expect(fileExists(name, "src/main.rs")).toBe(true);
    expect(fileExists(name, "Cargo.toml")).toBe(true);
    expect(fileExists(name, "Dockerfile")).toBe(true);
    expect(fileExists(name, ".dockerignore")).toBe(true);
    expect(fileExists(name, ".env")).toBe(true);
    expect(fileContains(name, "Dockerfile", "FROM rust:1.88-slim-bookworm AS builder")).toBe(true);
    expect(fileContains(name, "Cargo.toml", '"runtime-tokio-rustls"')).toBe(true);
    expect(fileContains(name, "Cargo.toml", '"tls-native-tls"')).toBe(false);
    expect(fileContains(name, "Dockerfile", "printf 'fn main() {}\\n' > src/main.rs")).toBe(true);
    expect(fileContains(name, "Dockerfile", "target=/usr/src/app/target")).toBe(true);
    expect(fileContains(name, "Dockerfile", "USER 10001:10001")).toBe(true);
    expect(fileContains(name, ".dockerignore", "target/")).toBe(true);
    expect(fileContains(name, ".dockerignore", ".env*")).toBe(true);
    expect(fileContains(name, "src/main.rs", "register")).toBe(true);
    expect(fileContains(name, "src/main.rs", "login")).toBe(true);
    expect(fileContains(name, "src/main.rs", "health")).toBe(true);
  });

  test("redis caching", () => {
    const name = "t-rust-redis";
    allProjects.push(name);
    expect(scaffold(name, "--framework rust --caching docker")).toBe(true);
    expect(fileExists(name, "src/cache/redis.rs")).toBe(true);
    expect(fileExists(name, "docker-compose.yml")).toBe(true);
    expect(fileContains(name, "Cargo.toml", "redis")).toBe(true);
    expect(fileContains(name, ".env", "REDIS_URL")).toBe(true);
  });

  test("neon DB", () => {
    const name = "t-rust-neon";
    allProjects.push(name);
    expect(scaffold(name, "--framework rust --db neon")).toBe(true);
    expect(fileExists(name, "src/main.rs")).toBe(true);
    expect(fileContains(name, ".env", "neon.tech")).toBe(true);
    expect(fileContains(name, ".env", "sslmode=require")).toBe(true);
  });
});

// ─── Feature Matrix: --admin + --ci github ───────────────────────────────────

describe("Feature Matrix (--admin & --ci github)", () => {
  const secret = "MatrixAdminSecret!2026";

  test.each([
    { framework: "express", authTarget: "local", dbTarget: "docker", expectedAdminFile: "scripts/provision-admin.ts", expectedCiSnippet: "bun run build" },
    { framework: "hono", authTarget: "local", dbTarget: "docker", expectedAdminFile: "scripts/provision-admin.ts", expectedCiSnippet: "bun run db:generate" },
    { framework: "elysia", authTarget: "local", dbTarget: "docker", expectedAdminFile: "scripts/provision-admin.ts", expectedCiSnippet: "bun test" },
    { framework: "nextjs", authTarget: "local", dbTarget: "docker", expectedAdminFile: "app/admin/page.tsx", expectedCiSnippet: "bunx tsc --noEmit" },
    { framework: "react", authTarget: "supabase", dbTarget: "local", expectedAdminFile: "src/components/AdminPanel.tsx", expectedCiSnippet: "bun run typecheck" },
    { framework: "vue", authTarget: "clerk", dbTarget: "local", expectedAdminFile: "src/components/AdminPanel.vue", expectedCiSnippet: "bun run build" },
    { framework: "python", authTarget: "local", dbTarget: "docker", expectedAdminFile: "scripts/provision_admin.py", expectedCiSnippet: "pytest" },
    { framework: "go", authTarget: "local", dbTarget: "docker", expectedAdminFile: "cmd/provision-admin/main.go", expectedCiSnippet: "go vet ./..." },
    { framework: "rust", authTarget: "local", dbTarget: "docker", expectedAdminFile: "src/bin/provision_admin.rs", expectedCiSnippet: "cargo clippy" },
  ] as const)(
    "$framework supports combined --admin and --ci github with clean metadata",
    async ({ framework, authTarget, dbTarget, expectedAdminFile, expectedCiSnippet }) => {
      const plan = await buildScaffoldPlan({
        framework,
        projectName: `matrix-feat-${framework}`,
        dbTarget,
        authTarget,
        cachingTarget: "none",
        extraPackages: [],
        ciTarget: "github",
        adminModule: true,
        adminEmail: "matrix-admin@example.com",
        adminPassword: secret,
        recordPrompts: true,
      });

      const files = new Map(plan.files.map(({ path, content }) => [path, content]));
      expect(files.has(expectedAdminFile)).toBe(true);

      const ciYaml = files.get(".github/workflows/ci.yml");
      expect(ciYaml).toBeDefined();
      expect(ciYaml).toContain(expectedCiSnippet);
      const parsedCi = Bun.YAML.parse(ciYaml!) as { name: string; jobs: Record<string, unknown> };
      expect(parsedCi.name).toBe("CI");
      expect(Object.keys(parsedCi.jobs).length).toBe(1);

      const manifest = JSON.parse(files.get(".qwykz-manifest.json")!);
      expect(manifest.scaffold.ciTarget).toBe("github");
      expect(manifest.scaffold.adminModule).toBe(true);
      expect(manifest.promptAnswers.ciTarget).toBe("github");
      expect(manifest.promptAnswers.adminModule).toBe(true);

      if (dbTarget === "docker") {
        const compose = Bun.YAML.parse(files.get("docker-compose.yml")!) as { name: string };
        expect(compose.name).toBe(`matrix-feat-${framework}`);
      }

      for (const file of plan.files) {
        expect(file.content).not.toContain(secret);
      }
    },
  );

  const monorepoCombos = (["react", "vue"] as const).flatMap((frontend) =>
    (["express", "hono", "elysia", "python", "go", "rust"] as const).map((backend) => ({
      frontend,
      backend,
    })),
  );

  test.each(monorepoCombos)(
    "monorepo ($frontend + $backend) supports combined --admin, --ci github, and isolated Docker Compose",
    async ({ frontend, backend }) => {
      const projectName = `matrix-mono-${frontend}-${backend}`;
      const plan = await buildScaffoldPlan({
        framework: "monorepo",
        projectName,
        frontendFramework: frontend,
        backendFramework: backend,
        dbTarget: "docker",
        authTarget: "local",
        cachingTarget: "none",
        extraPackages: ["cors"],
        ciTarget: "github",
        adminModule: true,
        adminEmail: "mono-admin@example.com",
        adminPassword: secret,
      });

      const files = new Map(plan.files.map(({ path, content }) => [path, content]));
      const panelPath = frontend === "react"
        ? "frontend/src/components/AdminPanel.tsx"
        : "frontend/src/components/AdminPanel.vue";
      expect(files.has(panelPath)).toBe(true);

      const expectedBackendProvision =
        backend === "python"
          ? "backend/scripts/provision_admin.py"
          : backend === "go"
            ? "backend/cmd/provision-admin/main.go"
            : backend === "rust"
              ? "backend/src/bin/provision_admin.rs"
              : "backend/scripts/provision-admin.ts";
      expect(files.has(expectedBackendProvision)).toBe(true);

      const ciYaml = files.get(".github/workflows/ci.yml")!;
      const parsedCi = Bun.YAML.parse(ciYaml) as { jobs: Record<string, unknown> };
      expect(Object.keys(parsedCi.jobs).sort()).toEqual(["backend", "frontend"]);

      const compose = Bun.YAML.parse(files.get("backend/docker-compose.yml")!) as { name: string };
      expect(compose.name).toBe(`${projectName}-backend`);

      for (const file of plan.files) {
        expect(file.content).not.toContain(secret);
      }
    },
  );
});

