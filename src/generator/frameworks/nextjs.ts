import { mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { packageOverrides, packageVersions, resolvePackageVersions } from "../../package-versions";
import { injectVariables, readTemplate } from "../../template-engine";
import type { PackageMap, ProjectOptions } from "../../types";
import { generateDbPassword, generateJwtSecret } from "../shared/files";
import { extractEnvCredentials, formatEnvValue, resolveDockerCompose, resolveNeonDirectUrl, resolveRedisEnv } from "../shared/runtime";

export async function generateNextJsProject(options: ProjectOptions, rootDir = process.cwd()) {
  const targetDir = join(rootDir, options.projectName);
  const dbPassword = generateDbPassword();

  console.log(`\n🚀 Scaffolding Next.js App Router...`);

  await mkdir(join(targetDir, "app"), { recursive: true });

  const versions = resolvePackageVersions([
    "next",
    "react",
    "react-dom",
    "@types/react",
    "@types/react-dom",
    "eslint",
    "eslint-config-next",
    "bcryptjs",
    "@types/bcryptjs",
    "@supabase/supabase-js",
    "@clerk/nextjs",
    "@clerk/backend",
    "ioredis",
    "@upstash/redis",
  ]);

  const nextDependencies: PackageMap = {
    "@prisma/adapter-pg": packageVersions.dependencies["@prisma/adapter-pg"],
    "@prisma/client": packageVersions.dependencies["@prisma/client"],
    next: versions.next!,
    pg: packageVersions.dependencies.pg,
    react: versions.react!,
    "react-dom": versions["react-dom"]!,
  };
  const nextDevDependencies: PackageMap = {
    "@types/bun": packageVersions.devDependencies["@types/bun"],
    "@prisma/config": packageVersions.devDependencies["@prisma/config"],
    "@types/node": packageVersions.devDependencies["@types/node"],
    "@types/pg": packageVersions.devDependencies["@types/pg"],
    "@types/react": versions["@types/react"]!,
    "@types/react-dom": versions["@types/react-dom"]!,
    eslint: versions.eslint!,
    "eslint-config-next": versions["eslint-config-next"]!,
    prisma: packageVersions.devDependencies.prisma,
    typescript: packageVersions.devDependencies.typescript,
  };
  if (options.authTarget === "local") {
    nextDependencies.zod = packageVersions.dependencies.zod;
    nextDependencies.bcryptjs = versions.bcryptjs!;
    nextDependencies.jsonwebtoken = packageVersions.dependencies.jsonwebtoken;
    nextDevDependencies["@types/jsonwebtoken"] = packageVersions.devDependencies["@types/jsonwebtoken"];
    nextDevDependencies["@types/bcryptjs"] = versions["@types/bcryptjs"]!;
  } else if (options.authTarget === "supabase") {
    nextDependencies.zod = packageVersions.dependencies.zod;
    nextDependencies["@supabase/supabase-js"] = versions["@supabase/supabase-js"]!;
  } else if (options.authTarget === "clerk") {
    nextDependencies["@clerk/nextjs"] = versions["@clerk/nextjs"]!;
    nextDependencies["@clerk/backend"] = versions["@clerk/backend"]!;
  }

  if (options.cachingTarget === "docker") {
    nextDependencies.ioredis = versions.ioredis!;
  } else if (options.cachingTarget === "upstash") {
    nextDependencies["@upstash/redis"] = versions["@upstash/redis"]!;
  }

  const pkgJson = {
    name: options.projectName.replace(/[\\/]/g, "-") || "nextjs-app",
    version: "0.1.0",
    private: true,
    scripts: {
      dev: "next dev",
      build: "next build",
      start: "next start",
      test: "bun test",
      postinstall: "prisma generate",
      "db:generate": "bunx --bun prisma generate",
      "db:push": "bunx --bun prisma db push",
      "db:studio": "bunx --bun prisma studio",
    },
    dependencies: nextDependencies,
    devDependencies: nextDevDependencies,
    overrides: { ...packageOverrides },
  };

  console.log(
    `\n🔒 Configuring Security Headers (Helmet & CORS) & Database...`,
  );

  const envPath = join(targetDir, ".env");
  let envContent = "";
  if (options.dbTarget === "supabase") {
    const placeholderDbUrl = "postgresql://postgres:[YOUR-PASSWORD]@aws-0-region.pooler.supabase.com:5432/postgres";
    const dbUrl = options.supabaseDbUrl || placeholderDbUrl;
    const directUrl = options.supabaseDirectUrl || options.supabaseDbUrl || placeholderDbUrl;
    envContent = `DATABASE_URL=${formatEnvValue(dbUrl)}\nDIRECT_URL=${formatEnvValue(directUrl)}\nJWT_SECRET="${generateJwtSecret()}"\n`;
  } else if (options.dbTarget === "neon") {
    const dbUrl = options.neonDbUrl || "postgresql://user:password@ep-wandering-water-123456-pooler.us-east-2.aws.neon.tech/neondb?sslmode=require";
    const directUrl = options.neonDirectUrl || resolveNeonDirectUrl(dbUrl);
    envContent = `DATABASE_URL=${formatEnvValue(dbUrl)}\nDIRECT_URL=${formatEnvValue(directUrl)}\nJWT_SECRET="${generateJwtSecret()}"\n`;
  } else {
    const port = options.dbTarget === "docker" ? (options.dbPort ?? 54320).toString() : "5432";
    const pass = options.dbTarget === "docker" ? dbPassword : "postgres";
    const dbName = options.projectName.replace(/[\\/]/g, "-");
    envContent = `DATABASE_URL="postgresql://postgres:${pass}@localhost:${port}/${dbName}?schema=public"\nJWT_SECRET="${generateJwtSecret()}"\n`;
  }
  if (options.authTarget === "clerk") {
    envContent += `\n# Clerk Auth\nNEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=${formatEnvValue(options.clerkPublishableKey || "YOUR_CLERK_PUBLISHABLE_KEY")}\nCLERK_SECRET_KEY=${formatEnvValue(options.clerkSecretKey || "YOUR_CLERK_SECRET_KEY")}\n`;
  } else if (options.authTarget === "supabase") {
    envContent += `\n# Supabase Auth\nNEXT_PUBLIC_SUPABASE_URL=${formatEnvValue(options.supabaseUrl || "https://your-project.supabase.co")}\nNEXT_PUBLIC_SUPABASE_ANON_KEY=${formatEnvValue(options.supabaseAnonKey || "your-anon-key")}\n`;
  }
  envContent += resolveRedisEnv(options.cachingTarget, options.redisPort, extractEnvCredentials(options));
  await Bun.write(envPath, envContent);

  const prismaClientStub = options.dbTarget === "supabase" || options.dbTarget === "neon"
    ? await readTemplate("express/prisma-client.supabase.ts")
    : await readTemplate("express/prisma-client.default.ts");

  const files: Array<[string, string | undefined]> = [
    ["package.json", JSON.stringify(pkgJson, null, 2)],
    ["next-env.d.ts", "/// <reference types=\"next\" />\n/// <reference types=\"next/image-types/global\" />\n\n// This file is generated by Next.js. Do not edit it directly.\n"],
    ["next.config.mjs", await readTemplate("nextjs/next.config.mjs")],
    ["tsconfig.json", JSON.stringify({
      compilerOptions: {
        target: "ES2017",
        lib: ["dom", "dom.iterable", "esnext"],
        allowJs: true,
        skipLibCheck: true,
        types: ["node", "bun"],
        strict: true,
        noEmit: true,
        esModuleInterop: true,
        module: "esnext",
        moduleResolution: "bundler",
        resolveJsonModule: true,
        isolatedModules: true,
        jsx: "react-jsx",
        incremental: true,
        plugins: [{ name: "next" }],
        paths: { "@/*": ["./*"] },
      },
      include: ["next-env.d.ts", "**/*.ts", "**/*.tsx", ".next/types/**/*.ts", ".next/dev/types/**/*.ts"],
      exclude: ["node_modules"],
    }, null, 2)],
    ["app/layout.tsx", "import type { ReactNode } from \"react\";\nimport \"./globals.css\";\n\nexport const metadata = {\n  title: \"Qwykz Next App\",\n  description: \"Generated by qwykz\",\n};\n\nexport default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {\n  return (\n    <html lang=\"en\">\n      <body>{children}</body>\n    </html>\n  );\n}\n"],
    ["app/globals.css", ":root {\n  color-scheme: light;\n}\n\n* {\n  box-sizing: border-box;\n}\n\nbody {\n  margin: 0;\n  background: #f8fafc;\n  color: #111827;\n  font-family: Arial, Helvetica, sans-serif;\n}\n\nbutton,\ninput {\n  font: inherit;\n}\n"],
    ["prisma/schema.prisma", await readTemplate("express/schema.prisma")],
    ["prisma.config.ts", await readTemplate("express/prisma.config.ts")],
    ["lib/prisma.ts", prismaClientStub],
    ["app/api/health/route.ts", await readTemplate("nextjs/health.route.ts")],
    ["__tests__/example.test.ts", await readTemplate("nextjs/example.test.ts.stub")],
  ];

  if (options.authTarget === "local") {
    files.push(["app/api/auth/register/route.ts", await readTemplate("nextjs/auth.route.ts")]);
    files.push(["app/api/auth/login/route.ts", await readTemplate("nextjs/login.route.ts")]);
  }

  if (options.authTarget === "clerk") {
    files.push(["app/api/me/route.ts", await readTemplate("nextjs/me.route.ts")]);
    files.push(["lib/identity.ts", await readTemplate("nextjs/identity.clerk.ts")]);
    files.push(["middleware.ts", await readTemplate("nextjs/clerk-middleware.ts.stub")]);
    files.push(["app/page.tsx", await readTemplate("nextjs/page.clerk.tsx.stub")]);
  } else if (options.authTarget === "supabase") {
    files.push(["app/api/me/route.ts", await readTemplate("nextjs/me.route.ts")]);
    files.push(["lib/identity.ts", await readTemplate("nextjs/identity.supabase.ts")]);
    files.push(["app/page.tsx", await readTemplate("nextjs/page.supabase.tsx.stub")]);
    const supabaseClient = await readTemplate("react/supabase.ts.stub");
    files.push(["lib/supabase.ts", supabaseClient.replace(/import\.meta\.env\.VITE/g, "process.env.NEXT_PUBLIC")]);
    files.push(["lib/AuthContext.tsx", await readTemplate("react/AuthContext.tsx.stub")]);
  } else {
    files.push(["app/page.tsx", await readTemplate("nextjs/page.local.tsx.stub")]);
  }

  if (options.dbTarget === "docker" || options.cachingTarget === "docker") {
    files.push(["docker-compose.yml", await resolveDockerCompose(options.projectName, dbPassword, options.dbTarget, options.cachingTarget, options.dbPort, options.redisPort)]);
  }

  if (options.cachingTarget === "docker") {
    files.push(["lib/redis.ts", await readTemplate("nextjs/redis.docker.ts")]);
  } else if (options.cachingTarget === "upstash") {
    files.push(["lib/redis.ts", await readTemplate("express/redis.upstash.ts")]);
  }

  if (options.cachingTarget !== "none") {
    const expiry = options.cachingTarget === "upstash" ? "{ ex: 30 }" : '"EX", 30';
    files.push(["app/api/cache/route.ts", injectVariables(await readTemplate("nextjs/cache.route.ts.stub"), { CACHE_EXPIRY: expiry })]);
  }

  await Promise.all(
    files.map(async ([path, content]) => {
      const fullPath = join(targetDir, path);
      await mkdir(dirname(fullPath), { recursive: true });
      await Bun.write(fullPath, content || "");
    })
  );

  if (options.authTarget === "clerk") {
    const layoutPath = join(targetDir, "app", "layout.tsx");
    let layoutContent = await Bun.file(layoutPath).text();
    layoutContent = layoutContent.replace(
      "import \"./globals.css\";",
      "import \"./globals.css\";\nimport { ClerkProvider } from \"@clerk/nextjs\";"
    );
    layoutContent = layoutContent.replace(
      "<body>{children}</body>",
      "<body><ClerkProvider>{children}</ClerkProvider></body>"
    );
    await Bun.write(layoutPath, layoutContent);
  }

}
