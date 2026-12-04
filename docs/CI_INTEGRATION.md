# CI/CD Integration Guide

## GitHub Actions (Recommended)

Add `.github/workflows/criterion-gate.yml` to your repository (see [examples/workflows/criterion-gate.yml](../examples/workflows/criterion-gate.yml)):

```yaml
name: Criterion Team Gate
on:
  pull_request:
    types: [opened, synchronize, reopened, edited, labeled, unlabeled]

permissions:
  contents: read
  pull-requests: write
  security-events: write

jobs:
  criterion-gate:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0
      - uses: StarsofDeduce/Project_Criterion_Team@main
        with:
          post-comment: true
          upload-sarif: true
          fail-on-block: true
```

### What It Produces
1. **Sticky PR Comment**: Upserts a single comment tagged `<!-- criterion-team-gate -->` so repeated pushes update in place without spamming notifications.
2. **SARIF 2.1.0 Code Scanning Annotations**: Maps line-level findings (`security/secret-leak`, `security/high-risk-sink`, `supply-chain/dependency-policy`) directly onto PR diff lines.
3. **GitHub Actions Step Summary & Inline Annotations**: Emits `::error` / `::warning` / `::notice` annotations and writes the full gate table to `GITHUB_STEP_SUMMARY`.
4. **Structured Audit Trail**: Exports `criterion-audit.jsonl` for downstream compliance pipelines.

## GitLab CI / Generic CI

```bash
node packages/cli/dist/bin.js ci \
  --base "origin/${CI_MERGE_REQUEST_TARGET_BRANCH_NAME:-main}" \
  --head HEAD \
  --pr-title "$CI_MERGE_REQUEST_TITLE" \
  --pr-body "$CI_MERGE_REQUEST_DESCRIPTION" \
  --sarif criterion-report.sarif \
  --audit criterion-audit.jsonl
```
