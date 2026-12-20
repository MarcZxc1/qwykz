## Summary

<!-- Briefly describe what changed and why. -->

## SDD Specification

- Spec link: <!-- e.g., `docs/specs/<feature>.md` or N/A for trivial chore/docs -->
- Contract / matrix impact: <!-- CLI flags, API endpoints, capability matrix, or N/A -->

## TDD & Verification Evidence

- [ ] Failing tests written first (Red) and verified passing after implementation (Green)
- [ ] `bunx tsc --noEmit` passed
- [ ] `bun run validate:templates` passed
- [ ] `bun run test` passed
- [ ] `bun run build:bin` refreshed `~/.local/bin/qwykz` (if templates or CLI changed)
- [ ] `bun run sync:web` + `qwykz-web` lint/build passed (if matrix, presets, version, or CLI flags changed)
- [ ] `verification/STATUS.md` (and `verification/runs/` for L2–L4 checks) updated with factual verification evidence
- [ ] `graphify update .` run (if code changed)
