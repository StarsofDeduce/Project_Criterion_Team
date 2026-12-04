---
name: criterion-team-policy-review
description: Team governance & policy self-protection review micro-skill. Wake ONLY when .criterion/*, CI gate workflows, or CODEOWNERS are modified.
---

# Criterion Team — Policy Change Governance Review

Policy and CI gate files are high-trust assets. Never weaken rules merely to make a failing check pass.

## Checklist
1. **Intent Check**: Explain why `.criterion/policy.yaml`, `.criterion/waivers.yaml`, `CODEOWNERS`, or CI gate workflows are being modified.
2. **Floor & Lock Diff**: Explicitly list any rule removed from `lockedRules` / `lockedDomains` or any reduction in `governance.minTier`.
3. **Lockfile Sync**: Confirm `.criterion/lock.json` was regenerated via `criterion-team sync`.
4. **Approval Routing**: Tag `governance.policyOwners` and remind the author that the `policy-approved` label is required before merge.
