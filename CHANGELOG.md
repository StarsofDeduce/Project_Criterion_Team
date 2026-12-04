# Changelog

## 0.1.0 (2026-12-04)

- Initial public release of **Project Criterion Team**.
- `@criterion-team/policy`: Monotonic floor/lock policy merger (compatible with personal `~/.criterion/config.yaml`), 4 team presets (`startup`, `standard`, `strict`, `monorepo`), strict schema validator, SHA-256 `.criterion/lock.json`, Git-tracked time-boxed waivers, and `CODEOWNERS` parser.
- `@criterion-team/engine`: Dual-plane (Local Worktree + CI PR `base..head`) 0-token evaluation engine, stack detector, risk/stage calculator, hook reentrancy guard, and `CriterionAuditEvent` telemetry contract.
- `@criterion-team/rules-team`: 19 built-in rules spanning baseline engineering domains plus 4 team-native governance domains (`ownership`, `collaboration`, `supply-chain`, `ci-parity`) and declarative `.criterion/rules/*.yaml` support.
- `@criterion-team/ci-reporter`: SARIF 2.1.0 generator, idempotent Sticky PR Comment renderer & GitHub API upserter, GitHub Actions annotations & Step Summary writer.
- `@criterion-team/adapters`: Idempotent installers for Git Hooks, Antigravity, Claude Code, Cursor, plus governed Team MCP server and 4 on-demand team micro-skills.
- `@criterion-team/cli` & `action.yml`: Complete `criterion-team` CLI and drop-in composite GitHub Action.
