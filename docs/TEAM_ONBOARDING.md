# Team Onboarding Guide

## Step 1: Tech Lead Initializes the Repository (Once)

```bash
node "<path-to-Project_Criterion_Team>/packages/cli/dist/bin.js" init \
  --preset standard \
  --team payments-platform \
  --with-github-action
```

Review the generated `.criterion/policy.yaml`, adjust `governance.policyOwners` and `pathPolicies`, then run:

```bash
node "<path-to-Project_Criterion_Team>/packages/cli/dist/bin.js" doctor
```

Commit `.criterion/` and `.github/workflows/criterion-gate.yml` to `main`.

## Step 2: Teammates Join (One Command Each)

```bash
node "<path-to-Project_Criterion_Team>/packages/cli/dist/bin.js" join
```

What `join` does safely:
1. Verifies `.criterion/lock.json` against extended presets and `.criterion/rules/*`.
2. Installs idempotent repository Git hooks (`pre-commit`, `commit-msg`, `pre-push`) while preserving any existing hooks.
3. Registers Antigravity / Claude Code hooks and copies team micro-skills without clobbering existing user settings.
4. Reads personal `~/.criterion/config.yaml` (if present from personal `Project_Criterion`) and prints any overrides clamped by the team's `governance.minTier` or `lockedRules`.

## Step 3: Updating Team Rules Safely

Whenever you edit `.criterion/policy.yaml` `extends` or add declarative YAML rules under `.criterion/rules/`:

```bash
node "<path-to-Project_Criterion_Team>/packages/cli/dist/bin.js" sync
node "<path-to-Project_Criterion_Team>/packages/cli/dist/bin.js" doctor
```

Commit the updated `.criterion/lock.json` alongside your rule change. In CI, `ownership/policy-self-protection` will request review from `governance.policyOwners` and the `policy-approved` label before merge.
