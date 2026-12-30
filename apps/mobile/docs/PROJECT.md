# PeoplesHub mobile: project

Expo (SDK 58, React Native 0.88) client for the PeopleHub HRMS in `apps/web`. Same `/api/*` routes, no separate backend. Setup, run and APK build commands: [`../README.md`](../README.md); releases: [`../RELEASING.md`](../RELEASING.md).

## Environment variables

| Name | Purpose |
|---|---|
| `EXPO_PUBLIC_API_URL` | Web/API origin. Must equal the server's `BETTER_AUTH_URL` origin. Baked in at build time |
| `EXPO_PUBLIC_APP_TZ` | Zone used until `/api/me` returns the person's own |
| `GOOGLE_SERVICES_JSON` | Build time, optional: path of the Firebase config. Default `./google-services.json`. Without the file the app builds, but push stays off |

Release signing variables are listed in `RELEASING.md`.

## Release key

Every release must be signed with the same key, or phones refuse the update (`INSTALL_FAILED_UPDATE_INCOMPATIBLE`) and the app has to be uninstalled first, which deletes punches that haven't synced.

| What | Where |
|---|---|
| Keystore | `C:\Users\ayush\.peoplehub-signing\peoplehub-upload.jks` (`.jks.base64` is the same file, for the CI secret) |
| Alias and passwords | `C:\Users\ayush\.peoplehub-signing\signing.properties` |
| CI copy | GitHub Actions secrets `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD` (can't be read back) |
| Certificate SHA-256 | `DA:5A:4C:87:68:16:42:A8:39:99:78:E6:A5:2C:1C:AC:39:15:86:D7:EF:3D:DB:77:D6:6E:D7:82:C5:D9:32:74` |

- **Never commit the keystore or its passwords.** Anyone with them can sign an update that phones accept as PeoplesHub.
- **Back up the whole folder** to a password manager or encrypted drive. To restore, put it back at the same path; `npm run build:apk` finds it.
- **Check an APK:** `apksigner verify --print-certs <apk>` must show the SHA-256 above.
- 1.0.6 (2026-12-24) is signed with it. The build that was on the owner's phone before it was not.

## Features

| Area | What the app does | Left on the web |
|---|---|---|
| Sign-in | Google, email + password, password reset link, organization picker, accept invitation, account screen (change password, sign out other devices) | Sign-up form, creating an organization |
| Home | Check in/out with desk scene, quick actions, stats, team presence, calendar, balances, holidays, policies (open PDF) | Publishing policies |
| Home screen widget (Android) | Today's status with a check-in / check-out button that punches without opening the app; it opens the app only when location isn't available or Developer options are on | |
| Attendance | Month and day view with late/early/OT/auto-closed/edited marks, corrections, remote work, team report, shifts, office locations | CSV import, editing records |
| Leave | Balances, apply (single and combined), requests, approvals, return early, revoke, leave types, holidays | |
| People | Directory, profile sections, inline edits, balances and adjustments, add employee, organization chart | |
| Updates (Android) | Checks for a new version on start and every 30 minutes on return; Home and More show the download button; blocks the app below the server's minimum version | |
| Push | Notifications on the phone, tap opens the screen; on/off under More → Phone notifications | |
| More | Notifications, members and invitations, organization settings, departments and designations, sync status | Roles editor, email delivery, MCP |

Screens and actions are gated by permission (`can()`) and plan module (`has()`), never by role name.

## Checks

`npx tsc --noEmit`, `npx expo lint`, `npx expo-doctor`. There is no automated test suite.

## Changelog

- 2026-12-30: Moved to `apps/mobile` in the monorepo. GitHub builds start from a `mobile-vX.Y.Z` tag; releases keep the `android-vX.Y.Z` tag.
- 2026-12-29: Published 1.0.11 (`android-v1.0.11` on `bugholic/bugs-peoplehub`): EAS build `3622eba8`, all four CPU types, released by hand like 1.0.10. Installed apps from 1.0.7 are offered it; it is not forced.
- 2026-12-29: On every app open and foreground resume the app fetches the phone's location, matches it against the cached office geofences and shows "At <office> · office" or "Outside office · remote" on the punch card. `GET /api/locations` is now pre-cached on sign-in. The server still decides office vs remote from the coordinates sent with each punch.
- 2026-12-29: Published 1.0.10, the first public release (`android-v1.0.10` on `bugholic/bugs-peoplehub`): the EAS APK with a hand-made `version.json`, uploaded with `gh release create`. It covers all four CPU types (126 MB); the GitHub workflow builds arm64 only.
- 2026-12-28: The attendance monthly log lists the newest day first (was oldest first, as on the web). First in version 1.0.10.
- 2026-12-28: Version 1.0.9 is the first with Firebase (`google-services.json`, project `peoplehub-68686`); the FCM V1 key is uploaded to EAS. Earlier builds can't receive push. Checked on an Android 14 phone: it registered and received a test push.
- 2026-12-28: The attendance monthly log is the web's table (Date, Status, Mode, First in, Last out, Worked; scrolls sideways) with the web's dot stat tiles, instead of compact rows and icon tiles. Tapping a row still opens the day.
- 2026-12-28: New logo (three people arm in arm, flat blue) in the app icon, splash, sign-in, favicon and notification icon, and an opening animation (`src/components/logo-splash.tsx`). Icon and native splash need a new build.
- 2026-12-28: EAS production credentials now use the same signing key as local builds; `production` builds an APK with the version from `app.json`.
- 2026-12-28: In-app updates: downloads the new APK, checks its SHA-256 and opens Android's installer. Adds `REQUEST_INSTALL_PACKAGES`. Installed versions without it need one last manual install.
- 2026-12-28: Push notifications (`expo-notifications`). Needs a new native build and the Firebase setup in `RELEASING.md`.
- 2026-12-28: Calendars match the web: the attendance log ends at today, oldest first; Upcoming events is grouped by day with start and end times. Approvers land on their team's corrections.
- 2026-12-24: The widget checks in and out in the background (`modules/widget-punch`, `src/lib/widget-punch.ts`). Needs a new native build.
- 2026-12-24: Fixed: the app never updated the widget, because Metro picked the no-op `attendance-widget.ts` over `attendance-widget.android.tsx`.
- 2026-12-24: Fixed: photo and banner uploads failed with "Unsupported FormDataPart implementation" (`src/lib/upload.ts`). Network failures show a readable message again.
- 2026-12-24: Custom toast replaced by the phone's own (`src/components/toast.tsx`).
- 2026-12-24: Android home screen widget for check-in / check-out (`expo-widgets`; `@expo/ui` 58.0 to 58.2). Punches are refused while Developer options are on or the location is mocked. Both need a new native build.
- 2026-12-24: Clerk replaced by Better Auth; every screen rebuilt on the web's phone design with bottom tabs; web parity items M0 to M15 (see `../peoplehub/docs/MOBILE-HANDOFF.md`). Needs a new native build and a one-time sign-in.
