# PeopleHub monorepo: STAR log

Append-only. Work on the repo as a whole; each app keeps its own log in `apps/*/docs/STAR.md`.

## 2026-12-30: Two repos into one monorepo

- **Situation:** the Next.js app and the Expo app lived in two repos in sibling folders, with API types and three rule files copied by hand. Production (Vercel, EAS builds, cron workflows) ran from those repos, and features were still being written in them.
- **Task:** build the monorepo in a new folder without touching the old folders or anything deployed, and keep git history and dependency versions.
- **Action:**
  - Cloned the web repo locally with no remote, imported mobile with `git subtree add`, moved the web app to `apps/web` and extracted `packages/shared`.
  - Merged the two lockfiles with a script instead of resolving again. The first Android bundle failed: `@expo/metro-config` needs `hermes-parser ^0.36` but got the web's 0.25.1 from the root `node_modules`, because npm trusts a seeded lockfile. The script now checks every dependency range and nests the original version where the root one doesn't fit.
  - Ran eas-cli's own ignore code against the new layout. On Windows it skips nested `.gitignore` files, so `android/`, `.next/` and `credentials.json` would have been uploaded; those rules are now in the root file with full paths. The same check showed that ignoring `apps/mobile/.env` would ship an app pointing at `http://10.0.2.2:3000`, so it stays committed.
  - Rehearsed the CI and Vercel installs from clean clones, and merging the old repos' newer work with `git merge -X subtree=…`.
- **Result:** both apps install, build and pass their checks from clean clones (215 web tests; 148 DB tests skipped because no database was configured), and a debug-signed APK builds. The web's 418 production packages and the 91 npm packages in the Android bundle kept their versions. All 764 files of the two repos arrived, except the two lockfiles that were merged into one. A trial merge of the old repos' newer work conflicted only in four docs and workflow files. Not yet deployed.
