import type { ProjectOptions } from "../types";

export const GITHUB_CI_WORKFLOW_PATH = ".github/workflows/ci.yml";

const WORKFLOW_HEADER = `name: CI

on:
  push:
    branches: [main]
  pull_request:
    branches: [main]

concurrency:
  group: \${{ github.workflow }}-\${{ github.ref }}
  cancel-in-progress: true
`;

function indent(block: string, spaces: number): string {
  const pad = " ".repeat(spaces);
  return block
    .split("\n")
    .map((line) => (line.length > 0 ? `${pad}${line}` : line))
    .join("\n");
}

function renderNodeApiJob(
  jobName: string,
  displayName: string,
  options: ProjectOptions,
  workingDir?: string,
): string {
  const wdLine = workingDir ? `\n      working-directory: ${workingDir}` : "";
  const testCmd = options.learn ? "bun test --pass-with-no-tests" : "bun test";

  return `${jobName}:
  name: ${displayName}
  runs-on: ubuntu-latest
  steps:
    - name: Checkout repository
      uses: actions/checkout@v4

    - name: Setup Bun
      uses: oven-sh/setup-bun@v2

    - name: Install dependencies
      run: bun install

    - name: Generate Prisma client${wdLine}
      run: bun run db:generate

    - name: Type check${wdLine}
      run: bun run typecheck

    - name: Run tests${wdLine}
      run: ${testCmd}

    - name: Build${wdLine}
      run: bun run build`;
}

function renderViteSpaJob(
  jobName: string,
  displayName: string,
  workingDir?: string,
): string {
  const wdLine = workingDir ? `\n      working-directory: ${workingDir}` : "";

  return `${jobName}:
  name: ${displayName}
  runs-on: ubuntu-latest
  steps:
    - name: Checkout repository
      uses: actions/checkout@v4

    - name: Setup Bun
      uses: oven-sh/setup-bun@v2

    - name: Install dependencies
      run: bun install

    - name: Type check${wdLine}
      run: bun run typecheck

    - name: Production build${wdLine}
      run: bun run build`;
}

function renderNextJsJob(options: ProjectOptions): string {
  const testCmd = options.learn ? "bun test --pass-with-no-tests" : "bun test";
  const buildEnvLines = [
    'DATABASE_URL: "postgresql://postgres:postgres@localhost:5432/ci_build"',
    'JWT_SECRET: "ci-build-placeholder-secret"',
  ];

  if (options.authTarget === "supabase") {
    buildEnvLines.push(
      'NEXT_PUBLIC_SUPABASE_URL: "https://placeholder.supabase.co"',
      'NEXT_PUBLIC_SUPABASE_ANON_KEY: "ci-placeholder-anon-key"',
    );
  } else if (options.authTarget === "clerk") {
    buildEnvLines.push(
      'NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: "pk_test_placeholder"',
      'CLERK_SECRET_KEY: "sk_test_placeholder"',
    );
  }

  return `ci:
  name: Next.js CI
  runs-on: ubuntu-latest
  steps:
    - name: Checkout repository
      uses: actions/checkout@v4

    - name: Setup Bun
      uses: oven-sh/setup-bun@v2

    - name: Install dependencies
      run: bun install

    - name: Generate Prisma client
      run: bun run db:generate

    - name: Type check
      run: bunx tsc --noEmit

    - name: Run tests
      run: ${testCmd}

    - name: Production build
      env:
${indent(buildEnvLines.join("\n"), 8)}
      run: bun run build`;
}

function renderRustJob(
  jobName: string,
  displayName: string,
  workingDir?: string,
): string {
  const defaultsBlock = workingDir
    ? `\n  defaults:\n    run:\n      working-directory: ${workingDir}`
    : "";
  const cacheWithBlock = workingDir
    ? `\n      with:\n        workspaces: |\n          ${workingDir} -> target`
    : "";

  return `${jobName}:
  name: ${displayName}
  runs-on: ubuntu-latest${defaultsBlock}
  steps:
    - name: Checkout repository
      uses: actions/checkout@v4

    - name: Setup Rust toolchain
      uses: dtolnay/rust-toolchain@stable
      with:
        components: clippy, rustfmt

    - name: Cache Cargo artifacts
      uses: Swatinem/rust-cache@v2${cacheWithBlock}

    - name: Check formatting
      run: cargo fmt --check

    - name: Run Clippy
      run: cargo clippy --all-targets -- -D warnings

    - name: Run tests
      run: cargo test`;
}

function renderGoJob(
  jobName: string,
  displayName: string,
  workingDir?: string,
): string {
  const defaultsBlock = workingDir
    ? `\n  defaults:\n    run:\n      working-directory: ${workingDir}`
    : "";
  const goModPath = workingDir ? `${workingDir}/go.mod` : "go.mod";
  const goSumPath = workingDir ? `${workingDir}/go.sum` : "go.sum";

  return `${jobName}:
  name: ${displayName}
  runs-on: ubuntu-latest${defaultsBlock}
  steps:
    - name: Checkout repository
      uses: actions/checkout@v4

    - name: Setup Go
      uses: actions/setup-go@v5
      with:
        go-version-file: ${goModPath}
        cache: \${{ hashFiles('${goSumPath}') != '' }}
        cache-dependency-path: ${goSumPath}

    - name: Initialize Go module checksums
      run: |
        if [ ! -f go.sum ]; then
          go mod tidy
        fi

    - name: Run go vet
      run: go vet ./...

    - name: Run tests
      run: go test -v ./...

    - name: Build
      run: go build ./...`;
}

