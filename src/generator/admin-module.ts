import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { readTemplate } from "../template-engine";
import type { Framework, ProjectOptions } from "../types";

const BACKENDS = new Set(["express", "hono", "elysia", "python", "go", "rust", "laravel"]);
const NODE_BACKENDS = new Set(["express", "hono", "elysia"]);
const FRONTENDS = new Set(["react", "vue"]);

function replaceOnce(source: string, search: string, replacement: string, file: string): string {
  const index = source.indexOf(search);
  if (index < 0) throw new Error(`Could not add Admin module: expected integration point not found in ${file}`);
  return source.slice(0, index) + replacement + source.slice(index + search.length);
}

async function writeTemplate(targetDir: string, targetPath: string, templatePath: string): Promise<void> {
  const destination = join(targetDir, targetPath);
  await mkdir(dirname(destination), { recursive: true });
  await writeFile(destination, await readTemplate(templatePath));
}

async function readText(targetDir: string, path: string): Promise<string> {
  return readFile(join(targetDir, path), "utf8");
}

async function updateText(targetDir: string, path: string, content: string): Promise<void> {
  await writeFile(join(targetDir, path), content);
}

async function addNodeAdmin(
  targetDir: string,
  framework: "express" | "hono" | "elysia",
  authTarget: ProjectOptions["authTarget"],
): Promise<void> {
  if (framework === "express") {
    await Promise.all([
      writeTemplate(targetDir, "src/controllers/admin.controller.ts", "express/admin.controller.ts"),
      writeTemplate(targetDir, "src/middlewares/admin.guard.ts", "express/admin.guard.ts"),
      writeTemplate(targetDir, "src/routes/admin.routes.ts", "express/admin.routes.ts"),
    ]);
  } else if (framework === "hono") {
    await Promise.all([
      writeTemplate(targetDir, "src/middlewares/admin.guard.ts", "hono/admin.guard.ts"),
      writeTemplate(targetDir, "src/routes/admin.routes.ts", "hono/admin.routes.ts"),
    ]);
  } else {
    await writeTemplate(targetDir, "src/routes/admin.routes.ts", "elysia/admin.routes.ts");
  }

  const serverPath = "src/index.ts";
  let server = await readText(targetDir, serverPath);
  if (framework === "express") {
    server = replaceOnce(
      server,
      'import { userRouter } from "./routes/user.routes";\n',
      'import { userRouter } from "./routes/user.routes";\nimport { adminRouter } from "./routes/admin.routes";\n',
      serverPath,
    );
    server = replaceOnce(
      server,
      'app.use("/api/users", userRouter);\n',
      'app.use("/api/users", userRouter);\napp.use("/api/admin", adminRouter);\n',
      serverPath,
    );
  } else if (framework === "hono") {
    server = replaceOnce(
      server,
      'import { userRouter } from "./routes/user.routes";\n',
      'import { userRouter } from "./routes/user.routes";\nimport { adminRouter } from "./routes/admin.routes";\n',
      serverPath,
    );
    server = replaceOnce(
      server,
      'app.route("/api/users", userRouter);\n',
      'app.route("/api/users", userRouter);\napp.route("/api/admin", adminRouter);\n',
      serverPath,
    );
  } else {
    server = replaceOnce(
      server,
      'import { userRouter } from "./routes/user.routes";\n',
      'import { userRouter } from "./routes/user.routes";\nimport { adminRouter } from "./routes/admin.routes";\n',
      serverPath,
    );
    server = replaceOnce(server, "  .use(userRouter)\n", "  .use(userRouter)\n  .use(adminRouter)\n", serverPath);
  }
  await updateText(targetDir, serverPath, server);
  await writeTemplate(targetDir, "src/lib/admin-users.ts", "admin/prisma/admin-users.ts");
  await writeTemplate(
    targetDir,
    "src/lib/admin-create-user.ts",
    authTarget === "local" ? "admin/prisma/admin-create-local.ts" : "admin/prisma/admin-create-managed.ts",
  );
  await writeTemplate(targetDir, "scripts/promote-admin.ts", "express/promote-admin.ts");

  const packagePath = join(targetDir, "package.json");
  const packageJson = JSON.parse(await readFile(packagePath, "utf8")) as {
    scripts: Record<string, string>;
  };
  packageJson.scripts["admin:promote"] = "bun run scripts/promote-admin.ts";
  if (authTarget === "local") {
    await writeTemplate(targetDir, "scripts/provision-admin.ts", "express/provision-admin.ts");
    packageJson.scripts["admin:provision"] = "bun run scripts/provision-admin.ts";
  } else {
    await writeTemplate(targetDir, "scripts/enroll-admin-user.ts", "admin/prisma/enroll-admin-user.ts");
    packageJson.scripts["admin:enroll"] = "bun run scripts/enroll-admin-user.ts";
    if (authTarget === "supabase") {
      await writeTemplate(targetDir, "scripts/provision-admin.ts", "express/provision-admin.supabase.ts");
      packageJson.scripts["admin:provision"] = "bun run scripts/provision-admin.ts";
    } else if (authTarget === "clerk") {
      await writeTemplate(targetDir, "scripts/provision-admin.ts", "express/provision-admin.clerk.ts");
      packageJson.scripts["admin:provision"] = "bun run scripts/provision-admin.ts";
    }
  }
  await writeFile(packagePath, `${JSON.stringify(packageJson, null, 2)}\n`);
}

