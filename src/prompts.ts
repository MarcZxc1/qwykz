import {
  cancel,
  confirm,
  intro,
  isCancel,
  outro,
  password,
  select,
  text,
} from "@clack/prompts";
import pc from "picocolors";
import { resolve } from "node:path";
import { readFileSync } from "node:fs";
import {
  canRunAutomaticAdminProvisioning,
  getAdminOptionError,
  supportsAdminProvisioning,
} from "./generator/admin-module";
import { registry } from "./plugins/registry";
import type {
  AuthTarget,
  CachingTarget,
  CiTarget,
  DbTarget,
  ExtraPackage,
  ProjectOptions,
  Framework,
} from "./types";

const pkg = JSON.parse(readFileSync(resolve(__dirname, "../package.json"), "utf8"));

function stopOnCancel<T>(value: T): asserts value is Exclude<T, symbol> {
  if (isCancel(value)) {
    cancel("Operation cancelled.");
    process.exit(0);
  }
}

function normalizePackageName(name: string): string {
  const normalized = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-");
  // Strip leading digits/dashes (invalid npm name start) and trailing dashes
  const clean = normalized.replace(/^[-0-9]+/, "").replace(/-+$/, "");
  if (!clean) return "qwykz-app";
  return clean.slice(0, 64); // npm name length limit
}

// ---------------------------------------------------------------------------
// CLI flag parsing helpers
// ---------------------------------------------------------------------------

function hasFlag(flag: string): boolean {
  return process.argv.includes(flag);
}

function getFlagValue(flag: string): string | undefined {
  const prefix = `${flag}=`;
  const equalArg = process.argv.find((arg) => arg.startsWith(prefix));
  if (equalArg) {
    return equalArg.slice(prefix.length);
  }
  const idx = process.argv.indexOf(flag);
  if (idx === -1 || idx + 1 >= process.argv.length) return undefined;
  return process.argv[idx + 1];
}

/** Non-interactive mode: --yes, -y, or explicit preset */
export const isNonInteractive = hasFlag("--yes") || hasFlag("-y") || hasFlag("--preset") || process.argv.some((arg) => arg.startsWith("--preset="));

/** Dry-run mode: --dry-run — preview scaffold without writing files. */
export const isDryRun = hasFlag("--dry-run");

/** Strict package policy mode: --strict — print reason for every package added. */
export const isStrict = hasFlag("--strict");

/** Record prompt answers in the manifest: --record-prompts */
export const isRecordPrompts = hasFlag("--record-prompts");

/** Suppress AGENTS.md generation: --no-ai-context */
export const isNoAiContext = hasFlag("--no-ai-context");

/** Show full file diffs in dry-run output: --show-diff */
export const isShowDiff = hasFlag("--show-diff");

/** Allow combinations explicitly marked experimental in the public matrix. */
export const isExperimental = hasFlag("--experimental");

/** Educational scaffolding / hands-on learning mode: --learn */
export const isLearnMode = hasFlag("--learn");

/** Opt-in admin module with role-protected endpoints: --admin */
export const isAdminModule = hasFlag("--admin");

const ADMIN_EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

function isValidAdminEmail(value: string): boolean {
  return ADMIN_EMAIL_PATTERN.test(value.trim());
}

function isValidPostgresUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!/^postgres(ql)?:\/\//i.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    return Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

function isValidHttpUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!/^https?:\/\//i.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    return Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

function isValidSecureUrl(value: string, protocol: "https:" | "rediss:"): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === protocol && Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

function isSupabaseTransactionPoolerUrl(value: string): boolean {
  try {
    const parsed = new URL(value.trim());
    return parsed.port === "6543" || parsed.searchParams.get("pgbouncer") === "true";
  } catch {
    return false;
  }
}

interface ProviderCredentialFlags {
  supabaseDbUrl?: string;
  supabaseDirectUrl?: string;
  supabaseUrl?: string;
  supabaseAnonKey?: string;
  clerkPublishableKey?: string;
  clerkSecretKey?: string;
  neonDbUrl?: string;
  neonDirectUrl?: string;
  upstashUrl?: string;
  upstashToken?: string;
  upstashRedisUrl?: string;
}

function parseProviderCredentialFlags(): ProviderCredentialFlags {
  const readTrimmed = (flag: string, envKey: string): string | undefined => {
    const raw = getFlagValue(flag) ?? process.env[envKey];
    const cleaned = raw?.trim();
    return cleaned ? cleaned : undefined;
  };

  const supabaseDbUrl = readTrimmed("--supabase-db-url", "QWYKZ_SUPABASE_DB_URL");
  const supabaseDirectUrl = readTrimmed("--supabase-direct-url", "QWYKZ_SUPABASE_DIRECT_URL");
  const supabaseUrl = readTrimmed("--supabase-url", "QWYKZ_SUPABASE_URL");
  const supabaseAnonKey = readTrimmed("--supabase-anon-key", "QWYKZ_SUPABASE_ANON_KEY");
  const clerkPublishableKey = readTrimmed("--clerk-publishable-key", "QWYKZ_CLERK_PUBLISHABLE_KEY");
  const clerkSecretKey = readTrimmed("--clerk-secret-key", "QWYKZ_CLERK_SECRET_KEY");

  const neonDbUrl = readTrimmed("--neon-db-url", "QWYKZ_NEON_DB_URL");
  const neonDirectUrl = readTrimmed("--neon-direct-url", "QWYKZ_NEON_DIRECT_URL");
  const upstashUrl = readTrimmed("--upstash-url", "QWYKZ_UPSTASH_URL");
  const upstashToken = readTrimmed("--upstash-token", "QWYKZ_UPSTASH_TOKEN");
  const upstashRedisUrl = readTrimmed("--upstash-redis-url", "QWYKZ_UPSTASH_REDIS_URL");
  for (const [flag, value] of [["--neon-db-url", neonDbUrl], ["--neon-direct-url", neonDirectUrl]]) {
    if (value && !isValidPostgresUrl(value)) {
      console.error(pc.red(`Error: Invalid ${flag}. Expected a PostgreSQL connection URL.`));
      process.exit(1);
    }
  }
  if (upstashUrl && !isValidSecureUrl(upstashUrl, "https:")) {
    console.error(pc.red("Error: Invalid --upstash-url. Expected an https:// URL."));
    process.exit(1);
  }
  if (upstashRedisUrl && !isValidSecureUrl(upstashRedisUrl, "rediss:")) {
    console.error(pc.red("Error: Invalid --upstash-redis-url. Expected a rediss:// URL."));
    process.exit(1);
  }

  if (supabaseDbUrl && !isValidPostgresUrl(supabaseDbUrl)) {
    console.error(pc.red("Error: Invalid --supabase-db-url. Expected a postgres:// or postgresql:// connection URL."));
    process.exit(1);
  }
  if (supabaseDirectUrl && !isValidPostgresUrl(supabaseDirectUrl)) {
    console.error(pc.red("Error: Invalid --supabase-direct-url. Expected a postgres:// or postgresql:// connection URL."));
    process.exit(1);
  }
  if (supabaseUrl && !isValidHttpUrl(supabaseUrl)) {
    console.error(pc.red("Error: Invalid --supabase-url. Expected an https:// or http:// Supabase project URL."));
    process.exit(1);
  }

  return {
    ...(supabaseDbUrl ? { supabaseDbUrl } : {}),
    ...(supabaseDirectUrl ? { supabaseDirectUrl } : {}),
    ...(supabaseUrl ? { supabaseUrl } : {}),
    ...(supabaseAnonKey ? { supabaseAnonKey } : {}),
    ...(clerkPublishableKey ? { clerkPublishableKey } : {}),
    ...(clerkSecretKey ? { clerkSecretKey } : {}),
    ...(neonDbUrl ? { neonDbUrl } : {}),
    ...(neonDirectUrl ? { neonDirectUrl } : {}),
    ...(upstashUrl ? { upstashUrl } : {}),
    ...(upstashToken ? { upstashToken } : {}),
    ...(upstashRedisUrl ? { upstashRedisUrl } : {}),
  };
}

