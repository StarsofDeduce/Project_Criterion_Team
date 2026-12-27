<div align="center">

# Project Criterion Team

**Git-Native Team AI Agent Engineering Standards & Governance Engine**

<sub>Shared Rule Packs · Policy Floor Locking · Self-Protection · Local Fast-Path × Authoritative CI PR Gate · 0-Token Deterministic Checks</sub>

<p>
  <a href="./README.md">简体中文</a>
  &nbsp;·&nbsp;
  <strong>English</strong>
  &nbsp;·&nbsp;
  <a href="./README.ja.md">日本語</a>
  &nbsp;·&nbsp;
  <a href="./README.fr.md">Français</a>
</p>

<p>
  <a href="#personal-vs-team-edition">Comparison</a>
  &nbsp;·&nbsp;
  <a href="#dual-plane-architecture">Architecture</a>
  &nbsp;·&nbsp;
  <a href="#key-capabilities">Capabilities</a>
  &nbsp;·&nbsp;
  <a href="#quick-start">Quick Start</a>
  &nbsp;·&nbsp;
  <a href="#cli-quick-reference">CLI</a>
</p>

<p>
  <img src="https://img.shields.io/badge/Node.js-%3E%3D20-339933?style=flat-square&logo=node.js&logoColor=white" alt="Node.js >= 20">
  <img src="https://img.shields.io/badge/TypeScript-5.x-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript 5.x">
  <img src="https://img.shields.io/badge/Governance-Git--Native%20Zero--Server-1267b5?style=flat-square" alt="Git-Native Zero-Server">
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-2EA44F?style=flat-square" alt="MIT License"></a>
</p>

</div>

---

## Personal vs. Team Edition

