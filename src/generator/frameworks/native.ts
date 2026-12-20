import { join } from "node:path";
import { readTemplate } from "../../template-engine";
import type { ProjectOptions } from "../../types";
import {
  copyDirectoryRecursive,
  generateDbPassword,
  generateJwtSecret,
} from "../shared/files";
import { extractEnvCredentials, resolveBackendPort, resolveDockerCompose, resolveEnvFile } from "../shared/runtime";

export async function generatePythonProject(options: ProjectOptions, rootDir = process.cwd()) {
  const targetDir = join(rootDir, options.projectName);
  console.log(`\n🚀 Scaffolding Python (FastAPI)...`);

  await copyDirectoryRecursive(
    "python",
    targetDir,
    { "qwykz-app": options.projectName }
  );

  const jwtSecret = generateJwtSecret();
  const dbPassword = generateDbPassword();
  let envContent = await resolveEnvFile(options.dbTarget, options.projectName, jwtSecret, dbPassword, options.authTarget, options.cachingTarget, options.dbPort, options.redisPort, undefined, extractEnvCredentials(options));
  envContent = envContent.replace('?schema=public', '');

  if (options.cachingTarget !== "none") {
    const configPath = join(targetDir, "app/core/config.py");
    const config = await Bun.file(configPath).text();
    await Bun.write(configPath, config.replace("    DATABASE_URL: str", '    DATABASE_URL: str\n    REDIS_URL: str = "redis://localhost:6379"'));
    const redisStub = await readTemplate("python/redis.py.stub");
    await Bun.write(join(targetDir, "app/core/redis.py"), redisStub);
    await Bun.write(join(targetDir, "app/api/routes/cache.py"), await readTemplate("python/cache.py.stub"));
    const mainPath = join(targetDir, "app/main.py");
    const main = await Bun.file(mainPath).text();
    await Bun.write(mainPath, main.replace("from app.api.routes import auth, health, users", "from app.api.routes import auth, health, users\nfrom app.api.routes import cache")
      .replace('app.include_router(health.router', 'app.include_router(cache.router, prefix="/api/cache", tags=["cache"])\napp.include_router(health.router'));
    const reqPath = join(targetDir, "requirements.txt");
    const reqText = await Bun.file(reqPath).text();
    await Bun.write(reqPath, reqText + "redis>=5.0.1\n");
  }

  if (options.dbTarget === "docker" || options.cachingTarget === "docker") {
    const dc = await resolveDockerCompose(options.projectName, dbPassword, options.dbTarget, options.cachingTarget, options.dbPort, options.redisPort);
    await Bun.write(join(targetDir, "docker-compose.yml"), dc);
  }

  await Bun.write(join(targetDir, ".env"), envContent);
}

export async function generateGoProject(options: ProjectOptions, rootDir = process.cwd()) {
  const targetDir = join(rootDir, options.projectName);
  console.log(`\n🚀 Scaffolding Go (Fiber)...`);

  await copyDirectoryRecursive(
    "go",
    targetDir,
    { "qwykz-app": options.projectName }
  );

  const jwtSecret = generateJwtSecret();
  const dbPassword = generateDbPassword();
  let envContent = await resolveEnvFile(options.dbTarget, options.projectName, jwtSecret, dbPassword, options.authTarget, options.cachingTarget, options.dbPort, options.redisPort, undefined, extractEnvCredentials(options));
  envContent = envContent.replace('?schema=public', '');

  if (options.cachingTarget !== "none") {
    const redisStub = await readTemplate("go/redis.go.stub");
    await Bun.spawn(["mkdir", "-p", join(targetDir, "internal/cache")]).exited;
    await Bun.write(join(targetDir, "internal/cache/redis.go"), redisStub);
    const cacheRoute = (await readTemplate("go/cache.go.stub")).replaceAll("qwykz-app", options.projectName);
    await Bun.write(join(targetDir, "internal/handlers/cache.go"), cacheRoute);
    const mainPath = join(targetDir, "cmd/api/main.go");
    const main = await Bun.file(mainPath).text();
    await Bun.write(mainPath, main.replace(`"${options.projectName}/internal/database"`, `"${options.projectName}/internal/database"\n\t"${options.projectName}/internal/cache"`)
      .replace("database.Connect()", "database.Connect()\n\tcache.InitRedis()")
      .replace('api := app.Group("/api")', 'api := app.Group("/api")\n\tapi.Get("/cache", handlers.CacheProbe)'));
    const modPath = join(targetDir, "go.mod");
    const modText = await Bun.file(modPath).text();
    await Bun.write(modPath, modText + "\nrequire github.com/redis/go-redis/v9 v9.5.1\n");
  }

  if (options.dbTarget === "docker" || options.cachingTarget === "docker") {
    const dc = await resolveDockerCompose(options.projectName, dbPassword, options.dbTarget, options.cachingTarget, options.dbPort, options.redisPort);
    await Bun.write(join(targetDir, "docker-compose.yml"), dc);
  }

  await Bun.write(join(targetDir, ".env"), envContent);
}

export async function generateRustProject(options: ProjectOptions, rootDir = process.cwd()) {
  const targetDir = join(rootDir, options.projectName);
  console.log(`\n🚀 Scaffolding Rust (Axum)...`);

  await copyDirectoryRecursive(
    "rust",
    targetDir,
    { "qwykz-app": options.projectName }
  );

  const jwtSecret = generateJwtSecret();
  const dbPassword = generateDbPassword();
  const envContent = await resolveEnvFile(
    options.dbTarget, options.projectName, jwtSecret, dbPassword, options.authTarget,
    options.cachingTarget, options.dbPort, options.redisPort, resolveBackendPort("rust"),
    extractEnvCredentials(options),
  );

  if (options.cachingTarget !== "none") {
    const redisStub = await readTemplate("rust/redis.rs.stub");
    await Bun.spawn(["mkdir", "-p", join(targetDir, "src/cache")]).exited;
    await Bun.write(join(targetDir, "src/cache/mod.rs"), "pub mod redis;\n");
    await Bun.write(join(targetDir, "src/cache/redis.rs"), redisStub);
    const cargoPath = join(targetDir, "Cargo.toml");
    const cargoText = await Bun.file(cargoPath).text();
    await Bun.write(cargoPath, cargoText + "redis = { version = \"0.25.3\", features = [\"tokio-comp\", \"tokio-rustls-comp\"] }\n");

    const mainPath = join(targetDir, "src/main.rs");
    const mainText = await Bun.file(mainPath).text();
    await Bun.write(mainPath, mainText.replace("mod db;\n", "pub mod cache;\nmod db;\n"));

    const usersPath = join(targetDir, "src/api/handlers/users.rs");
    await Bun.write(usersPath, await readTemplate("rust/users.rs.stub"));
  }

  if (options.dbTarget === "docker" || options.cachingTarget === "docker") {
    const dc = await resolveDockerCompose(options.projectName, dbPassword, options.dbTarget, options.cachingTarget, options.dbPort, options.redisPort);
    await Bun.write(join(targetDir, "docker-compose.yml"), dc);
  }

  await Bun.write(join(targetDir, ".env"), envContent);
}