async function addPythonAdmin(targetDir: string): Promise<void> {
  await writeTemplate(targetDir, "app/api/routes/admin.py", "admin/python/admin.py");
  await writeTemplate(targetDir, "scripts/promote_admin.py", "admin/python/promote_admin.py");
  await writeTemplate(targetDir, "scripts/provision_admin.py", "admin/python/provision_admin.py");
  const path = "app/main.py";
  let source = await readText(targetDir, path);
  source = replaceOnce(
    source,
    "from app.api.routes import auth, health, users\n",
    "from app.api.routes import admin, auth, health, users\n",
    path,
  );
  source = replaceOnce(
    source,
    'app.include_router(users.router, prefix="/api/users", tags=["users"])\n',
    'app.include_router(users.router, prefix="/api/users", tags=["users"])\n' +
      'app.include_router(admin.router, prefix="/api/admin", tags=["admin"])\n',
    path,
  );
  await updateText(targetDir, path, source);
}

async function addGoAdmin(targetDir: string): Promise<void> {
  const moduleName = (await readText(targetDir, "go.mod")).match(/^module (\S+)$/m)?.[1];
  if (!moduleName) throw new Error("Could not read the generated Go module name");
  for (const [path, template] of [
    ["internal/handlers/admin.go", "admin/go/admin.go"],
    ["cmd/promote-admin/main.go", "admin/go/promote-admin-main.go"],
    ["cmd/provision-admin/main.go", "admin/go/provision-admin-main.go"],
  ] as const) {
    const destination = join(targetDir, path);
    await mkdir(dirname(destination), { recursive: true });
    await writeFile(destination, (await readTemplate(template)).replaceAll("qwykz-app", moduleName));
  }
  const path = "cmd/api/main.go";
  let source = await readText(targetDir, path);
  source = replaceOnce(
    source,
    "\t// Example protected route showing RBAC usage\n",
    "\tadmin := api.Group(\"/admin\", middleware.RequireRole(models.RoleAdmin))\n" +
      "\tadmin.Get(\"/stats\", handlers.AdminStats)\n" +
      "\tadmin.Get(\"/users\", handlers.AdminListUsers)\n" +
      "\tadmin.Post(\"/users\", handlers.AdminCreateUser)\n" +
      "\tadmin.Patch(\"/users/:id/role\", handlers.AdminUpdateUserRole)\n" +
      "\tadmin.Delete(\"/users/:id\", handlers.AdminDeleteUser)\n\n" +
      "\t// Example protected route showing RBAC usage\n",
    path,
  );
  await updateText(targetDir, path, source);
}