| Dimension | [Project_Criterion](https://github.com/StarsofDeduce/Project_Criterion) (Personal) | **Project_Criterion_Team** (This Repo) |
| :--- | :--- | :--- |
| **Positioning** | Personal discipline, zero repo footprint (`~/.criterion/`) | **Team governance, Git-versioned shared standards** (`.criterion/` + rule packs) |
| **Override Model** | Locally toggleable or bypassed via `CRITERION_TIER=off` | **Monotonic Policy Floor & Lock**: merges personal `~/.criterion/config.yaml` strictly upward—individuals can tighten checks, never weaken locked team baselines |
| **Waivers** | Local ad-hoc waivers | **PR-audited time-boxed waivers** (`.criterion/waivers.yaml` enforcing reason, issue ref, approver, and auto-expiry) |
| **Defense Plane** | Local Agent Hooks & Git Hooks | **Dual-Plane Parity**: `<50ms` local hooks + non-bypassable GitHub Action PR Gate (SARIF 2.1.0 + Sticky Comment) |

---

## Dual-Plane Architecture

```mermaid
flowchart LR
    A["Git Policy Assets<br/>.criterion + lock.json"] --> B["Monotonic Floor Merge<br/>Tighten Only · Locked"]
    B --> C["Local Fast-Path<br/>Hooks &lt;50ms · 0-Token"]
    B --> D["Authoritative CI Gate<br/>SARIF · Sticky Comment"]
```

---

## Key Capabilities

- **Zero-Server Git-Native Governance**: Policies, custom YAML rules, time-boxed waivers, and SHA-256 integrity locks (`.criterion/lock.json`) live right inside Git and flow through PR reviews—zero central server to host.
- **Monotonic Policy Floor & Lock**:
  - `governance.minTier` sets the team's non-negotiable minimum tier;
  - `lockedRules` / `lockedDomains` prevent personal configs or `CRITERION_TIER=off` from silently weakening security or governance guardrails;
  - `criterion-team join` automatically reads personal `~/.criterion/config.yaml` and transparently reports any overrides clamped by the team floor.
- **Rule-Pack Inheritance & Integrity Locking**: Supports `extends` from built-in presets (`startup` / `standard` / `strict` / `monorepo`), in-repo rules, and organization packs pinned by SHA-256 in `.criterion/lock.json`.
- **19 Built-In Rules Across Baseline + 4 Team Governance Domains**:
  - **`ownership`**: `policy-self-protection` (blocks AI agents from weakening `.criterion/*` or CI gates), `codeowner-alignment` (`CODEOWNERS` cross-team boundary detection), `protected-path-approval`.
  - **`collaboration`**: `pr-contract` (PR title/Issue/template/breaking-change checks), `ai-verification-evidence` (requires reproducible verification commands & results, preventing hallucinated passes), `waiver-governance` (compliance & expiry enforcement), `schema-compat-guard` (DB migration & API contract rollback checks).
  - **`supply-chain`**: `dependency-policy` (denylist, lockfile sync, `postinstall` script alerts), `rule-pack-integrity` (`.criterion/lock.json` verification).
  - **`ci-parity`**: `policy-schema-valid`, `verify-command-drift`.
  - **Baseline Engineering**: `security/secret-leak` (line-accurate), `security/high-risk-sink`, `git-sync/protected-branch`, `git-sync/remote-behind`, `scope-guard/destructive-command` (blocks `--no-verify`), `scope-guard/large-diff`, `delivery/commit-message-spec`, `delivery/branch-naming`.
- **Drop-In GitHub Action (`action.yml`)**: Single-step integration emitting an idempotent **PR Sticky Comment**, **SARIF 2.1.0** code-scanning annotations, Step Summary, and structured `CriterionAuditEvent` JSONL artifacts.
- **On-Demand Team Micro-Skills**: Zero dormant token footprint; wakes only targeted skills (`criterion-team-pr-review`, `criterion-team-security-gate`, `criterion-team-migration-audit`, `criterion-team-policy-review`) with pruned file scopes.

---

## Quick Start

### 1. Build & Test

```bash
git clone https://github.com/StarsofDeduce/Project_Criterion_Team.git
cd Project_Criterion_Team
npm install
npm run build
npm test
```

### 2. Tech Lead Initializes Team Repository (One-Time)

```bash
node "<Project_Criterion_Team>/packages/cli/dist/bin.js" init \
  --preset standard \
  --team my-platform \
  --with-github-action
```

Generates `.criterion/policy.yaml`, `.criterion/waivers.yaml`, `.criterion/lock.json`, and `.github/workflows/criterion-gate.yml`. Commit and merge to `main`.

### 3. Teammates Join with One Command (Conflict-Free)

```bash
node "<Project_Criterion_Team>/packages/cli/dist/bin.js" join
# Or target specific hosts: --host git-hooks | antigravity | claude-code | cursor
```

### 4. GitHub Actions Authoritative PR Gate

Add to `.github/workflows/criterion-gate.yml` (full template: [examples/workflows/criterion-gate.yml](./examples/workflows/criterion-gate.yml)):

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

---

## CLI Quick Reference

```bash
criterion-team status                  # Inspect effective policy, locked rules & clamped personal overrides
criterion-team rules                   # List all built-in + custom rules & lock status
criterion-team check [--staged]        # Local 0-token check (--sarif / --audit / --json)
criterion-team ci --base origin/main   # Authoritative CI PR Gate mode
criterion-team doctor                  # Health check (Schema / Lockfile / Waivers / CODEOWNERS / Verify scripts)
criterion-team sync                    # Recompute lock.json after modifying extends or .criterion/rules/*
criterion-team waive list              # Inspect active waivers & expiry warnings
criterion-team waive add \
  --rule scope-guard/large-diff \
  --reason "Generated OpenAPI SDK" \
  --issue "#412" \
  --approved-by "@tech-lead" \
  --days 14                            # Create PR-reviewable time-boxed waiver
criterion-team mcp                     # Controlled/read-only Team MCP server (cannot bypass locked rules)
```

---

## Documentation

- Architecture & Policy Floor Merging: [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md)
- Policy & Waiver Specification: [docs/POLICY_SPEC.md](./docs/POLICY_SPEC.md)
- Team Onboarding Guide: [docs/TEAM_ONBOARDING.md](./docs/TEAM_ONBOARDING.md)
- CI/CD & SARIF Integration: [docs/CI_INTEGRATION.md](./docs/CI_INTEGRATION.md)
- Contributing: [CONTRIBUTING.md](./CONTRIBUTING.md) · Security: [SECURITY.md](./SECURITY.md) · License: [MIT License](./LICENSE)
