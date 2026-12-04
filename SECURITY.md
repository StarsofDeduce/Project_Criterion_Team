# Security Policy

## Reporting a Vulnerability

If you discover a security issue in `Project_Criterion_Team` (for example, a policy lock bypass, lockfile verification bypass, or secret-scanner evasion), please open a private security advisory on GitHub or contact the maintainer directly before public disclosure.

## Security Design Guarantees
- Policy evaluation runs deterministically offline with zero external LLM calls.
- CI mode ignores local personal overlays and `CRITERION_TIER=off` environment variables.
- Policy and workflow modifications trigger `ownership/policy-self-protection`.