async function addRustAdmin(targetDir: string): Promise<void> {
  await writeTemplate(targetDir, "src/api/handlers/admin.rs", "admin/rust/admin.rs");
  await writeTemplate(targetDir, "src/bin/promote_admin.rs", "admin/rust/promote_admin.rs");
  await writeTemplate(targetDir, "src/bin/provision_admin.rs", "admin/rust/provision_admin.rs");
  const handlerModule = "src/api/handlers/mod.rs";
  await updateText(targetDir, handlerModule, `pub mod admin;\n${await readText(targetDir, handlerModule)}`);
  const cargo = await readText(targetDir, "Cargo.toml");
  await updateText(targetDir, "Cargo.toml", cargo.replace(/^name = (.+)$/m, "$&\ndefault-run = $1"));

  const path = "src/main.rs";
  let source = await readText(targetDir, path);
  source = replaceOnce(source, "    auth::{login, register},\n", "    admin,\n    auth::{login, register},\n", path);
  source = replaceOnce(source, "    routing::{get, post},\n", "    routing::{delete, get, patch, post},\n", path);
  source = replaceOnce(
    source,
    "            Method::POST,\n",
    "            Method::POST,\n            Method::PATCH,\n",
    path,
  );
  source = replaceOnce(
    source,
    "        .nest(\"/api/users\", users_routes)\n",
    "        .nest(\"/api/users\", users_routes)\n" +
      "        .nest(\n" +
      "            \"/api/admin\",\n" +
      "            Router::new()\n" +
      "                .route(\"/stats\", get(admin::stats))\n" +
      "                .route(\"/users\", get(admin::list_users).post(admin::create_user))\n" +
      "                .route(\"/users/:id/role\", patch(admin::update_user_role))\n" +
      "                .route(\"/users/:id\", delete(admin::delete_user)),\n" +
      "        )\n",
    path,
  );
  await updateText(targetDir, path, source);
}

async function addLaravelAdmin(targetDir: string): Promise<void> {
  await writeTemplate(
    targetDir,
    "app/Http/Controllers/Api/AdminController.php",
    "laravel/app/Http/Controllers/Api/AdminController.php",
  );
  await writeTemplate(
    targetDir,
    "app/Http/Middleware/EnsureAdmin.php",
    "laravel/app/Http/Middleware/EnsureAdmin.php",
  );
  await writeTemplate(
    targetDir,
    "database/migrations/2026_12_20_000000_add_role_to_users_table.php",
    "laravel/migrations/add-role.stub",
  );
  const routesPath = "routes/api.php";
  await updateText(
    targetDir,
    routesPath,
    `${await readText(targetDir, routesPath)}\n${await readTemplate("laravel/routes/admin-api.stub")}`,
  );
  const consolePath = "routes/console.php";
  await updateText(
    targetDir,
    consolePath,
    `${await readText(targetDir, consolePath)}\n${await readTemplate("laravel/routes/promote-admin.stub")}\n${await readTemplate("laravel/routes/provision-admin.stub")}`,
  );
}

async function addBackendAdmin(
  targetDir: string,
  framework: Framework,
  authTarget: ProjectOptions["authTarget"],
): Promise<void> {
  switch (framework) {
    case "express":
      await addNodeAdmin(targetDir, "express", authTarget);
      return;
    case "hono":
      await addNodeAdmin(targetDir, "hono", authTarget);
      return;
    case "elysia":
      await addNodeAdmin(targetDir, "elysia", authTarget);
      return;
    case "python":
      await addPythonAdmin(targetDir);
      return;
    case "go":
      await addGoAdmin(targetDir);
      return;
    case "rust":
      await addRustAdmin(targetDir);
      return;
    case "laravel":
      await addLaravelAdmin(targetDir);
      return;
    default:
      throw new Error(`The Admin module is not supported for backend framework ${framework}`);
  }
}

export function supportsLocalAdminProvisioning(options: ProjectOptions): boolean {
  if (options.authTarget !== "local") return false;
  if (options.framework === "nextjs") return true;
  if (BACKENDS.has(options.framework)) return true;
  if (options.framework === "monorepo" && options.backendFramework && BACKENDS.has(options.backendFramework)) {
    return true;
  }
  return false;
}

export function supportsSupabaseAdminProvisioning(options: ProjectOptions): boolean {
  if (options.authTarget !== "supabase") return false;
  if (options.framework === "nextjs" || NODE_BACKENDS.has(options.framework)) return true;
  if (options.framework === "monorepo" && options.backendFramework && NODE_BACKENDS.has(options.backendFramework)) {
    return true;
  }
  return false;
}

export function supportsClerkAdminProvisioning(options: ProjectOptions): boolean {
  if (options.authTarget !== "clerk") return false;
  if (options.framework === "nextjs" || NODE_BACKENDS.has(options.framework)) return true;
  if (options.framework === "monorepo" && options.backendFramework && NODE_BACKENDS.has(options.backendFramework)) {
    return true;
  }
  return false;
}

export function supportsAdminProvisioning(options: ProjectOptions): boolean {
  return (
    supportsLocalAdminProvisioning(options) ||
    supportsSupabaseAdminProvisioning(options) ||
    supportsClerkAdminProvisioning(options)
  );
}