function parseAdminCredentialFlags(adminEnabled: boolean): { adminEmail?: string; adminPassword?: string } {
  const emailFlag = getFlagValue("--admin-email");
  const passwordFlag = getFlagValue("--admin-password");
  const hasExplicitFlag = emailFlag !== undefined || passwordFlag !== undefined;

  if (!adminEnabled && !hasExplicitFlag) {
    return {};
  }

  const emailRaw = emailFlag ?? process.env.QWYKZ_ADMIN_EMAIL;
  const passwordRaw = passwordFlag ?? process.env.QWYKZ_ADMIN_PASSWORD;
  const adminEmail = emailRaw?.trim() ? emailRaw.trim().toLowerCase() : undefined;
  const adminPassword = passwordRaw && passwordRaw.length > 0 ? passwordRaw : undefined;

  if (adminEmail && !isValidAdminEmail(adminEmail)) {
    console.error(pc.red(`Error: Invalid --admin-email "${adminEmail}". Enter a valid email address.`));
    process.exit(1);
  }
  if (adminPassword && adminPassword.length < 8) {
    console.error(pc.red("Error: --admin-password must be at least 8 characters."));
    process.exit(1);
  }
  return { adminEmail, adminPassword };
}

async function promptForAdmin(options: ProjectOptions): Promise<ProjectOptions> {
  if (!isAdminModule && getAdminOptionError(options)) return options;

  let includeAdmin = isAdminModule;
  if (!includeAdmin) {
    const answer = await confirm({
      message: "Include the Admin module (role-protected user management)?",
      initialValue: false,
    });
    stopOnCancel(answer);
    includeAdmin = Boolean(answer);
  }
  if (!includeAdmin) return options;

  const enabledOptions: ProjectOptions = { ...options, adminModule: true };
  if (getAdminOptionError(enabledOptions) || !supportsAdminProvisioning(enabledOptions)) {
    return enabledOptions;
  }

  const presetCreds = parseAdminCredentialFlags(true);
  let adminEmail = presetCreds.adminEmail;
  if (!adminEmail) {
    const emailAnswer = await text({
      message: "Admin account email (for initial provisioning):",
      placeholder: "admin@example.com",
      validate(value) {
        if (!value || !isValidAdminEmail(value)) {
          return "Enter a valid email address (e.g., admin@example.com).";
        }
      },
    });
    stopOnCancel(emailAnswer);
    adminEmail = String(emailAnswer).trim().toLowerCase();
  }

  let adminPassword = presetCreds.adminPassword;
  if (!adminPassword) {
    const passwordAnswer = await password({
      message: "Admin account password (min 8 characters):",
      validate(value) {
        if (!value || value.length < 8) {
          return "Password must be at least 8 characters.";
        }
      },
    });
    stopOnCancel(passwordAnswer);

    const confirmAnswer = await password({
      message: "Confirm admin account password:",
      validate(value) {
        if (value !== String(passwordAnswer)) {
          return "Passwords do not match.";
        }
      },
    });
    stopOnCancel(confirmAnswer);
    adminPassword = String(passwordAnswer);
  }

  return {
    ...enabledOptions,
    adminEmail,
    adminPassword,
  };
}

function parseCiFlag(): CiTarget | undefined {
  const raw = getFlagValue("--ci");
  if (raw === undefined && !hasFlag("--ci")) return undefined;
  if (raw === "github" || raw === "none") return raw;
  const message = !raw || raw.startsWith("-")
    ? "--ci requires a target"
    : `Unknown CI target "${raw}"`;
  console.error(pc.red(`Error: ${message}. Supported values: github, none.`));
  process.exit(1);
}

// ---------------------------------------------------------------------------
// Prompts
// ---------------------------------------------------------------------------

