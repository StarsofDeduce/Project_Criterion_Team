# Contributing to Project Criterion Team

1. Fork or branch from `main` using Conventional branch naming (`feat/...`, `fix/...`, `docs/...`).
2. Keep runtime dependencies minimal (zero-bloat local fast-path is a core invariant).
3. Run full validation before opening a PR:
   ```bash
   npm run typecheck
   npm test
   ```
4. Follow Conventional Commits and include concrete verification evidence in your PR description.
