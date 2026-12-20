# Contributing Guide

Use Bun to develop and verify `qwykz`.

### Getting Started

1. Fork the repo.
2. Clone it locally.
3. Install dependencies: `bun install --frozen-lockfile`
4. Make your changes!

### Development Workflow (SDD + TDD)

`qwykz` follows the GitHub **Spec-Driven Development (SDD) + Test-Driven Development (TDD)** workflow defined in `AGENTS.md`:

1. **Spec first (SDD)**: For new features or contract changes, add or update a concise specification in `docs/specs/<feature>.md` (goal, CLI/API contract, security invariants, matrix scope, acceptance criteria).
2. **Tests first (TDD)**: Translate acceptance criteria into failing tests in `tests/` (Red), implement the minimal clean change across `src/` and `templates/` (Green), then refactor.
3. **Verify**: Run the full verification triad before committing or opening a PR:

```bash
bunx tsc --noEmit
bun run validate:templates
bun run test
```

The core suite covers planning, CLI behavior, plugins, and generated files. Network-dependent generated builds and database-backed smoke tests are separate; see [Testing](testing.md).

### Adding a New Template Feature

1. Document the contract in `docs/specs/<feature>.md` (or update the relevant doc in `docs/`).
2. Write failing regression tests in `tests/` first.
3. Create or modify files in the relevant `templates/<framework>/` directory.
4. Use `{{VARIABLE_NAME}}` for anything dynamic and pass values through `injectVariables()` in `src/generator/`.
5. Declare npm packages in `src/package-json.ts` or the relevant framework generator, adding exact versions to `src/package-versions.ts` (keep scaffolding independent of registry lookups).
6. Run the verification triad above, rebuild the local binary with `bun run build:bin`, and run any affected generated build checks.
7. Update the knowledge graph with `graphify update .`. Changes to the capability matrix, presets, package metadata, or CLI flags also require `bun run sync:web` and the website checks documented in `AGENTS.md`.

### Submitting a PR

- Work on a focused branch off `origin/main` (`feat/...`, `fix/...`, `docs/...`, `test/...`).
- Fill out `.github/PULL_REQUEST_TEMPLATE.md` with your SDD spec link and TDD/verification evidence.
- Ensure typecheck, template validation, core tests, and all GitHub Actions checks pass.
- If you're adding CLI flags, ensure they work in both interactive (`prompts.ts`) and non-interactive (`--yes`) modes.

For dependency audits and packaging checks, follow [Maintenance](maintenance.md).
