import { packageOverrides, resolvePackageVersions } from "./package-versions";
import type {
  AuthTarget,
  DbTarget,
  CachingTarget,
  ExtraPackage,
  PackageMap,
  ProjectPackageJson,
} from "./types";

// ---------------------------------------------------------------------------
// All packages the generated project might need (names only)
// ---------------------------------------------------------------------------

const CORE_DEPS = [
  "@prisma/adapter-pg",
  "@prisma/client",
  "dotenv",
  "express",
  "pg",
] as const;

const CORE_DEV_DEPS = [
  "@types/bun",
  "@types/express",
  "@types/node",
  "@types/pg",
  "prisma",
  "typescript",
] as const;

type NodeFramework = "express" | "hono" | "elysia";

const OPTIONAL_PACKAGES: Record<
  ExtraPackage,
  { dependencies?: string[]; devDependencies?: string[] }
> = {
  cors: { dependencies: ["cors"], devDependencies: ["@types/cors"] },
  helmet: { dependencies: ["helmet"] },
  zod: { dependencies: ["zod"] },
};

// ---------------------------------------------------------------------------
// Version resolution
// ---------------------------------------------------------------------------

/**
 * Collect all package names that need version resolution based on the
 * user's selected options.
 */
function getCoreDevDependencies() {
  // Every Bun backend uses the shared prisma.config.ts template, which imports
  // defineConfig from @prisma/config.
  return ["@prisma/config", ...CORE_DEV_DEPS];
}

function collectAllPackageNames(extraPackages: ExtraPackage[]): string[] {
  const names = new Set<string>([...CORE_DEPS, ...getCoreDevDependencies()]);

  for (const pkg of extraPackages) {
    for (const dep of OPTIONAL_PACKAGES[pkg].dependencies ?? []) names.add(dep);
    for (const dep of OPTIONAL_PACKAGES[pkg].devDependencies ?? []) names.add(dep);
  }

  return [...names];
}

// ---------------------------------------------------------------------------
// Package.json builder
// ---------------------------------------------------------------------------

export async function createPackageJson(
  projectName: string,
  dbTarget: DbTarget,
  extraPackages: ExtraPackage[],
  cachingTarget: CachingTarget = "none",
  authTarget: AuthTarget = "local",
  framework: NodeFramework = "express",
): Promise<ProjectPackageJson> {
  // Local auth validates credentials with Zod; external auth variants only need
  // Zod when the caller explicitly requests the Zod user-controller variant.
  const requiredPackages = new Set(extraPackages);
  if (authTarget === "local") requiredPackages.add("zod");
  const selectedPackages = [...requiredPackages];
  const versions = resolvePackageVersions(collectAllPackageNames(selectedPackages));

  const dependencies: PackageMap = {};
  for (const dep of CORE_DEPS) {
    dependencies[dep] = versions[dep]!;
  }

  const devDependencies: PackageMap = {};
  for (const dep of getCoreDevDependencies()) {
    devDependencies[dep] = versions[dep]!;
  }

  for (const pkg of selectedPackages) {
    for (const dep of OPTIONAL_PACKAGES[pkg].dependencies ?? []) {
      dependencies[dep] = versions[dep]!;
    }
    for (const dep of OPTIONAL_PACKAGES[pkg].devDependencies ?? []) {
      devDependencies[dep] = versions[dep]!;
    }
  }

  const extraNames: string[] = [];
  if (cachingTarget === "docker") extraNames.push("ioredis");
  else if (cachingTarget === "upstash") extraNames.push("@upstash/redis");

  if (authTarget === "local") {
    extraNames.push("argon2", "jsonwebtoken", "@types/jsonwebtoken");
  } else if (authTarget === "clerk") {
    extraNames.push(framework === "express" ? "@clerk/express" : "@clerk/backend");
  } else if (authTarget === "supabase") {
    extraNames.push("@supabase/supabase-js");
  }

  const resolvedExtras = resolvePackageVersions(extraNames);

  if (cachingTarget === "docker") {
    dependencies["ioredis"] = resolvedExtras["ioredis"]!;
  } else if (cachingTarget === "upstash") {
    dependencies["@upstash/redis"] = resolvedExtras["@upstash/redis"]!;
  }

  if (authTarget === "local") {
    dependencies["argon2"] = resolvedExtras["argon2"]!;
    dependencies["jsonwebtoken"] = resolvedExtras["jsonwebtoken"]!;
    devDependencies["@types/jsonwebtoken"] = resolvedExtras["@types/jsonwebtoken"]!;
  } else if (authTarget === "clerk") {
    if (framework === "express") {
      dependencies["@clerk/express"] = resolvedExtras["@clerk/express"]!;
    } else {
      dependencies["@clerk/backend"] = resolvedExtras["@clerk/backend"]!;
    }
  } else if (authTarget === "supabase") {
    dependencies["@supabase/supabase-js"] = resolvedExtras["@supabase/supabase-js"]!;
  }

  return {
    name: projectName.replace(/[\\/]/g, "-"),
    version: "1.0.0",
    type: "module",
    scripts: {
      dev: "bun --watch src/index.ts",
      build: "bun build ./src/index.ts --outdir ./dist --target bun",
      start: "bun dist/index.js",
      test: "bun test",
      typecheck: "tsc --noEmit",
      postinstall: "prisma generate",
      "db:generate": "bunx --bun prisma generate",
      "db:push":
        dbTarget === "docker"
          ? "bun run db:wait && bunx --bun prisma db push"
          : "bunx --bun prisma db push",
      "db:studio": "bunx --bun prisma studio",
      ...(dbTarget === "docker"
        ? { "db:wait": "bun src/lib/wait-for-postgres.ts" }
        : {}),
    },
    dependencies,
    devDependencies,
    overrides: { ...packageOverrides },
  };
}
