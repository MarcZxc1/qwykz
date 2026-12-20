# AGENTS.md

Guidance and ground rules for AI agents and coding tools working on `qwykz`.

---

## 1. Project Overview & Philosophy

`qwykz` is an inspectable multi-stack project scaffolder built with Bun and TypeScript. It generates backends (Express, Hono, Elysia, Laravel, FastAPI, Go Fiber, Rust Axum), frontends (React, Vue), fullstack setups (Next.js, monorepos), database configurations, authentication, and Docker Compose environments.

Core principles:
- **Inspectable Output**: Generators use an isolated staging workspace to build a complete `ScaffoldPlan` before publishing target files. Built-in npm stacks use exact direct dependency versions bundled with the release.
- **Honest Capability Gating**: Combinations are defined in `capability-matrix.json`. If a combination isn't supported, fail fast before touching disk.
- **No AI Slop**: Keep code lean, types precise, and documentation direct and human. Avoid vague marketing buzzwords.

---

## 2. Codebase Map

| Directory / File | Role |
| :--- | :--- |
| `src/cli.ts` | CLI entry point, execution coordinator, command runners |
| `src/prompts.ts` | Interactive prompt flows, non-interactive flag parsing |
| `src/presets.ts` | Curated stack presets (`api-rust`, `api-go`, `web-nextjs`, etc.) |
| `src/generator.ts` | Public generator facade |
| `src/generator/scaffold-plan.ts` | Planning, metadata generation, and atomic publication |
| `src/generator/dispatcher.ts` | Framework dispatch and monorepo composition |
| `src/generator/frameworks/` | Framework-specific generators with explicit output roots |
| `src/package-versions.ts` | Bundled direct npm dependency versions |
| `src/manifest.ts` | `.qwykz-manifest.json` generation and audit serializer |
| `src/capability/` | Capability matrix definitions and validation logic |
| `src/plugins/` | Extensible plugin manifest and lifecycle management |
| `src/context-pack.ts` | Generates `AGENTS.md` for scaffolded projects |
| `templates/` | Embedded templates for every supported stack |
| `scripts/` | Validation scripts (`validate-templates.ts`, `generate-capability-matrix.ts`) |
| `tests/` | Unit, CLI, E2E, matrix, and validation tests |
| `verification/` | Evidence-based verification ledger (`README.md`, `STATUS.md`, `runs/`) |

---

## 3. GitHub Development Framework (SDD + TDD)

All feature work and non-trivial bug fixes on `qwykz` follow **Spec-Driven Development (SDD)** paired with **Test-Driven Development (TDD)** on GitHub feature branches and Pull Requests:

### Step 1: Locate Truth
- Read `src/types.ts` for option and plan shapes.
- Check `capability-matrix.json` before altering framework/database/auth combinations.
- Inspect relevant existing tests in `tests/` and specs in `docs/` to see expected contracts.

### Step 2: Spec-Driven Development (SDD)
Before writing implementation code for any new feature or contract change:
1. Define or update a concise specification in `docs/specs/<feature>.md` (or update the relevant contract doc in `docs/`).
2. State the **Goal**, **User/CLI/API Contract** (inputs, outputs, status codes, error cases), **Security & Invariants**, **Supported Stacks / Matrix Scope**, and **Acceptance Criteria**.
3. Keep the spec factual and synchronized with the code—never ship undocumented behavior or diverge from the spec without updating it first.

### Step 3: Test-Driven Development (TDD — Red → Green → Refactor)
1. **Red**: Translate the spec's acceptance criteria into failing tests in `tests/` (`unit`, `cli`, `admin`/`ci`, `full-matrix`, and `generated-build` where applicable) and verify they fail for the expected reason before implementing.
2. **Green**: Write the minimal, clean implementation across `src/` and `templates/` required to make all tests pass.
3. **Refactor**: Simplify duplication while keeping all tests green.

### Step 4: Fast Feedback & Verification Gates
Always run this triad before declaring a task complete or committing:

```bash
# 1. Type check
bunx tsc --noEmit

# 2. Template syntax & placeholder validation
bun run validate:templates

# 3. Core test suites
bun run test
```

When touching templates or CLI flags, also run `bun run build:bin` to refresh `~/.local/bin/qwykz` and verify generated build/audit checks when applicable.

### Step 4.5: Verification Ledger (`verification/`)
Never claim a framework, stack combination, or feature is working unless verified at the stated level (`L0`–`L4` defined in `verification/README.md`):
1. Update `verification/STATUS.md` when verification status or known gaps change, stating the exact verification level (`L0`–`L4`), commit SHA, and any unverified/partial boundaries honestly.
2. Record L2–L4 verification runs (real builds, local runtime/Docker smoke, live provider tests) in `verification/runs/YYYY-MM-DD-<topic>.md` with exact commands, pass/skip/fail counts, and zero credentials.

### Step 5: GitHub PR Hygiene
- Work on focused branches off `origin/main` (`feat/...`, `fix/...`, `docs/...`, `test/...`).
- Commit with conventional commit messages (`feat:`, `fix:`, `docs:`, `test:`, `chore:`).
- Keep diffs minimal and clean; never commit secret keys, credentials, or untracked cache artifacts.
- Open a PR targeting `main` linking the spec/behavior summary and verification evidence, and confirm all required GitHub Actions checks pass before merging.

---

## 4. graphify

This project has a knowledge graph at `graphify-out/` with god nodes, community structure, and cross-file relationships.

When the user types `/graphify`, use the installed graphify skill or instructions before doing anything else.

Rules:
- For codebase questions, first run `graphify query "<question>"` when `graphify-out/graph.json` exists. Use `graphify path "<A>" "<B>"` for relationships and `graphify explain "<concept>"` for focused concepts. These return a scoped subgraph, usually much smaller than GRAPH_REPORT.md or raw grep output.
- Dirty `graphify-out/` files are expected after hooks or incremental updates; dirty graph files are not a reason to skip graphify. Only skip graphify if the task is about stale or incorrect graph output, or the user explicitly says not to use it.
- If `graphify-out/wiki/index.md` exists, use it for broad navigation instead of raw source browsing.
- Read `graphify-out/GRAPH_REPORT.md` only for broad architecture review or when query/path/explain do not surface enough context.
- After modifying code, run `graphify update .` to keep the graph current (AST-only, no API cost). Note: `graphify-out/` is gitignored to avoid repository bloat.

---

## 5. Web Documentation Sync Protocol (`qwykz-web`)

The official documentation and interactive showcase lives at `/home/marc/projects/qwykz-web`.

Whenever you modify any of the following in `qwykz`:
1. **`capability-matrix.json`**: Adding new frameworks, graduating databases/auth, or altering support tiers.
2. **`src/presets.ts`**: Adding new curated presets, modifying options, or adding ergonomic aliases.
3. **`package.json`**: Bumping version or altering core dependencies.
4. **CLI Flags**: Adding or changing flags (`--version`, `--help`, `--preset`, `--learn`, etc.).

### Automatic Sync Command
Run this command from `qwykz` before concluding your task:

```bash
bun run sync:web
```

This triggers the upstream synchronization pipeline in `../qwykz-web`, updating:
- `qwykz-web/src/data/version.ts` (current version and release metadata)
- `qwykz-web/src/data/matrix.ts` (full capability matrix dataset)
- `qwykz-web/.qwykz-sync-state.json` (recorded sync commit and timestamp)

Always verify that `qwykz-web` passes its build triad (`bun run lint && bun run build`) after syncing.