export async function promptForProjectOptions(): Promise<ProjectOptions> {
  if (hasFlag("--version") || hasFlag("-v")) {
    const pkg = await import("../package.json");
    console.log(`qwykz v${pkg.version}`);
    process.exit(0);
  }

  if (hasFlag("--help") || hasFlag("-h")) {
    console.log(`
qwykz — Inspectable multi-stack project scaffolder

Usage:
  qwykz [options]
  qwykz --preset <preset-name> [--name <project-name>]

Options:
  -n, --name <name>          Project name (default: qwykz-app)
  -f, --framework <name>     Target framework (express, hono, elysia, nextjs, react, vue, python, go, rust, laravel, monorepo)
  --db <target>              Database target (local, docker, supabase, neon)
  --auth <target>            Auth target (local, supabase, clerk)
  --caching <target>         Caching target (none, docker, upstash)
  --frontend <name>          Frontend framework for monorepos (react, vue)
  --backend <name>           Backend framework for monorepos (express, hono, elysia, python, go, rust, laravel)
  --preset <name>            Use a curated stack preset
  --list-presets             Display all available stack presets
  --ci <target>              Generate CI workflow (github, none)
  --learn                    Generate hands-on learning workspace with GUIDE.md
  --admin                    Add admin module with role-protected management endpoints
  --admin-email <email>      Initial admin email for provisioning (with --admin)
  --admin-password <pass>    Initial admin password, min 8 chars (or QWYKZ_ADMIN_PASSWORD)
  --supabase-db-url <url>    Supabase PostgreSQL DATABASE_URL (or QWYKZ_SUPABASE_DB_URL)
  --supabase-direct-url <u>  Supabase DIRECT_URL for migrations (or QWYKZ_SUPABASE_DIRECT_URL)
  --supabase-url <url>       Supabase project URL for auth (or QWYKZ_SUPABASE_URL)
  --supabase-anon-key <key>  Supabase anon key for auth (or QWYKZ_SUPABASE_ANON_KEY)
  --clerk-publishable-key <k> Clerk publishable key (or QWYKZ_CLERK_PUBLISHABLE_KEY)
  --clerk-secret-key <k>     Clerk secret key (or QWYKZ_CLERK_SECRET_KEY)
  --neon-db-url <url>        Neon pooled URL (or QWYKZ_NEON_DB_URL)
  --neon-direct-url <url>    Neon direct URL (or QWYKZ_NEON_DIRECT_URL)
  --upstash-url <url>        Upstash REST URL (or QWYKZ_UPSTASH_URL)
  --upstash-token <token>    Upstash REST token (or QWYKZ_UPSTASH_TOKEN)
  --upstash-redis-url <url>  Laravel Upstash TLS Redis URL (or QWYKZ_UPSTASH_REDIS_URL)
  --dry-run                  Preview generated files without touching disk
  --show-diff                Show full file diffs in dry-run mode
  --strict                   Print package policy rationale for all added packages
  --no-ai-context            Do not generate AGENTS.md
  --record-prompts           Record answers in .qwykz-manifest.json
  --plugins-dir <path>       Directory to search for community plugins
  -y, --yes                  Skip interactive prompts and use defaults / passed flags
  -v, --version              Show qwykz version
  -h, --help                 Show help message
`);
    process.exit(0);
  }

  if (hasFlag("--list-presets")) {
    const { formatPresetsTable } = await import("./presets");
    console.log(formatPresetsTable());
    process.exit(0);
  }

  const ciFlag = parseCiFlag();
  const providerCredFlags = parseProviderCredentialFlags();
  const presetArg = getFlagValue("--preset");
  if (presetArg) {
    const { resolvePresetOptions } = await import("./presets");
    const adminCreds = parseAdminCredentialFlags(isAdminModule);
    const hasAdminCreds = Boolean(adminCreds.adminEmail || adminCreds.adminPassword);
    if (Boolean(adminCreds.adminEmail) !== Boolean(adminCreds.adminPassword)) {
      console.error(pc.red("Error: Both --admin-email and --admin-password (or QWYKZ_ADMIN_EMAIL and QWYKZ_ADMIN_PASSWORD) are required together."));
      process.exit(1);
    }
    const name = getFlagValue("--name") ?? `qwykz-${presetArg.replace(/^(api-|web-|fullstack-)/, "")}`;
    const overrides: Partial<ProjectOptions> = {
      projectName: normalizePackageName(name),
      dryRun: isDryRun,
      strict: isStrict,
      recordPrompts: isRecordPrompts,
      noAiContext: isNoAiContext,
      ...(isExperimental ? { experimental: true } : {}),
      deploymentTarget: getFlagValue("--deploy"),
      learn: isLearnMode,
      adminModule: isAdminModule || hasAdminCreds,
      ...providerCredFlags,
      ...(adminCreds.adminEmail ? { adminEmail: adminCreds.adminEmail } : {}),
      ...(adminCreds.adminPassword ? { adminPassword: adminCreds.adminPassword } : {}),
      ...(ciFlag ? { ciTarget: ciFlag } : {}),
    };
    if (getFlagValue("--db")) overrides.dbTarget = getFlagValue("--db") as DbTarget;
    if (getFlagValue("--auth")) overrides.authTarget = getFlagValue("--auth") as AuthTarget;
    if (getFlagValue("--caching")) overrides.cachingTarget = getFlagValue("--caching") as CachingTarget;

    const resolved = resolvePresetOptions(presetArg, overrides);
    if (!resolved) {
      console.error(pc.red(`Error: Unknown preset "${presetArg}".`));
      console.log(pc.yellow("Run `qwykz --list-presets` to see all available presets."));
      process.exit(1);
    }
    return resolved;
  }

  // Non-interactive mode: use flags or sensible default
  if (isNonInteractive) {
    const name = getFlagValue("--name") ?? "qwykz-app";
    const dbRaw = getFlagValue("--db") ?? "local";
    const frameworkRaw = getFlagValue("--framework") ?? "express";
    // A standalone Vite SPA has no qwykz backend to serve local JWT auth.
    // Default it to a managed auth provider instead.
    const authRaw = getFlagValue("--auth") ?? (
      ["react", "vue"].includes(frameworkRaw) ? "supabase" : "local"
    );
    const dbTarget: DbTarget = (
      ["supabase", "local", "docker", "neon"].includes(dbRaw) ? dbRaw : "local"
    ) as DbTarget;
    const pluginAuthTargets = registry.getAuthProviders().map(({ capability }) => capability.name);
    const authTarget: AuthTarget = (
      ["supabase", "clerk", "local", ...pluginAuthTargets].includes(authRaw) ? authRaw : "local"
    ) as AuthTarget;

    const cachingRaw = getFlagValue("--caching") ?? "none";
    const cachingTarget: CachingTarget = (
      ["none", "upstash", "docker"].includes(cachingRaw) ? cachingRaw : "none"
    ) as any;

    // In non-interactive mode, no extra packages unless explicitly requested
    const extraPackages: ExtraPackage[] = [];
    if (hasFlag("--zod")) extraPackages.push("zod");
    if (hasFlag("--helmet")) extraPackages.push("helmet");
    if (hasFlag("--cors") || frameworkRaw === "monorepo") extraPackages.push("cors");

    const frontendFramework = getFlagValue("--frontend") as Framework;
    const backendFramework = getFlagValue("--backend") as Framework;
    const deploymentTarget = getFlagValue("--deploy");
    const adminCreds = parseAdminCredentialFlags(isAdminModule);
    const hasAdminCreds = Boolean(adminCreds.adminEmail || adminCreds.adminPassword);
    if (Boolean(adminCreds.adminEmail) !== Boolean(adminCreds.adminPassword)) {
      console.error(pc.red("Error: Both --admin-email and --admin-password (or QWYKZ_ADMIN_EMAIL and QWYKZ_ADMIN_PASSWORD) are required together."));
      process.exit(1);
    }

    return {
      framework: (["express", "laravel", "nextjs", "react", "vue", "hono", "elysia", "python", "go", "rust", "monorepo"].includes(frameworkRaw) || registry.getPluginForFramework(frameworkRaw)
        ? frameworkRaw
        : "express") as Framework,
      projectName: normalizePackageName(name),
      dbTarget,
      authTarget,
      cachingTarget,
      extraPackages,
      frontendFramework,
      backendFramework,
      dbPort: Math.floor(Math.random() * 1000) + 54000,
      redisPort: Math.floor(Math.random() * 1000) + 63000,
      dryRun: isDryRun,
      strict: isStrict,
      recordPrompts: isRecordPrompts,
      noAiContext: isNoAiContext,
      experimental: isExperimental,
      deploymentTarget,
      learn: isLearnMode,
      adminModule: isAdminModule || hasAdminCreds,
      ...providerCredFlags,
      ...(adminCreds.adminEmail ? { adminEmail: adminCreds.adminEmail } : {}),
      ...(adminCreds.adminPassword ? { adminPassword: adminCreds.adminPassword } : {}),
      ...(ciFlag ? { ciTarget: ciFlag } : {}),
    };
  }

  console.log(
    pc.bold(
      pc.cyan(`
                       _         
   __ ___      ___   _| | __ ____
  / _\` \\ \\ /\\ / / | | | |/ /|_  /
 | (_| |\\ V  V /| |_| |   <  / / 
  \\__, | \\_/\\_/  \\__, |_|\\_\\/___|
     |_|         |___/           
  `),
    ),
  );
  intro(`Quick & Ready Boilerplate Builder v${pkg.version}`);

  const projectName = await text({
    message: "What is the name of your project?",
    placeholder: "qwykz-app",
    validate(value) {
      if (!value || value.trim().length === 0)
        return "Project name cannot be empty.";
      if (!/^[a-zA-Z0-9-_ ]+$/.test(value)) {
        return "Use letters, numbers, spaces, hyphens, or underscores only.";
      }
    },
  });
  stopOnCancel(projectName);

  const setupMode = await select({
    message: "How would you like to set up your project?",
    options: [
      {
        value: "preset",
        label: "⚡ Use a Curated Preset (Fastest: Rust, Go, Python, Elysia, Next.js, Fullstack...)",
      },
      {
        value: "custom",
        label: "🛠️  Custom Stack (Configure every layer step-by-step)",
      },
    ],
  });
  stopOnCancel(setupMode);

  if (setupMode === "preset") {
    const selectedPreset = await select({
      message: "Choose a curated stack preset:",
      options: [
        { value: "api-rust", label: "🦀 Rust (Axum) API — Docker Postgres + Redis [api-rust]" },
        { value: "api-go", label: "🐹 Go (Fiber) API — Docker Postgres + Redis [api-go]" },
        { value: "api-python", label: "🐍 Python (FastAPI) API — Docker Postgres + Redis [api-python]" },
        { value: "api-elysia", label: "🥟 Elysia + Bun API — Docker Postgres + Redis [api-elysia]" },
        { value: "api-hono", label: "🔥 Hono + Bun API — Docker Postgres + Redis [api-hono]" },
        { value: "api-express", label: "⚡ Express + TypeScript API — Docker Postgres + Zod/Helmet/CORS [api-express]" },
        { value: "api-laravel", label: "🔴 Laravel 11/12 API — Docker Postgres + Redis [api-laravel]" },
        { value: "web-nextjs", label: "▲ Next.js App Router — Docker Postgres + Redis [web-nextjs]" },
        { value: "web-react", label: "⚛️  React 19 SPA + Vite + Tailwind CSS v4 [web-react]" },
        { value: "web-vue", label: "💚 Vue 3 SPA + Vite + Tailwind CSS v4 [web-vue]" },
        { value: "fullstack-react-rust", label: "📦 Fullstack: React Vite + Rust Axum API [fullstack-react-rust]" },
        { value: "fullstack-react-go", label: "📦 Fullstack: React Vite + Go Fiber API [fullstack-react-go]" },
        { value: "fullstack-react-elysia", label: "📦 Fullstack: React Vite + Elysia Bun API [fullstack-react-elysia]" },
        { value: "fullstack-react-hono", label: "📦 Fullstack: React Vite + Hono Bun API [fullstack-react-hono]" },
        { value: "fullstack-react-express", label: "📦 Fullstack: React Vite + Express API [fullstack-react-express]" },
        { value: "fullstack-react-fastapi", label: "📦 Fullstack: React Vite + FastAPI Python [fullstack-react-fastapi]" },
        { value: "fullstack-vue-hono", label: "📦 Fullstack: Vue Vite + Hono Bun API [fullstack-vue-hono]" },
      ],
    }) as string;
    stopOnCancel(selectedPreset);

    const { resolvePresetOptions } = await import("./presets");
    let isLearnSelected = isLearnMode;
    if (!isLearnMode) {
      const scaffoldingMode = await select({
        message: "Choose scaffolding style:",
        options: [
          {
            value: "standard",
            label: "🚀 Complete Boilerplate (Ready to run with full code & architecture docs)",
          },
          {
            value: "learn",
            label: "🎓 Guided Hands-On Skeleton (--learn: Zero boilerplate, step-by-step feature build guide)",
          },
        ],
      });
      stopOnCancel(scaffoldingMode);
      isLearnSelected = scaffoldingMode === "learn";
    }

    let ciTarget = ciFlag;
    if (!ciTarget) {
      const includeCi = await confirm({
        message: "Add a GitHub Actions CI workflow (.github/workflows/ci.yml)?",
        initialValue: false,
      });
      stopOnCancel(includeCi);
      ciTarget = includeCi ? "github" : "none";
    }

    const resolved = resolvePresetOptions(selectedPreset, {
      projectName: normalizePackageName(projectName),
      dryRun: isDryRun,
      strict: isStrict,
      recordPrompts: isRecordPrompts,
      noAiContext: isNoAiContext,
      ...(isExperimental ? { experimental: true } : {}),
      deploymentTarget: getFlagValue("--deploy"),
      learn: isLearnSelected,
      ...providerCredFlags,
      ...(ciTarget !== "none" ? { ciTarget } : {}),
    });

    if (resolved) return promptForAdmin(resolved);
  }

  const projectType = await select({
    message: "What type of project do you want to generate?",
    options: [
      { value: "backend", label: "Backend API (database-backed REST API)" },
      { value: "frontend", label: "Frontend app (React/Vue SPA or Next.js app)" },
      { value: "fullstack", label: "Fullstack monorepo (frontend + API)" },
    ],
  });
  stopOnCancel(projectType);

  let framework = "express";
  let frontendFramework: Framework | undefined;
  let backendFramework: Framework | undefined;

  const pluginBackends = registry.getFrameworks().filter(f => f.capability.type === "backend" || f.capability.type === "fullstack").map(f => ({ value: f.capability.name, label: `${f.capability.label} [plugin]` }));
  const pluginFrontends = registry.getFrameworks().filter(f => f.capability.type === "frontend" || f.capability.type === "fullstack").map(f => ({ value: f.capability.name, label: `${f.capability.label} [plugin]` }));


  if (projectType === "backend") {
    framework = await select({
      message: "What stack do you want to generate?",
      options: [
        { value: "express", label: "Express + TypeScript (Prisma + PostgreSQL)" },
        { value: "hono", label: "Hono + TypeScript (Prisma + PostgreSQL)" },
        { value: "elysia", label: "Elysia + Bun (Prisma + PostgreSQL)" },
        { value: "laravel", label: "Laravel + PHP (PostgreSQL API)" },
        { value: "python", label: "FastAPI + Python (SQLModel + PostgreSQL)" },
        { value: "go", label: "Fiber + Go (GORM + PostgreSQL)" },
        { value: "rust", label: "Axum + Rust (SQLx + PostgreSQL)" },
        ...pluginBackends,
      ],
    }) as string;
    stopOnCancel(framework);
  } else if (projectType === "frontend") {
    framework = await select({
      message: "What frontend framework do you want to generate?",
      options: [
        { value: "nextjs", label: "Next.js App Router (full-stack web app)" },
        { value: "react", label: "React + Vite (SPA)" },
        { value: "vue", label: "Vue + Vite (SPA)" },
        ...pluginFrontends,
      ],
    }) as string;
    stopOnCancel(framework);
  } else if (projectType === "fullstack") {
    framework = "monorepo";
    frontendFramework = await select({
        message: "Select your Frontend Framework:",
        options: [
          { value: "react", label: "React + Vite (SPA)" },
          { value: "vue", label: "Vue + Vite (SPA)" },
          ...pluginFrontends,
        ],
      }) as Framework;
      stopOnCancel(frontendFramework);

      backendFramework = await select({
        message: "Select your Backend Framework:",
        options: [
          { value: "express", label: "Express + TypeScript (Prisma + PostgreSQL)" },
          { value: "hono", label: "Hono + TypeScript (Prisma + PostgreSQL)" },
          { value: "elysia", label: "Elysia + Bun (Prisma + PostgreSQL)" },
          { value: "laravel", label: "Laravel + PHP (PostgreSQL API)" },
          { value: "python", label: "FastAPI + Python (SQLModel + PostgreSQL)" },
          { value: "go", label: "Fiber + Go (GORM + PostgreSQL)" },
          { value: "rust", label: "Axum + Rust (SQLx + PostgreSQL)" },
          ...pluginBackends,
        ],
      }) as Framework;
      stopOnCancel(backendFramework);
  }

  let shownCredentialPrivacyNote = false;
  const showCredentialPrivacyNote = () => {
    if (shownCredentialPrivacyNote) return;
    shownCredentialPrivacyNote = true;
    console.log(
      pc.dim(
        "  🔒 Privacy note: qwykz is not taking or transmitting your credentials — they are loaded locally into your project's .env files only (never .env.example, .qwykz-manifest.json, or AGENTS.md) for better UX and AI-assisted development.",
      ),
    );
  };

  let dbTarget = "local";
  let { neonDbUrl, neonDirectUrl, upstashUrl, upstashToken, upstashRedisUrl } = providerCredFlags;
  async function optionalCredential(message: string, validateUrl?: (value: string) => boolean): Promise<string | undefined> {
    showCredentialPrivacyNote();
    const answer = await password({ message, validate(value) {
      if (value?.trim() && validateUrl && !validateUrl(value.trim())) return "Enter a valid connection URL, or leave blank.";
    } });
    stopOnCancel(answer);
    return answer.trim() || undefined;
  }
  let supabaseDbUrl = providerCredFlags.supabaseDbUrl;
  let supabaseDirectUrl = providerCredFlags.supabaseDirectUrl;
  if (framework !== "react" && framework !== "vue") {
    dbTarget = await select({
      message: "Select your PostgreSQL environment target:",
      options: [
        { value: "supabase", label: "Supabase (remote cloud database)" },
        { value: "neon", label: "Neon (serverless cloud PostgreSQL)" },
        { value: "local", label: "Local PostgreSQL (installed on host)" },
        { value: "docker", label: "Containerized PostgreSQL" },
      ],
    }) as string;
    stopOnCancel(dbTarget);

    if (dbTarget === "neon") {
      neonDbUrl ||= await optionalCredential("Neon DATABASE_URL (optional — press Enter to skip):", isValidPostgresUrl);
      if (neonDbUrl) neonDirectUrl ||= await optionalCredential("Neon DIRECT_URL (optional — derived from pooled URL if blank):", isValidPostgresUrl);
    }
    if (dbTarget === "supabase") {
      if (!supabaseDbUrl) {
        showCredentialPrivacyNote();
        const dbUrlAnswer = await password({
          message: "Supabase DATABASE_URL (optional — Session Pooler :5432 recommended for IPv4; press Enter to skip):",
          validate(value) {
            if (value && value.trim() && !isValidPostgresUrl(value)) {
              return "Enter a valid postgres:// or postgresql:// URL, or leave blank.";
            }
          },
        });
        stopOnCancel(dbUrlAnswer);
        const trimmed = typeof dbUrlAnswer === "string" ? dbUrlAnswer.trim() : "";
        if (trimmed) supabaseDbUrl = trimmed;
      }
      if (supabaseDbUrl && !supabaseDirectUrl) {
        if (isSupabaseTransactionPoolerUrl(supabaseDbUrl)) {
          showCredentialPrivacyNote();
          const directUrlAnswer = await password({
            message: "Supabase DIRECT_URL (optional — use IPv4 Session Pooler :5432 on IPv4 networks; db.<ref>.supabase.co is IPv6-only):",
            validate(value) {
              if (value && value.trim() && !isValidPostgresUrl(value)) {
                return "Enter a valid postgres:// or postgresql:// URL, or leave blank.";
              }
            },
          });
          stopOnCancel(directUrlAnswer);
          const trimmed = typeof directUrlAnswer === "string" ? directUrlAnswer.trim() : "";
          if (trimmed) supabaseDirectUrl = trimmed;
        } else {
          console.log(
            pc.dim(
              "  ℹ️  Reusing your Supabase Session Pooler URL for DIRECT_URL as well (IPv4-compatible for Prisma migrations).",
            ),
          );
        }
      }
    }
  }

  const targetBackend = framework === "monorepo" ? backendFramework : framework;
  const supportsProviderAuth = ["express", "hono", "elysia", "nextjs"].includes(targetBackend as string);
  const isStandaloneSpa = projectType === "frontend" && ["react", "vue"].includes(framework);

  const pluginAuthProviders = registry.getAuthProviders().map(p => ({
    value: p.capability.name,
    label: `${p.capability.label} [plugin]`
  }));

  let authTarget: string | symbol = "local";
  // For plugin frameworks we can assume they support auth providers if we don't know otherwise,
  // or we just enable the prompt if it's a known framework or a plugin framework.
  const isPluginFramework = registry.getPluginForFramework(framework as string) !== undefined;
  if (["express", "nextjs", "react", "vue", "hono", "elysia", "monorepo"].includes(framework as string) || isPluginFramework) {
    authTarget = await select({
      message: "Select your Authentication Provider:",
      options: isStandaloneSpa
        ? [
            { value: "supabase", label: "Supabase Auth (managed; required by SPA-only auth)" },
            { value: "clerk", label: "Clerk Auth (managed; required by SPA-only auth)" },
            ...pluginAuthProviders,
          ]
        : supportsProviderAuth || isPluginFramework
          ? [
              { value: "local", label: "Built-in JWT auth (backend only)" },
              { value: "supabase", label: "Supabase Auth (managed)" },
              { value: "clerk", label: "Clerk Auth (managed)" },
              ...pluginAuthProviders,
            ]
          : [
              { value: "local", label: "Built-in API auth (only compatible option)" },
              ...pluginAuthProviders,
            ],
      initialValue: projectType === "frontend" ? "supabase" : "local",
    });
    stopOnCancel(authTarget);
  }

  let supabaseUrl = providerCredFlags.supabaseUrl;
  let supabaseAnonKey = providerCredFlags.supabaseAnonKey;
  let clerkPublishableKey = providerCredFlags.clerkPublishableKey;
  let clerkSecretKey = providerCredFlags.clerkSecretKey;

  if (authTarget === "supabase") {
    if (!supabaseUrl || !supabaseAnonKey) {
      showCredentialPrivacyNote();
    }
    if (!supabaseUrl) {
      const urlAnswer = await text({
        message: "Supabase Project URL (optional, press Enter to use placeholder):",
        placeholder: "https://your-project.supabase.co",
        validate(value) {
          if (value && value.trim() && !isValidHttpUrl(value)) {
            return "Enter a valid https:// or http:// URL, or leave blank.";
          }
        },
      });
      stopOnCancel(urlAnswer);
      const trimmed = typeof urlAnswer === "string" ? urlAnswer.trim() : "";
      if (trimmed) supabaseUrl = trimmed;
    }
    if (!supabaseAnonKey) {
      const anonAnswer = await password({
        message: "Supabase Anon Key (optional, press Enter to use placeholder):",
      });
      stopOnCancel(anonAnswer);
      const trimmed = typeof anonAnswer === "string" ? anonAnswer.trim() : "";
      if (trimmed) supabaseAnonKey = trimmed;
    }
  } else if (authTarget === "clerk") {
    if (!clerkPublishableKey || (!isStandaloneSpa && !clerkSecretKey)) {
      showCredentialPrivacyNote();
    }
    if (!clerkPublishableKey) {
      const pubAnswer = await text({
        message: "Clerk Publishable Key (optional, press Enter to use placeholder):",
        placeholder: "pk_test_...",
      });
      stopOnCancel(pubAnswer);
      const trimmed = typeof pubAnswer === "string" ? pubAnswer.trim() : "";
      if (trimmed) clerkPublishableKey = trimmed;
    }
    if (!isStandaloneSpa && !clerkSecretKey) {
      const secretAnswer = await password({
        message: "Clerk Secret Key (optional, press Enter to use placeholder):",
      });
      stopOnCancel(secretAnswer);
      const trimmed = typeof secretAnswer === "string" ? secretAnswer.trim() : "";
      if (trimmed) clerkSecretKey = trimmed;
    }
  }

  const supportsUpstash = ["express", "hono", "elysia", "nextjs", "laravel"].includes(targetBackend as string);
  let cachingTarget: string | symbol = "none";
  if (["express", "laravel", "nextjs", "hono", "elysia", "python", "go", "rust", "monorepo"].includes(framework as string)) {
    cachingTarget = await select({
      message: "Add Redis client configuration for caching?",
      options: [
        { value: "none", label: "None" },
        ...(supportsUpstash ? [{ value: "upstash", label: targetBackend === "laravel" ? "Upstash Redis (managed TLS client)" : "Upstash Redis (managed REST client)" }] : []),
        { value: "docker", label: "Docker Redis (local service)" },
      ],
    });
    stopOnCancel(cachingTarget);
  }

  if (cachingTarget === "upstash") {
    if (targetBackend === "laravel") {
      upstashRedisUrl ||= await optionalCredential("Upstash TLS Redis URL (rediss://, optional):", value => isValidSecureUrl(value, "rediss:"));
    } else {
      upstashUrl ||= await optionalCredential("Upstash REST URL (optional):", value => isValidSecureUrl(value, "https:"));
      upstashToken ||= await optionalCredential("Upstash REST token (optional):");
    }
  }

  const extraPackages: ExtraPackage[] = [];

  if (["express", "hono", "elysia"].includes(targetBackend as string)) {
    const zodMessage = authTarget === "local"
      ? "Use Zod for additional user-route validation? (It is already used for local auth validation.)"
      : "Add Zod validation to the generated user route?";
    const shouldInstallZod = await confirm({
      message: zodMessage,
      initialValue: false,
    });
    stopOnCancel(shouldInstallZod);
    if (shouldInstallZod) extraPackages.push("zod");

    const shouldInstallHelmet = await confirm({
      message: "Enable security headers?",
      initialValue: false,
    });
    stopOnCancel(shouldInstallHelmet);
    if (shouldInstallHelmet) extraPackages.push("helmet");

    if (framework === "monorepo") {
      // Monorepos ALWAYS need CORS to connect frontend (5173) to backend (3000)
      extraPackages.push("cors");
    } else {
      const shouldInstallCors = await confirm({
        message: "Enable CORS for cross-origin requests?",
        initialValue: false,
      });
      stopOnCancel(shouldInstallCors);
      if (shouldInstallCors) extraPackages.push("cors");
    }
  }

  const availableDeployments = registry.getDeploymentTargets().filter(({ capability }) =>
    !capability.supportedFrameworks?.length || capability.supportedFrameworks.includes(framework as string),
  );
  let deploymentTarget: string | undefined;
  if (availableDeployments.length > 0) {
    const selectedDeployment = await select({
      message: "Add a deployment target?",
      options: [
        { value: "none", label: "None" },
        ...availableDeployments.map(({ capability }) => ({
          value: capability.name,
          label: `${capability.label} [plugin]`,
        })),
      ],
      initialValue: "none",
    });
    stopOnCancel(selectedDeployment);
    if (selectedDeployment !== "none") deploymentTarget = selectedDeployment as string;
  }

  const selectedStack = framework === "monorepo"
    ? `${frontendFramework} frontend + ${backendFramework} backend`
    : framework;
  console.log(
    pc.dim(
      `Base framework/runtime dependencies are installed automatically for ${selectedStack}; optional packages are only added when you select them.`,
    ),
  );

  let isLearnSelected = isLearnMode;
  if (!isLearnMode) {
    const scaffoldingMode = await select({
      message: "Choose scaffolding style:",
      options: [
        {
          value: "standard",
          label: "🚀 Complete Boilerplate (Ready to run with full code & architecture docs)",
        },
        {
          value: "learn",
          label: "🎓 Guided Hands-On Skeleton (--learn: Zero boilerplate, step-by-step feature build guide)",
        },
      ],
    });
    stopOnCancel(scaffoldingMode);
    isLearnSelected = scaffoldingMode === "learn";
  }

  let ciTarget = ciFlag;
  if (!ciTarget) {
    const includeCi = await confirm({
      message: "Add a GitHub Actions CI workflow (.github/workflows/ci.yml)?",
      initialValue: false,
    });
    stopOnCancel(includeCi);
    ciTarget = includeCi ? "github" : "none";
  }

  return promptForAdmin({
    framework: framework as Framework,
    projectName: normalizePackageName(String(projectName)),
    dbTarget: dbTarget as DbTarget,
    authTarget: authTarget as AuthTarget,
    cachingTarget: cachingTarget as any,
    extraPackages,
    frontendFramework,
    backendFramework,
    ...(supabaseDbUrl ? { supabaseDbUrl } : {}),
    ...(supabaseDirectUrl ? { supabaseDirectUrl } : {}),
    ...(supabaseUrl ? { supabaseUrl } : {}),
    ...(supabaseAnonKey ? { supabaseAnonKey } : {}),
    ...(clerkPublishableKey ? { clerkPublishableKey } : {}),
    ...(clerkSecretKey ? { clerkSecretKey } : {}),
    ...(neonDbUrl ? { neonDbUrl } : {}),
    ...(neonDirectUrl ? { neonDirectUrl } : {}),
    ...(upstashUrl ? { upstashUrl } : {}),
    ...(upstashToken ? { upstashToken } : {}),
    ...(upstashRedisUrl ? { upstashRedisUrl } : {}),
    dbPort: Math.floor(Math.random() * 1000) + 54000,
    redisPort: Math.floor(Math.random() * 1000) + 63000,
    dryRun: isDryRun,
    strict: isStrict,
    recordPrompts: isRecordPrompts,
    noAiContext: isNoAiContext,
    experimental: isExperimental,
    deploymentTarget,
    learn: isLearnSelected,
    ...(ciTarget !== "none" ? { ciTarget } : {}),
  });
}