export function canRunAutomaticAdminProvisioning(options: ProjectOptions): boolean {
  if (!options.adminModule || !options.adminEmail || !options.adminPassword) return false;
  if (!supportsAdminProvisioning(options)) return false;
  if (options.authTarget === "supabase") {
    return Boolean(options.supabaseUrl && options.supabaseAnonKey);
  }
  if (options.authTarget === "clerk") {
    return Boolean(options.clerkSecretKey);
  }
  return true;
}

export function getAdminOptionError(options: ProjectOptions): string | undefined {
  if (options.learn) return "--admin cannot be combined with --learn. Choose the standard scaffold to use the Admin module.";
  if (!BACKENDS.has(options.framework) && !FRONTENDS.has(options.framework) &&
      options.framework !== "nextjs" && options.framework !== "monorepo") {
    return `The Admin module is not supported for framework ${options.framework}`;
  }
  if (options.framework === "monorepo" &&
      (!options.backendFramework || !BACKENDS.has(options.backendFramework) ||
       !options.frontendFramework || !FRONTENDS.has(options.frontendFramework))) {
    return "The Admin module in a monorepo requires a supported backend and React or Vue frontend.";
  }
  if (options.framework === "nextjs" && !["local", "supabase", "clerk"].includes(options.authTarget)) {
    return "The Admin module for Next.js requires local, Supabase, or Clerk authentication.";
  }
}

export function validateAdminOptions(options: ProjectOptions): void {
  if (!options.adminModule) return;
  const error = getAdminOptionError(options);
  if (error) throw new Error(error);
}

export async function applyAdminModule(rootDir: string, options: ProjectOptions): Promise<void> {
  if (!options.adminModule) return;
  validateAdminOptions(options);

  if (options.framework === "monorepo") {
    const backendOptions = { ...options, framework: options.backendFramework!, projectName: `${options.projectName}/backend` };
    const frontendOptions = { ...options, framework: options.frontendFramework!, projectName: `${options.projectName}/frontend` };
    await addBackendAdmin(
      join(rootDir, backendOptions.projectName),
      backendOptions.framework,
      backendOptions.authTarget,
    );
    await addFrontendAdmin(join(rootDir, frontendOptions.projectName), frontendOptions.framework, frontendOptions);
    return;
  }

  const targetDir = join(rootDir, options.projectName);
  if (BACKENDS.has(options.framework)) {
    await addBackendAdmin(targetDir, options.framework, options.authTarget);
  } else if (options.framework === "nextjs") {
    await addNextAdmin(targetDir, options.authTarget);
  } else {
    await addFrontendAdmin(targetDir, options.framework, options);
  }
}

