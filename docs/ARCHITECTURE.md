# Project Criterion Team — Architecture

## 1. Dual-Plane Parity (Local Fast-Path × Authoritative CI Gate)

Project Criterion Team runs the **exact same policy resolver and 0-token rule engine** across two planes:

| Plane | Context Collector | Trigger Points | Purpose |
| :--- | :--- | :--- | :--- |
| **Local Plane (`plane: 'local'`)** | Worktree / staged diff (`git diff`), local hook payloads, personal overlay (`~/.criterion/config.yaml`) constrained by Team Floor | Antigravity / Claude Code / Cursor / Git Hooks (`pre-commit`, `commit-msg`, `pre-push`) | Sub-50ms instant feedback before push; saves CI minutes and LLM tokens |
| **CI Plane (`plane: 'ci'`)** | PR range diff (`baseRef...headRef`), `GITHUB_EVENT_PATH` PR metadata, `CODEOWNERS`, `.criterion/lock.json` | GitHub Action (`action.yml`) / GitLab CI (`criterion-team ci`) | Non-bypassable authoritative merge gate; ignores local env bypasses and personal weakening |

## 2. Monotonic Policy Merging (Floor & Lock Semantics)

Precedence order (lowest to highest):
1. Built-in `DEFAULT_TEAM_POLICY`
2. Resolved `extends` chain (`preset:team-*`, local files, or cached org rule packs verified by `.criterion/lock.json`)
3. Repository `.criterion/policy.yaml`
4. *(Local plane only)* Personal overlay from `~/.criterion/config.yaml` + `.criterion.local.yaml`
5. *(Local plane only)* Environment variables `CRITERION_TIER`, `CRITERION_STAGE`

**Invariants enforced by `@criterion-team/policy`:**
- `effectiveTier` can never be lower than `governance.minTier` (unless `allowLocalEnvBypass: true` in local plane).
- Any rule in `lockedRules`, `rules.<id>.locked: true`, or inside `lockedDomains` cannot be disabled or downgraded in mode (`block > ask > nudge > off`).
- Every attempted weakening from a personal config is recorded in `clampedOverrides` and surfaced transparently in `criterion-team join` and `criterion-team status`.

## 3. Package Topology

```text
@criterion-team/policy       # Types, presets, schema validator, lockfile, waivers, CODEOWNERS, monotonic merger
       ▲
@criterion-team/engine       # Local & PR Git diff collector, stack detector, risk/stage engine, L0-L4 evaluator
       ▲
  ┌────┴──────────────────────┐
@criterion-team/rules-team   @criterion-team/ci-reporter  # SARIF 2.1.0, Sticky PR Comment, GHA Annotations, Audit JSONL
       ▲                            ▲
@criterion-team/adapters            │                     # Git Hooks, Antigravity, Claude Code, Cursor, Team MCP
       └────────────┬───────────────┘
             @criterion-team/cli                          # criterion-team CLI + action.yml entrypoint
```

## 4. V2 Control-Plane Readiness

Every evaluation emits a versioned `CriterionAuditEvent` (JSONL via `--audit <path>`), enabling future team dashboards or webhook sinks without breaking V1 Git-native configurations.
