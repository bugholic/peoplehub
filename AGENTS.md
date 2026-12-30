npm workspaces monorepo; layout and commands are in `README.md`. Read `apps/web/AGENTS.md` or `apps/mobile/AGENTS.md` before changing that app.

- Install only from the repo root. Code both apps need goes in `packages/shared`: pure TypeScript, no Node, DOM, React or Prisma imports.
- `apps/*/src/lib/{week-off,profile-fields,year-cycle}.ts` only re-export the shared package. Change `packages/shared/src`.
- Anything under `apps/` that must not be uploaded to EAS (secrets, build output) goes in the root `.gitignore` with its full path; eas-cli on Windows skips nested ones.

## Developer log

`docs/DEVLOG.md` is the project's single developer log. After any change, add to today's entry in its "Daily journal" (what changed before → after, decisions, key files, commits, what was verified, follow-ups) and add a `D-NN` row to its "Decision register" for any decision later code depends on. Don't edit the generated "Commit ledger": `.githooks/pre-commit` refreshes it via `scripts/devlog.mjs` (`npm run devlog`).