async function addFrontendAdmin(
  targetDir: string,
  framework: Framework,
  options: ProjectOptions,
): Promise<void> {
  if (framework === "react") {
    await writeTemplate(targetDir, "src/components/AdminPanel.tsx", "react/AdminPanel.tsx.stub");
    const appPath = "src/App.tsx";
    let app = await readText(targetDir, appPath);
    if (options.authTarget === "clerk") {
      app = replaceOnce(app, "import { useState, useEffect } from 'react'\n", "import { useState, useEffect } from 'react'\nimport AdminPanel from './components/AdminPanel'\n", appPath);
      app = replaceOnce(app, "  const [backendStatus, setBackendStatus] = useState<string>(\"Testing connection...\")\n", "  const [backendStatus, setBackendStatus] = useState<string>(\"Testing connection...\")\n  const [adminMode, setAdminMode] = useState(false)\n", appPath);
      app = replaceOnce(app, "  return (\n    <div className=\"min-h-screen bg-gray-100\">", "  if (adminMode) return <AdminPanel getToken={getToken} managedAuth={true} onBack={() => setAdminMode(false)} />\n\n  return (\n    <div className=\"min-h-screen bg-gray-100\">", appPath);
      app = replaceOnce(app, "              <UserButton />", "              <button onClick={() => setAdminMode(true)} className=\"mr-4 rounded-md bg-gray-100 px-4 py-2 text-sm\">Admin</button>\n              <UserButton />", appPath);
    } else if (options.authTarget === "supabase") {
      app = replaceOnce(app, "import { AuthProvider, useAuth } from './lib/AuthContext'\n", "import { AuthProvider, useAuth } from './lib/AuthContext'\nimport AdminPanel from './components/AdminPanel'\n", appPath);
      app = replaceOnce(app, "  const [backendStatus, setBackendStatus] = useState<string>(\"Testing connection...\")\n", "  const [backendStatus, setBackendStatus] = useState<string>(\"Testing connection...\")\n  const [adminMode, setAdminMode] = useState(false)\n", appPath);
      app = replaceOnce(app, "  return (\n    <div className=\"min-h-screen bg-gray-100\">", "  if (adminMode && session) return <AdminPanel token={session.access_token} currentUserId={user?.id} managedAuth={true} onBack={() => setAdminMode(false)} />\n\n  return (\n    <div className=\"min-h-screen bg-gray-100\">", appPath);
      app = replaceOnce(app, "              <button \n                onClick={signOut}", "              <button onClick={() => setAdminMode(true)} className=\"mr-4 rounded-md bg-gray-100 px-4 py-2 text-sm\">Admin</button>\n              <button \n                onClick={signOut}", appPath);
    } else {
      app = replaceOnce(app, 'import { useState, useEffect } from "react";\n', 'import { useState, useEffect } from "react";\nimport AdminPanel from "./components/AdminPanel";\n', appPath);
      app = replaceOnce(app, '  const [token, setToken] = useState<string | null>(localStorage.getItem("token"));\n', '  const [token, setToken] = useState<string | null>(localStorage.getItem("token"));\n  const [adminMode, setAdminMode] = useState(false);\n', appPath);
      app = replaceOnce(app, '  return (\n    <div className="min-h-screen bg-gray-50 p-8">', '  if (adminMode && token) return <AdminPanel token={token} onBack={() => setAdminMode(false)} />;\n\n  return (\n    <div className="min-h-screen bg-gray-50 p-8">', appPath);
      app = replaceOnce(app, '            <h1 className="text-2xl font-bold text-gray-800">Dashboard</h1>\n', '            <h1 className="text-2xl font-bold text-gray-800">Dashboard</h1>\n            <button onClick={() => setAdminMode(true)} className="mt-2 text-sm text-blue-700">Admin Panel</button>\n', appPath);
    }
    await updateText(targetDir, appPath, app);
    return;
  }

  if (framework === "vue") {
    await writeTemplate(targetDir, "src/components/AdminPanel.vue", "vue/AdminPanel.vue.stub");
    const appPath = "src/App.vue";
    let app = await readText(targetDir, appPath);
    app = replaceOnce(app, "<script setup lang=\"ts\">\n", "<script setup lang=\"ts\">\nimport AdminPanel from './components/AdminPanel.vue'\n", appPath);
    if (options.authTarget === "clerk") {
      app = replaceOnce(app, "const backendStatus = ref<string>('Testing connection...')\n", "const backendStatus = ref<string>('Testing connection...')\nconst adminMode = ref(false)\n", appPath);
      app = replaceOnce(app, '  <div v-if="isSignedIn" class="min-h-screen bg-gray-100">', '  <AdminPanel v-if="isSignedIn && adminMode" :get-token="getToken" :managed-auth="true" @back="adminMode = false" />\n  <div v-else-if="isSignedIn" class="min-h-screen bg-gray-100">', appPath);
      app = replaceOnce(app, '            <UserButton />', '            <button class="mr-4 rounded-md bg-gray-100 px-4 py-2 text-sm" @click="adminMode = true">Admin</button>\n            <UserButton />', appPath);
    } else if (options.authTarget === "supabase") {
      app = replaceOnce(app, "const backendStatus = ref<string>('Testing connection...')\n", "const backendStatus = ref<string>('Testing connection...')\nconst adminMode = ref(false)\n", appPath);
      app = replaceOnce(app, '  <div v-else-if="session" class="min-h-screen bg-gray-100">', '  <AdminPanel v-else-if="session && adminMode" :token="session.access_token" :current-user-id="user?.id" :managed-auth="true" @back="adminMode = false" />\n  <div v-else-if="session" class="min-h-screen bg-gray-100">', appPath);
      app = replaceOnce(app, '            <button \n              @click="signOut"', '            <button @click="adminMode = true" class="mr-4 rounded-md bg-gray-100 px-4 py-2 text-sm">Admin</button>\n            <button \n              @click="signOut"', appPath);
    } else {
      app = replaceOnce(app, "const token = ref<string | null>(localStorage.getItem('token'))\n", "const token = ref<string | null>(localStorage.getItem('token'))\nconst adminMode = ref(false)\n", appPath);
      app = replaceOnce(app, '  <div v-else class="min-h-screen bg-gray-50 p-8">', '  <AdminPanel v-else-if="token && adminMode" :token="token" @back="adminMode = false" />\n  <div v-else class="min-h-screen bg-gray-50 p-8">', appPath);
      app = replaceOnce(app, '          <h1 class="text-2xl font-bold text-gray-800">Dashboard</h1>\n', '          <h1 class="text-2xl font-bold text-gray-800">Dashboard</h1>\n          <button @click="adminMode = true" class="mt-2 text-sm text-blue-700">Admin Panel</button>\n', appPath);
    }
    await updateText(targetDir, appPath, app);
    return;
  }

  throw new Error(`The Admin module is not supported for frontend framework ${framework}`);
}

