<div align="center">

<img src="assets/logo-badge.svg" alt="qwykz logo" width="96" height="96" />

# qwykz

**Quick & Ready Boilerplate Builder**

[![Bun](https://img.shields.io/badge/Bun-%23000000.svg?style=for-the-badge&logo=bun&logoColor=white)](https://bun.sh)
[![TypeScript](https://img.shields.io/badge/typescript-%23007ACC.svg?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Laravel](https://img.shields.io/badge/laravel-%23FF2D20.svg?style=for-the-badge&logo=laravel&logoColor=white)](https://laravel.com/)
[![Express](https://img.shields.io/badge/Express.js-000000?style=for-the-badge&logo=express&logoColor=white)](https://expressjs.com/)
[![Next.js](https://img.shields.io/badge/Next.js-000000?style=for-the-badge&logo=next.js&logoColor=white)](https://nextjs.org/)
[![React](https://img.shields.io/badge/React-%2320232a.svg?style=for-the-badge&logo=react&logoColor=%2361DAFB)](https://react.dev/)
[![Vue](https://img.shields.io/badge/Vue.js-%2335495e.svg?style=for-the-badge&logo=vue.js&logoColor=%234FC08D)](https://vuejs.org/)
[![Python](https://img.shields.io/badge/Python-3776AB?style=for-the-badge&logo=python&logoColor=white)](https://www.python.org/)
[![Go](https://img.shields.io/badge/Go-00ADD8?style=for-the-badge&logo=go&logoColor=white)](https://go.dev/)
[![Rust](https://img.shields.io/badge/Rust-000000?style=for-the-badge&logo=rust&logoColor=white)](https://www.rust-lang.org/)
[![Supabase](https://img.shields.io/badge/Supabase-%233ECF8E.svg?style=for-the-badge&logo=supabase&logoColor=white)](https://supabase.com/)
[![TailwindCSS](https://img.shields.io/badge/Tailwind_CSS-%2338B2AC.svg?style=for-the-badge&logo=tailwind-css&logoColor=white)](https://tailwindcss.com/)

A fast, inspectable multi-stack project scaffolder built with [Bun](https://bun.sh). Stop spending AI tokens regenerating repetitive boilerplate so your workflow can focus on system design, payment gateways, architectural tradeoffs, and production reliability.

[Installation](#installation) • [Usage](#usage) • [Features](#features) • [Docs Hub](#documentation) • [Contributing](#contributing)

</div>

---

## Why qwykz?

Every new backend, frontend, or fullstack app repeats the same undifferentiated setup: database clients, auth middleware, CORS and security headers, Docker Compose configs, CI workflows, environment templates, and role-protected admin endpoints.

Having an AI assistant regenerate that boilerplate from scratch burns tokens, introduces drift between projects, and crowds out the work that actually makes software reliable.

**qwykz** eliminates repetitive setup so AI-assisted development can spend its token and engineering budget where it matters:
- **Less Boilerplate, Lower Token Spend**: Generate tested auth, database, caching, and API plumbing in one command instead of burning LLM context windows rewriting starter files.
- **Focus on Harder Engineering**: Start directly at domain logic, system design, payment gateway integration, data-consistency tradeoffs, failure recovery, and runtime stability.
- **Inspectable & Repeatable Baseline**: Builds files in an isolated staging workspace, pins direct npm dependency versions per release, records choices in `.qwykz-manifest.json`, and checks combinations against `capability-matrix.json` before touching disk.
- **Immediate Agent Orientation (`AGENTS.md`)**: Generates a concise project guide with exact routes, commands, and constraints so coding agents start productive work without scanning or guessing repo conventions.

---

## Quickstart

Run directly without installing:

```bash
bunx qwykz@latest
# or
npx qwykz@latest
```

Or install globally:

```bash
bun install -g qwykz
```

---

## Features

- **Multi-Stack Scaffolding**: 
  - **Backend APIs**: Express, Hono, Elysia, Python (FastAPI), Go (Fiber), Rust (Axum), Laravel.
  - **Frontends**: React & Vue powered by high-speed Vite + Tailwind CSS v4.
  - **Fullstack**: Next.js App Router.
- **Educational Scaffolding & Hands-On Learning (`--learn`)**:
  - **Standard Mode**: Generates a tailored `LEARN.md` companion guide explaining the entry point, setup steps, request lifecycle flow, framework syntax & methods, and extension guidelines.
  - **Hands-On Mode (`--learn`)**: For developers mastering a new stack. Generates directory structures and configs with zero business boilerplate, providing a feature-based `GUIDE.md` milestone curriculum (pure English concepts, architectural best practices, exact methods to use, and verification commands without spoon-feeding).
- **AI-Native Context (`AGENTS.md`)**: Generates a factual project guide out of the box so LLM assistants (Claude Code, Codex, Antigravity, Cursor, Copilot) understand project layout, commands, and routes immediately without wasting tokens.
- **Opt-In Admin Module (`--admin`)**: Scaffolds role-protected admin endpoints, user provisioning scripts (`admin:provision`), and management UIs across supported stacks instead of rewriting RBAC boilerplate per project.
- **Inspectable Output**: Plans files in an isolated temporary workspace and publishes the completed directory atomically. Built-in npm stacks use exact direct dependency versions bundled with each release. Use `--dry-run` to preview files and diffs, and `--strict` to audit dependency justifications. See [reproducibility boundaries](docs/dependency-resolution.md).
- **Universal API Alignment**: Frontends automatically configure `VITE_API_URL` to match backend ports (3000 for Go/Node, 8000 for Python/Laravel, 8080 for Rust) with matching API routes (`/api/auth/*`, `/api/health`).
- **Database & Cache Orchestration**: Automated configuration for Local PostgreSQL, Docker Compose (with health checks and resource limits), Supabase Cloud, Neon Postgres, and Redis caching.
- **Honest Capability Gating**: Supported combinations are guaranteed; experimental combinations require `--experimental` and cannot fail silently.

---

## Usage

### Curated Presets (Fastest)

Scaffold tested setups in one command:

```bash
# Standalone APIs (Axum, Fiber, FastAPI, Elysia, Hono, Express, Laravel)
bunx qwykz@latest --preset rust --name my-service
bunx qwykz@latest --preset go --name my-service
bunx qwykz@latest --preset python --name my-service

# Fullstack Monorepos (React/Vue frontends + performant backends)
bunx qwykz@latest --preset react-rust --name my-app
bunx qwykz@latest --preset react-elysia --name my-app

# List all available presets
qwykz --list-presets
```

### Interactive Mode

Run `qwykz` and follow the interactive terminal prompts:

```bash
qwykz
```

### Guided Hands-On Mode (`--learn`)

Ideal for learners, students, or developers picking up a new language or framework:

```bash
# Scaffold a hands-on learning skeleton with a feature-based milestone guide (GUIDE.md)
bunx qwykz@latest --preset rust --learn
# or with any custom framework
bunx qwykz@latest --framework hono --learn
```

### Non-Interactive (Custom Flags)

Ideal for CI/CD pipelines, custom configurations, or scripts:

```bash
qwykz --yes \
  --name my-api \
  --framework express \
  --db docker \
  --zod --helmet --cors
```

### Key CLI Flags

| Flag | Description |
| :--- | :--- |
| `--preset <name>` | Scaffold from a curated preset (`rust`, `go`, `python`, `elysia`, `react-rust`, `nextjs`, etc.) |
| `--list-presets` | List all curated stack presets and exit |
| `--ci <target>` | Generate a stack-tailored CI workflow (`github` writes `.github/workflows/ci.yml`, `none` skips) |
| `--admin` | Add opt-in Admin module with role-protected endpoints, UI, and initial admin provisioning |
| `--admin-email`, `--admin-password` | Initial admin credentials for local, Supabase & Clerk Auth provisioning (`QWYKZ_ADMIN_*` env fallbacks) |
| `--supabase-db-url`, `--supabase-direct-url` | Populate Supabase PostgreSQL `DATABASE_URL` / `DIRECT_URL` in `.env` (`QWYKZ_SUPABASE_*` env fallbacks) |
| `--neon-db-url`, `--neon-direct-url` | Populate Neon pooled/direct PostgreSQL URLs (`QWYKZ_NEON_DB_URL`, `QWYKZ_NEON_DIRECT_URL`) |
| `--upstash-url`, `--upstash-token` | Populate Upstash REST credentials for Node APIs and Next.js (`QWYKZ_UPSTASH_URL`, `QWYKZ_UPSTASH_TOKEN`) |
| `--upstash-redis-url` | Populate Laravel's Upstash TLS Redis URL (`QWYKZ_UPSTASH_REDIS_URL`) |
| `--supabase-url`, `--supabase-anon-key` | Populate Supabase Auth URL & anon key in backend/frontend `.env` |
| `--clerk-publishable-key`, `--clerk-secret-key` | Populate Clerk Auth keys in backend/frontend `.env` |
| `--learn` | Generate clean project skeleton with zero finished boilerplate + feature milestone guide (`GUIDE.md`) |
| `--yes`, `-y` | Skip prompts and accept defaults/flags |
| `--name <string>` | Project directory name |
| `--framework <name>` | `express`, `hono`, `elysia`, `laravel`, `python`, `go`, `rust`, `nextjs`, `react`, `vue` |
| `--db <target>` | `local`, `docker`, `supabase`, `neon` |
| `--auth <provider>` | `local`, `supabase`, `clerk` |
| `--caching <target>` | `none`, `docker`, `upstash` |
| `--dry-run` | Preview the file tree, packages, and manifest without writing to disk |
| `--show-diff` | Display full unified file diffs during dry run |
| `--strict` | Print package justifications and categories during generation |
| `--experimental` | Explicitly permit combinations marked experimental in the capability matrix |
| `--no-ai-context` | Skip generating `AGENTS.md` |
| `--plugins-dir <path>`| Load custom framework/auth plugins from a directory |

---

## Documentation

For detailed architectural deep dives, guides, and testing references, visit the [Documentation Wiki](docs/home.md):

* ⚡ **[Curated Stack Presets](docs/presets.md)** — Pre-configured stack setups for APIs, fullstack monorepos, and SPAs.
* 🗺️ **[Capability Matrix](docs/capability-matrix.md)** — Verified matrix of framework, database, auth, and cache combinations.
* 🏗️ **[Architecture Overview](docs/architecture.md)** — Staging pipeline, dispatcher, and package policy internals.
* 🐳 **[Docker & Storage Lifecycle](docs/docker.md)** — Container resource limits, volume persistence, and cleanup workflows.
* 🧪 **[Testing & Verification Guide](docs/testing.md)** — Unit suites, template validation CI, and runtime smoke testing.
* 🔌 **[Plugin Authoring](docs/plugins.md)** — How to write custom framework, auth, and deployment plugins.
* 🧭 **[Roadmap](docs/roadmap.md)** — Current status, foundation milestones, and upcoming features.
* 🤝 **[Contributing Guide](docs/contributing.md)** — Setting up local development and submitting pull requests.

---

## Contributing

Contributions are welcome! Please see the [Contributing Guide](docs/contributing.md) for details on setting up the local test environment and submitting pull requests.

---

## License

[MIT](LICENSE)