export async function promptForAutomaticSetup(options: ProjectOptions) {
  // In non-interactive mode or learn mode, skip setup commands (user runs milestones manually)
  if (isNonInteractive || options.learn) return false;

  if (options.dbTarget === "neon" && !options.neonDbUrl) {
    return false;
  }
  if (options.dbTarget === "supabase" && !options.supabaseDbUrl) {
    return false;
  }

  const shouldRunSetup = await confirm({
    message: "Run the setup commands now?",
    initialValue: false,
  });
  stopOnCancel(shouldRunSetup);
  return shouldRunSetup;
}

function getProvisionCommand(options: ProjectOptions): string | undefined {
  const target = options.framework === "monorepo" ? options.backendFramework : options.framework;
  switch (target) {
    case "express":
    case "hono":
    case "elysia":
    case "nextjs":
      return "bun run admin:provision";
    case "laravel":
      return "php artisan qwykz:provision-admin";
    case "python":
      return "python -m scripts.provision_admin";
    case "go":
      return "go run ./cmd/provision-admin";
    case "rust":
      return "cargo run --bin provision_admin";
    default:
      return undefined;
  }
}

function formatAdminNote(options: ProjectOptions, setupRan: boolean): string {
  if (!options.adminModule || !supportsAdminProvisioning(options)) return "";
  if (setupRan && canRunAutomaticAdminProvisioning(options)) {
    return `\n\n🔐 Initial admin account provisioned for ${options.adminEmail}.`;
  }
  const cmd = getProvisionCommand(options);
  if (!cmd) return "";
  const dirHint = options.framework === "monorepo" ? " (inside backend/)" : "";
  const emailHint = options.adminEmail ?? "admin@example.com";
  return `\n\n🔐 Admin provisioning${dirHint}:\n  QWYKZ_ADMIN_EMAIL="${emailHint}" QWYKZ_ADMIN_PASSWORD="<your-password>" ${cmd}`;
}

