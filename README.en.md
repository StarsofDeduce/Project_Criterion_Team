<div align="center">

# Project Criterion Team

**Git-Native Team AI Agent Engineering Standards & Governance Engine**

*Shared Rule Packs · Policy Floor Locking · Self-Protection · Local Fast-Path × Authoritative CI PR Gate · 0-Token Deterministic Checks*

[简体中文](./README.md) | **English**

![Node](https://img.shields.io/badge/Node.js-%3E%3D20-339933?logo=node.js&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6?logo=typescript&logoColor=white)
![License](https://img.shields.io/badge/License-MIT-blue.svg)
![Git-Native](https://img.shields.io/badge/Governance-Git--Native%20Zero--Server-blue)

</div>

---

## Personal vs. Team Edition

| Dimension | [Project_Criterion](https://github.com/StarsofDeduce/Project_Criterion) (Personal) | **Project_Criterion_Team** (This Repo) |
| :--- | :--- | :--- |
| **Config Home** | `~/.criterion/` (zero repo footprint) | Repo `.criterion/` + Org Rule Packs (Git-versioned & PR-reviewed) |
| **Enforcement** | Self-discipline; freely toggleable locally | **Monotonic Policy Floor & Locking**: personal `~/.criterion/config.yaml` can tighten checks, never weaken locked team rules |
| **Waivers** | Local ad-hoc waivers | **Git-tracked time-boxed waivers** (`.criterion/waivers.yaml` with approver, issue ref, reason, auto-expiry) |
| **Execution Plane** | Local Agent Hooks & Git Hooks | **Dual-Plane Parity**: <50ms local hooks + non-bypassable GitHub Action PR Gate (SARIF 2.1.0 + Sticky Comment) |

---

## Key Capabilities

- **Zero-Server Git-Native Governance**: Policies, custom YAML rules, time-boxed waivers, and SHA-256 lockfiles (`.criterion/lock.json`) live right in Git.
- **Policy Floor & Lock Semantics**: Enforces `governance.minTier`, `lockedRules`, and `lockedDomains` while cleanly merging with each teammate's personal `~/.criterion/config.yaml`.
- **Policy Self-Protection**: Detects and blocks attempts (especially by AI Agents) to weaken `.criterion/*`, CI workflows, or `CODEOWNERS` without explicit owner approval (`policy-approved`).
- **19 Built-in Rules Across 10 Domains**:
  - **Team-Native Domains**: `ownership` (`policy-self-protection`, `codeowner-alignment`, `protected-path-approval`), `collaboration` (`pr-contract`, `ai-verification-evidence`, `waiver-governance`, `schema-compat-guard`), `supply-chain` (`dependency-policy`, `rule-pack-integrity`), and `ci-parity` (`policy-schema-valid`, `verify-command-drift`).
  - **Baseline Engineering Domains**: `security/secret-leak` (line-accurate), `security/high-risk-sink`, `git-sync/protected-branch`, `git-sync/remote-behind`, `scope-guard/destructive-command` (blocks `--no-verify`), `scope-guard/large-diff`, `delivery/commit-message-spec`, and `delivery/branch-naming`.
- **Drop-In GitHub Action (`action.yml`)**: Posts an idempotent Sticky PR Comment, emits GitHub Actions annotations & Step Summary, uploads SARIF 2.1.0 findings, and exports structured `CriterionAuditEvent` JSONL records.
- **On-Demand Team Micro-Skills**: Zero dormant token cost; selectively woken only on high-risk findings (`criterion-team-pr-review`, `criterion-team-security-gate`, `criterion-team-migration-audit`, `criterion-team-policy-review`).

---

## Quick Start

```bash
# 1. Build & test
git clone https://github.com/StarsofDeduce/Project_Criterion_Team.git
cd Project_Criterion_Team
npm install && npm run build && npm test

# 2. Tech Lead initializes a team repository once
node packages/cli/dist/bin.js init --preset standard --team my-team --with-github-action

# 3. Each teammate joins with one command (non-destructive hook install + policy floor merge)
node packages/cli/dist/bin.js join

# 4. Run doctor & local checks
node packages/cli/dist/bin.js doctor
node packages/cli/dist/bin.js check
```

### GitHub Actions Integration

```yaml
- uses: actions/checkout@v4
  with:
    fetch-depth: 0
- uses: StarsofDeduce/Project_Criterion_Team@main
  with:
    post-comment: true
    upload-sarif: true
    fail-on-block: true
```

## Documentation

- [Architecture & Policy Floor Merging](./docs/ARCHITECTURE.md)
- [Policy & Waiver Specification](./docs/POLICY_SPEC.md)
- [Team Onboarding Guide](./docs/TEAM_ONBOARDING.md)
- [CI/CD & SARIF Integration](./docs/CI_INTEGRATION.md)

## License

[MIT](./LICENSE)
