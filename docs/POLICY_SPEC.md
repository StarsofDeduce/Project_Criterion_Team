# Policy & Waiver Specification

## `.criterion/policy.yaml`

Committed to the repository root under `.criterion/policy.yaml`.

### Key Sections

- `version`: Positive integer schema version (`1`).
- `team`: Team or service identifier used in PR comments and audit events.
- `extends`: Ordered list of presets (`preset:team-startup`, `preset:team-standard`, `preset:team-strict`, `preset:team-monorepo`), relative policy YAML files, or cached org rule packs (`github:org/repo/pack@v1`).
- `governance`:
  - `minTier`: Minimum allowed effective tier (`off | chill | standard | strict | paranoid`).
  - `allowLocalEnvBypass`: Whether `CRITERION_TIER=off` may bypass local checks (never applies in CI).
  - `protectPolicyFiles`: When `true`, modifications to `.criterion/**`, CI gate workflows, or `CODEOWNERS` escalate risk to `critical` and require human approval (`policy-approved` label in CI).
  - `policyOwners`: List of GitHub teams/handles authorized to approve policy changes.
  - `requireLockfileIntegrity`: Enforces `.criterion/lock.json` SHA-256 verification.
  - `requiredVerifyCommands`: Commands expected to exist in repository scripts (checked by `ci-parity/verify-command-drift`).
- `lockedRules` & `lockedDomains`: Rules/domains immune to personal config weakening.
- `pathPolicies`: Path-scoped escalations (`match`, `tier`, `requireOwners`, `requireSecurityReview`, `requireMigrationNote`).
- `prPolicy`: Title convention, issue regex, required Markdown sections, soft/hard line limits, `maxCrossOwnerTeams`, and `requireVerificationEvidence`.
- `dependencyPolicy`: `requireLockfileSync`, `blockedPackages`, `warnInstallScripts`.

## `.criterion/waivers.yaml`

All team waivers must be committed and reviewed via PR. Required fields:

```yaml
version: 1
waivers:
  - id: WVR-2026-001
    ruleId: scope-guard/large-diff
    paths: ["src/generated/**"]
    reason: "OpenAPI v3 generated client refresh"
    issue: "#412"
    approvedBy: "@tech-lead"
    expiresAt: "2026-12-31T23:59:59Z"
```

- Missing required fields or expired `expiresAt` immediately fail `collaboration/waiver-governance`.
- Waivers expiring within 7 days emit advisory warnings.
- `ownership/policy-self-protection` and `collaboration/waiver-governance` themselves cannot be waived.