function hasPendingProviderPlaceholders(options: ProjectOptions): boolean {
  const isSpa = options.framework === "react" || options.framework === "vue";
  const missingDb =
    (!isSpa && options.dbTarget === "neon" && !options.neonDbUrl) ||
    (!isSpa && options.dbTarget === "supabase" && !options.supabaseDbUrl);
  const missingAuth =
    (options.authTarget === "supabase" && (!options.supabaseUrl || !options.supabaseAnonKey)) ||
    (options.authTarget === "clerk" && (!options.clerkPublishableKey || (!isSpa && !options.clerkSecretKey)));
  const backend = options.framework === "monorepo" ? options.backendFramework : options.framework;
  const missingCache = !isSpa && options.cachingTarget === "upstash" && (backend === "laravel"
    ? !options.upstashRedisUrl : !options.upstashUrl || !options.upstashToken);
  return missingDb || missingAuth || missingCache;
}

export function showSuccess(options: ProjectOptions, setupRan = false) {
  if (options.learn) {
    outro(`🎓 Your hands-on learning workspace "${options.projectName}" is ready!

📖 Next Steps:
  1. cd ${options.projectName}
  2. Open ${pc.cyan("GUIDE.md")} in your editor to begin Milestone 1.
  3. Reference ${pc.cyan("LEARN.md")} for stack architecture and syntax reference.

Remember: You learn by building with your own hands. Work milestone by milestone!`);
    return;
  }

  const devCommand =
    options.framework === "laravel" ? "php artisan serve" : "bun dev";

  const installCmd = options.framework === "laravel"
    ? "  composer install\n"
    : "  bun install\n";
  
  if (options.framework === "monorepo") {
    const backendFramework = options.backendFramework!;
    let envInstructions = "";
    if (hasPendingProviderPlaceholders(options)) {
      envInstructions = `⚠️  ACTION REQUIRED:
1. Open "${options.projectName}/backend/.env"
2. Replace the placeholders with your database/auth credentials.
3. Open "${options.projectName}/frontend/.env" (if applicable) and add client keys.
4. Run the following commands to finish setup:
`;
    } else {
      envInstructions = `Next commands:\n`;
    }

    const hasDocker = options.dbTarget === "docker" || options.cachingTarget === "docker";
    const dockerCmd = hasDocker ? "  docker compose up -d\n" : "";
    const dockerOneLiner = hasDocker ? "docker compose up -d && " : "";
    let backendSetup = "";
    let backendSetupOneLiner = "";

    if (["express", "hono", "elysia"].includes(backendFramework)) {
      backendSetup = `  cd backend\n${dockerCmd}  bun run db:generate\n  bun run db:push\n  cd ..\n`;
      backendSetupOneLiner = `cd backend && ${dockerOneLiner}bun run db:generate && bun run db:push && cd ..`;
    } else if (backendFramework === "laravel") {
      backendSetup = `  cd backend\n  composer install\n${dockerCmd}  php artisan key:generate\n  php artisan migrate\n  cd ..\n`;
      backendSetupOneLiner = `cd backend && composer install && ${dockerOneLiner}php artisan key:generate && php artisan migrate && cd ..`;
    } else if (backendFramework === "python") {
      const pipCmd = process.platform === "win32" ? "venv\\Scripts\\pip" : "venv/bin/pip";
      backendSetup = `  cd backend\n${dockerCmd}  python3 -m venv venv\n  ${pipCmd} install -r requirements.txt\n  cd ..\n`;
      backendSetupOneLiner = `cd backend && ${dockerOneLiner}python3 -m venv venv && ${pipCmd} install -r requirements.txt && cd ..`;
    } else if (backendFramework === "go") {
      backendSetup = `  cd backend\n${dockerCmd}  go mod tidy\n  cd ..\n`;
      backendSetupOneLiner = `cd backend && ${dockerOneLiner}go mod tidy && cd ..`;
    } else if (backendFramework === "rust") {
      backendSetup = `  cd backend\n${dockerCmd}  cargo install sqlx-cli\n  sqlx database create\n  sqlx migrate run\n  cd ..\n`;
      backendSetupOneLiner = `cd backend && ${dockerOneLiner}cargo install sqlx-cli && sqlx database create && sqlx migrate run && cd ..`;
    }
    
    const adminNote = formatAdminNote(options, setupRan);
    outro(`Your boilerplate "${options.projectName}" is ready.

${envInstructions}
Manual Execution:
  cd ${options.projectName}
${installCmd}${backendSetup}  bun run dev

Automated One-liner:
  cd ${options.projectName} && ${installCmd.trim()} && ${backendSetupOneLiner} && bun run dev${adminNote}`);
    return;
  }

  if (["python", "go", "rust"].includes(options.framework)) {
    let langCmds = "";
    let langOneLiner = "";
    if (options.framework === "python") {
      const isWin = process.platform === "win32";
      const activateCmd = isWin ? "venv\\\\Scripts\\\\activate" : "source venv/bin/activate";
      langCmds = `  python -m venv venv\n  ${activateCmd}\n  pip install -r requirements.txt\n  uvicorn app.main:app --reload`;
      langOneLiner = `python -m venv venv && ${activateCmd} && pip install -r requirements.txt && uvicorn app.main:app --reload`;
    } else if (options.framework === "go") {
      langCmds = "  go mod tidy\n  go run cmd/api/main.go";
      langOneLiner = "go mod tidy && go run cmd/api/main.go";
    } else if (options.framework === "rust") {
      langCmds = "  cargo install sqlx-cli\n  sqlx database create\n  sqlx migrate run\n  cargo build\n  cargo run";
      langOneLiner = "cargo install sqlx-cli && sqlx database create && sqlx migrate run && cargo build && cargo run";
    }
    let providers: string[] = [];
    if (options.dbTarget === "supabase" && !options.supabaseDbUrl) providers.push("Supabase");
    if (options.dbTarget === "neon" && !options.neonDbUrl) providers.push("Neon Serverless Postgres");
    if (options.cachingTarget === "upstash" && !options.upstashRedisUrl && (!options.upstashUrl || !options.upstashToken)) providers.push("Upstash Redis");
    
    let envInstructions = "Next commands:";
    if (providers.length > 0) {
      const providerString = providers.join(" and ");
      envInstructions = `⚠️  ACTION REQUIRED:\n1. Open "${options.projectName}/.env"\n2. Replace the placeholders with your ${providerString} credentials\n3. Run the following commands to finish setup:`;
    }

    const adminNote = formatAdminNote(options, setupRan);
    outro(`Your boilerplate "${options.projectName}" is ready.

${envInstructions}
Manual Execution:
  cd ${options.projectName}
${langCmds}

Automated One-liner:
  cd ${options.projectName} && ${langOneLiner}${adminNote}`);
    return;
  }

  if (options.framework === "react" || options.framework === "vue") {
    const providerName = options.authTarget === "clerk" ? "Clerk" : "Supabase";
    let envInstructions = "";
    
    if (hasPendingProviderPlaceholders(options)) {
      envInstructions = `⚠️  ACTION REQUIRED:
1. Open "${options.projectName}/.env"
2. Replace the placeholders with your ${providerName} credentials
3. Run the following commands to start your app:`;
    } else {
      envInstructions = `Next commands:`;
    }

    outro(`Your boilerplate "${options.projectName}" is ready.

${envInstructions}

Manual Execution:
  cd ${options.projectName}
${setupRan ? "" : installCmd}  ${devCommand}

Automated One-liner:
  cd ${options.projectName}${setupRan ? "" : " && " + installCmd.trim()} && ${devCommand}`);
    return;
  }

  const generateCmd =
    options.framework === "laravel"
      ? "php artisan key:generate"
      : "bun run db:generate";

  const pushCmd =
    options.framework === "laravel" ? "php artisan migrate" : "bun run db:push";

  const adminNote = formatAdminNote(options, setupRan);

  if (setupRan) {
    outro(
      `Your boilerplate "${options.projectName}" is ready.\n\nSetup commands completed automatically.${adminNote}`,
    );
    return;
  }

  const hasDocker = options.dbTarget === "docker" || options.cachingTarget === "docker";
  const dockerCmd = hasDocker ? "  docker compose up -d\n" : "";
  const dockerOneLiner = hasDocker ? "docker compose up -d && " : "";

  let nodeProviders: string[] = [];
  if (options.dbTarget === "supabase" && !options.supabaseDbUrl) nodeProviders.push("Supabase");
  if (options.dbTarget === "neon" && !options.neonDbUrl) nodeProviders.push("Neon Serverless Postgres");
  if (options.authTarget === "supabase" && (!options.supabaseUrl || !options.supabaseAnonKey)) {
    if (!nodeProviders.includes("Supabase")) nodeProviders.push("Supabase Auth");
  }
  if (options.authTarget === "clerk" && (!options.clerkPublishableKey || !options.clerkSecretKey)) {
    nodeProviders.push("Clerk");
  }
  if (options.cachingTarget === "upstash" && (!options.upstashUrl || !options.upstashToken)) nodeProviders.push("Upstash Redis");

  if (nodeProviders.length > 0) {
    const providerString = nodeProviders.join(" and ");
    outro(`Your boilerplate "${options.projectName}" is ready.

⚠️  ACTION REQUIRED:
1. Open "${options.projectName}/.env"
2. Replace the placeholders with your ${providerString} credentials
3. Run the following commands to finish setup:

Manual Execution:
  cd ${options.projectName}
${dockerCmd}${installCmd}  ${generateCmd}
  ${pushCmd}
  ${devCommand}
  
Automated One-liner:
  cd ${options.projectName} && ${dockerOneLiner}${installCmd ? installCmd.trim() + " && " : ""}${generateCmd} && ${pushCmd} && ${devCommand}${adminNote}`);
    return;
  }

  outro(`Your boilerplate "${options.projectName}" is ready.

Next commands:
Manual Execution:
  cd ${options.projectName}
${dockerCmd}${installCmd}  ${generateCmd}
  ${pushCmd}
  ${devCommand}
  
Automated One-liner:
  cd ${options.projectName} && ${dockerOneLiner}${installCmd ? installCmd.trim() + " && " : ""}${generateCmd} && ${pushCmd} && ${devCommand}${adminNote}`);
}
