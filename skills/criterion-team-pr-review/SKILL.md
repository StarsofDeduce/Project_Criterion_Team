---
name: criterion-team-pr-review
description: Team Pull Request pre-flight review micro-skill. Wake ONLY when Criterion Team triggers PR contract, CODEOWNERS boundary, diff size, or verification evidence checks.
---

# Criterion Team — PR Pre-Flight Review

You were woken on-demand with a pruned file scope. Keep your review focused strictly on the changed files and team policy findings.

## Checklist
1. **Scope & Ownership**: If changes span multiple `CODEOWNERS` groups or exceed the soft diff line threshold, recommend a concrete split plan or list the exact owner groups that must review.
2. **PR Contract**: Draft/fix the PR title (Conventional format), linked issue reference, and all required body sections from `.criterion/policy.yaml`.
3. **Verification Evidence**: Never claim tests passed without running them. Execute the repository's detected verification commands and paste the exact command + pass count into the `## Verification` section.
4. **Risk Summary**: Summarize blast radius, rollback path, and any active `.criterion/waivers.yaml` entries in 3 concise bullet points.