function renderPythonJob(
  jobName: string,
  displayName: string,
  workingDir?: string,
): string {
  const defaultsBlock = workingDir
    ? `\n  defaults:\n    run:\n      working-directory: ${workingDir}`
    : "";
  const requirementsPath = workingDir
    ? `${workingDir}/requirements.txt`
    : "requirements.txt";

  return `${jobName}:
  name: ${displayName}
  runs-on: ubuntu-latest${defaultsBlock}
  steps:
    - name: Checkout repository
      uses: actions/checkout@v4

    - name: Setup Python
      uses: actions/setup-python@v5
      with:
        python-version: "3.12"
        cache: "pip"
        cache-dependency-path: ${requirementsPath}

    - name: Install dependencies
      run: |
        python -m pip install --upgrade pip
        pip install -r requirements.txt pytest ruff

    - name: Lint with Ruff
      run: ruff check .

    - name: Run tests
      env:
        DATABASE_URL: "postgresql://postgres:postgres@localhost:5432/ci_test"
        JWT_SECRET: "qwykz-ci-placeholder-for-import-checks"
      run: |
        if [ -d tests ]; then
          pytest
        else
          python -c "import app.main"
        fi`;
}

function renderLaravelJob(
  jobName: string,
  displayName: string,
  workingDir?: string,
): string {
  const defaultsBlock = workingDir
    ? `\n  defaults:\n    run:\n      working-directory: ${workingDir}`
    : "";
  const phpVersionPath = workingDir ? `${workingDir}/.php-version` : ".php-version";

  return `${jobName}:
  name: ${displayName}
  runs-on: ubuntu-latest${defaultsBlock}
  steps:
    - name: Checkout repository
      uses: actions/checkout@v4

    - name: Setup PHP
      uses: shivammathur/setup-php@v2
      with:
        php-version-file: ${phpVersionPath}
        extensions: pdo_pgsql, pgsql, pdo_sqlite, mbstring, xml
        tools: composer:v2

    - name: Install Composer dependencies
      run: composer install --no-interaction --prefer-dist

    - name: Prepare environment
      run: |
        cp .env.example .env
        php artisan key:generate

    - name: Run tests
      run: php artisan test`;
}

function renderGenericBunJob(
  jobName: string,
  displayName: string,
  workingDir?: string,
): string {
  const wdLine = workingDir ? `\n      working-directory: ${workingDir}` : "";

  return `${jobName}:
  name: ${displayName}
  runs-on: ubuntu-latest
  steps:
    - name: Checkout repository
      uses: actions/checkout@v4

    - name: Setup Bun
      uses: oven-sh/setup-bun@v2

    - name: Install dependencies
      run: bun install

    - name: Run tests${wdLine}
      run: bun test --pass-with-no-tests`;
}

function renderStackJob(
  framework: string,
  jobName: string,
  options: ProjectOptions,
  workingDir?: string,
): string {
  switch (framework) {
    case "express":
      return renderNodeApiJob(jobName, "Express API CI", options, workingDir);
    case "hono":
      return renderNodeApiJob(jobName, "Hono API CI", options, workingDir);
    case "elysia":
      return renderNodeApiJob(jobName, "Elysia API CI", options, workingDir);
    case "nextjs":
      return renderNextJsJob(options);
    case "react":
      return renderViteSpaJob(jobName, "React Frontend CI", workingDir);
    case "vue":
      return renderViteSpaJob(jobName, "Vue Frontend CI", workingDir);
    case "rust":
      return renderRustJob(jobName, "Rust (Axum) CI", workingDir);
    case "go":
      return renderGoJob(jobName, "Go (Fiber) CI", workingDir);
    case "python":
      return renderPythonJob(jobName, "Python (FastAPI) CI", workingDir);
    case "laravel":
      return renderLaravelJob(jobName, "Laravel CI", workingDir);
    default:
      return renderGenericBunJob(jobName, `${framework} CI`, workingDir);
  }
}

/**
 * Generate a ready-to-run GitHub Actions workflow (.github/workflows/ci.yml)
 * tailored to the selected stack or fullstack monorepo.
 */
export function generateGitHubCiWorkflow(options: ProjectOptions): string {
  if (options.framework === "monorepo") {
    const frontendFw = options.frontendFramework ?? "react";
    const backendFw = options.backendFramework ?? "express";
    const frontendJob = renderStackJob(frontendFw, "frontend", options, "frontend");
    const backendJob = renderStackJob(backendFw, "backend", options, "backend");

    return `${WORKFLOW_HEADER}
jobs:
${indent(frontendJob, 2)}

${indent(backendJob, 2)}
`;
  }

  const singleJob = renderStackJob(options.framework, "ci", options);
  return `${WORKFLOW_HEADER}
jobs:
${indent(singleJob, 2)}
`;
}