async function addNextAdmin(targetDir: string, authTarget: ProjectOptions["authTarget"]): Promise<void> {
  const managed = authTarget === "supabase" || authTarget === "clerk";
  await writeTemplate(targetDir, "lib/admin.ts", managed ? "nextjs/admin.managed.lib.ts" : "nextjs/admin.lib.ts");
  await writeTemplate(targetDir, "lib/admin-users.ts", "admin/prisma/admin-users.ts");
  await writeTemplate(targetDir, "lib/admin-create-user.ts", managed ? "admin/prisma/admin-create-managed.ts" : "admin/prisma/admin-create-nextjs.ts");
  await writeTemplate(targetDir, "scripts/promote-admin.ts", "nextjs/promote-admin.ts");
  if (managed) {
    let provision = (await readTemplate(`express/provision-admin.${authTarget}.ts`)).replace("../src/lib/prisma", "../lib/prisma");
    if (authTarget === "supabase") provision = provision.replaceAll("SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_URL").replaceAll("SUPABASE_ANON_KEY", "NEXT_PUBLIC_SUPABASE_ANON_KEY");
    await writeFile(join(targetDir, "scripts/provision-admin.ts"), provision);
    const enroll = (await readTemplate("admin/prisma/enroll-admin-user.ts")).replace("../src/lib/prisma", "../lib/prisma");
    await writeFile(join(targetDir, "scripts/enroll-admin-user.ts"), enroll);
  } else {
    await writeTemplate(targetDir, "scripts/provision-admin.ts", "nextjs/provision-admin.ts");
  }
  await writeTemplate(targetDir, "app/api/admin/stats/route.ts", "nextjs/admin.stats.route.ts");
  await writeTemplate(targetDir, "app/api/admin/users/route.ts", "nextjs/admin.users.route.ts");
  await writeTemplate(targetDir, "app/api/admin/users/[id]/role/route.ts", "nextjs/admin.role.route.ts");
  await writeTemplate(targetDir, "app/api/admin/users/[id]/route.ts", "nextjs/admin.delete.route.ts");
  await writeTemplate(targetDir, "app/admin/page.tsx", managed ? `nextjs/admin.${authTarget}.page.tsx.stub` : "nextjs/admin.page.tsx.stub");
  if (managed) {
    const panel = (await readTemplate("react/AdminPanel.tsx.stub")).replace(/^  const apiUrl = .+;$/m, '  const apiUrl = "/api/admin";');
    await writeFile(join(targetDir, "app/admin/AdminPanel.tsx"), panel);
  }
  const packagePath = join(targetDir, "package.json");
  const packageJson = JSON.parse(await readFile(packagePath, "utf8")) as {
    scripts: Record<string, string>;
  };
  packageJson.scripts["admin:promote"] = "bun run scripts/promote-admin.ts";
  packageJson.scripts["admin:provision"] = "bun run scripts/provision-admin.ts";
  if (managed) packageJson.scripts["admin:enroll"] = "bun run scripts/enroll-admin-user.ts";
  await writeFile(packagePath, `${JSON.stringify(packageJson, null, 2)}\n`);

  const pagePath = "app/page.tsx";
  let page = await readText(targetDir, pagePath);
  const dashboardTitle = /(<h[12][^>]*>Dashboard<\/h[12]>)/;
  if (dashboardTitle.test(page)) {
    page = page.replace(dashboardTitle, '$1\n                <a href="/admin" className="rounded bg-gray-100 px-4 py-2 text-sm">Admin Panel</a>');
  } else {
    page = page.replace("<main", '<a href="/admin" className="rounded bg-gray-100 px-4 py-2 text-sm">Admin Panel</a>\n      <main');
  }
  await updateText(targetDir, pagePath, page);
}
