# Verification Ledger

This directory is the canonical verification record for AI agents and contributors working on `qwykz`.

## Verification Rules (Evidence Before Claims)

1. **Never claim from memory**: Do not mark a stack, template, or feature as verified unless you ran the check on the current commit (or explicitly recorded the commit SHA it last passed on).
2. **Separate proof levels honestly**: Keep static checks, unit/mock tests, real build tests, local runtime HTTP tests, and live cloud provider tests strictly separated:
   - **L0 — Static & Template Validation**: `bunx tsc --noEmit`, `bun run validate:templates`
   - **L1 — Unit, CLI & Contract Tests**: `bun run test` (fast assertions + mocked subprocess tests)
   - **L2 — Real Generated Builds**: `QWYKZ_RUN_GENERATED_BUILDS=1 bun test tests/generated-build.test.ts` (real `bun install`, `prisma generate`, `tsc`, `vite build` / `bun build`)
   - **L3 — Local Runtime & Docker Smoke**: `QWYKZ_RUN_RUNTIME_SMOKE=1 bun test tests/runtime-smoke.test.ts` (starts PostgreSQL/Redis, boots generated APIs, sends real HTTP requests)
   - **L4 — Live External Provider Smoke**: `bun run test:managed` + live Supabase/Clerk end-to-end tests (`db:push`, `admin:provision`, RBAC checks; clean up temporary records and never log secrets)
3. **Document known gaps**: When a feature or option is generated as a client stub only, gated to specific auth providers, or not yet runtime-tested, state it explicitly under **Known Gaps** in `STATUS.md`.
4. **Update after changes**: After completing feature work, bug fixes, or verification runs:
   - Update `verification/STATUS.md` with the commit SHA, date, and observed outcome.
   - Add a detailed run record under `verification/runs/YYYY-MM-DD-<topic>.md` for non-trivial verification runs (L2–L4).
