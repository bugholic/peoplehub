# PeopleHub monorepo

| Path | What |
|---|---|
| `apps/web` | Next.js web app and API (npm workspace `web`) |
| `apps/mobile` | Expo app (npm workspace `mobile`) |
| `packages/shared` | `@peoplehub/shared`: pure TypeScript both apps import (`week-off`, `profile-fields`, `year-cycle`) |
| `docs/DEVLOG.md` | Developer log for the whole repo |

## Setup

Run `npm install` here, never inside an app: there is one lockfile. Then create `apps/web/.env` (names in `apps/web/docs/PROJECT.md`). `apps/mobile/.env` is committed; it holds only public `EXPO_PUBLIC_*` values.

| Command (from here) | Does |
|---|---|
| `npm run dev:web` / `npm run dev:mobile` | Next dev server / Expo dev server |
| `npm run build:web` / `npm run build:apk` | Production web build / local Android APK |
| `npm run lint`, `npm run typecheck`, `npm test` | All workspaces. Web DB tests run only when `DATABASE_URL` is set: never point it at production |
| `npm install <pkg> -w web` | Add a web dependency |
| `cd apps/mobile && npx expo install <pkg>` | Add a mobile dependency |

Run the Prisma CLI from `apps/web`. After changing dependencies, `npm ls --all` must exit 0.

**Before running the web app:** the `.env` in use so far points at the production database. Put a local `DATABASE_URL` and `DIRECT_URL` in `apps/web/.env.local`, which overrides it.

## Bringing in work from the old repos

This repo starts from web `146e974` and mobile `4e63792` (both 2026-12-29). Commit newer work in the old folder (no push needed), then run here, with a clean working tree:

    git fetch ../peoplehub main
    git merge -X subtree=apps/web FETCH_HEAD

    git fetch ../mobile <branch>
    git merge -X subtree=apps/mobile FETCH_HEAD

Expected conflicts:

- **"deleted in HEAD"** for files that moved out of the app folders: `docs/DEVLOG.md`, `scripts/devlog.mjs`, `.github/`, `.githooks/`, `.agents/`, `.mcp.json`. Copy the change to the file at the repo root, then `git rm` the one under `apps/`.
- **`package-lock.json`:** `git rm` it and run `npm install` here.
- **`src/lib/{week-off,profile-fields,year-cycle}.ts`:** make the change in `packages/shared/src`.
- **`docs/DEVLOG.md`:** if both sides used the same `D-NN`, renumber this repo's.

## Older history

- **Web:** `git log --follow -- apps/web/src/lib/leave.ts`.
- **Mobile:** commits before the import use the old paths: `git log 4e63792 -- src/lib/api.ts`. `git blame` works on the current path.

## Deployment settings

- **Vercel:** Root Directory `apps/web`, with "Include source files outside of the Root Directory" on.
- **Android:** push a `mobile-vX.Y.Z` tag, or run `eas build` from `apps/mobile`; see `apps/mobile/RELEASING.md`.
- **EAS uploads** follow the root `.gitignore` only (on Windows, eas-cli skips the ones in `apps/*`). List secrets and build output there with their full path.
- **GitHub Actions:** `shift-reminders.yml` and `attendance-auto-logout.yml` need the `APP_URL` and `CRON_SECRET` secrets. Run them from one repository only.
