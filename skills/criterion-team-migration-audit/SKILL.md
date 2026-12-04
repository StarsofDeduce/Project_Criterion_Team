---
name: criterion-team-migration-audit
description: Team database migration and API contract compatibility micro-skill. Wake ONLY when migration or contract files are modified.
---

# Criterion Team — Migration & API Compatibility Audit

Inspect ONLY the modified migration, schema, OpenAPI, GraphQL, or Protobuf files.

## Checklist
1. **Expand-and-Contract Safety**: Check for destructive operations (`DROP COLUMN`, `ALTER TYPE`, `NOT NULL` without default, removing/renaming response fields) that break running N-1 replicas during rolling deploys.
2. **Locking & Performance**: Flag long table locks on large tables (e.g., missing `CONCURRENTLY` on index creation).
3. **Rollback Plan**: Draft a concrete rollback or forward-fix note ready to paste into the PR description.
4. **Consumer Impact**: Identify downstream services/SDKs impacted by API contract changes.
