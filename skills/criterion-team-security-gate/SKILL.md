---
name: criterion-team-security-gate
description: Team security audit micro-skill. Wake ONLY when Criterion Team detects hardcoded secrets, high-risk sinks, or protected security path edits.
---

# Criterion Team — Security Gate Audit

Inspect ONLY the flagged files and line ranges reported by Criterion Team.

## Checklist
1. **Secret & Credential Hygiene**: Verify no live tokens, private keys, or credentials exist in staged/committed diffs; if exposed, instruct immediate rotation and secret-manager injection.
2. **Sink & Injection Review**: Audit every flagged `eval`, dynamic `exec`, raw SQL interpolation, or `innerHTML` sink for untrusted input flow, and replace with parameterized/safe APIs.
3. **AuthZ & Boundary Check**: For changes in `auth/`, `payments/`, or `security/`, verify authentication, authorization, and input validation cannot be bypassed.
4. **Output**: Return a concise severity-ranked list (`file:line`, root cause, minimal safe fix).
