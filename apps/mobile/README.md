# PeopleHub mobile

Expo (SDK 58) client for the PeopleHub Next.js app in `apps/web`. It talks to the same `/api/*` routes with a Better Auth session cookie — there is no separate backend.

## Run it

```bash
npm install          # in the repo root
cd apps/mobile
npx expo start
```

The web app must be running on port 3000:

```bash
npm run dev:web      # from the repo root
```

Default API target is `http://10.0.2.2:3000` on Android and `http://localhost:3000` elsewhere. Override with `EXPO_PUBLIC_API_URL` in `.env` (a LAN IP for a physical device, or a deployed URL).

## Build an APK locally

The deployed API is set in `.env` (`EXPO_PUBLIC_API_URL=https://bugs-peoplehub.vercel.app`) and baked into the bundle at build time, so check it before building.

```bash
npm run build:apk             # arm64-v8a only (~39 MB), for any 64-bit Android phone
npm run build:apk:universal   # all 4 CPU architectures (~107 MB), incl. 32-bit phones and x86 emulators
```

Output: `android/app/build/outputs/apk/release/app-release.apk` (each build overwrites it).

Both scripts call `scripts/build-apk.js`, which runs `gradlew assembleRelease` (`gradlew.bat` on Windows, `./gradlew` on macOS/Linux). Before that it runs `expo prebuild -p android` — so `app.json` changes (name, icons, splash, permissions) reach the native project — but only when `android/` is missing or `app.json`, `package.json` or `assets/` changed since the last prebuild. Prebuild wipes and recreates `android/`, Gradle output included, so a build after it takes ~20 min; a build without it takes well under a minute for JS-only changes. Force it with `node scripts/build-apk.js --prebuild`.

`android/` is generated — never edit it by hand.

Requirements:

- JDK 17+ on `PATH` or in `JAVA_HOME`.
- Android SDK. If `ANDROID_HOME` is unset the script uses the default location (`%LOCALAPPDATA%\Android\Sdk` on Windows, `~/Library/Android/sdk` on macOS, `~/Android/Sdk` on Linux).

Manual equivalent: `cd android && gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a` (drop the flag for a universal APK).

Install on a USB-connected phone: `adb install -r android/app/build/outputs/apk/release/app-release.apk`.

The release build is signed with the debug keystore — fine for sideloading, not for Google Play (Play needs an AAB, `gradlew bundleRelease`, signed with your own upload key).

## Auth

Sign-in is [Better Auth](https://better-auth.com) through the web app's `/api/auth/*`. The app holds no auth keys; `.env` needs only:

```
EXPO_PUBLIC_API_URL=https://...   # must be the same origin as the server's BETTER_AUTH_URL
EXPO_PUBLIC_APP_TZ=Asia/Kolkata   # used until /api/me returns the person's own zone
```

- Google redirects to `<API origin>/api/auth/callback/google` (registered in the Google OAuth client), then back to `peoplehub://sso-callback`. The server trusts the `peoplehub://` scheme (`trustedOrigins` in `apps/web/src/lib/auth.ts`).
- Google sign-in on an emulator with a local server: `adb reverse tcp:3000 tcp:3000` and `EXPO_PUBLIC_API_URL=http://localhost:3000`.
- How the session is stored and sent: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md#auth).

## Layout

See [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) for routes, data flow and components, [`docs/PROJECT.md`](docs/PROJECT.md) for features and the changelog, and [`docs/DECISIONS.md`](docs/DECISIONS.md) for why things are the way they are.

## Checks

```bash
npx tsc --noEmit
npx expo lint
npx expo-doctor
```

## Notes

- Changing a native dependency (`expo-*`, `react-native-*`) needs a new dev build / APK, not only a JS reload.
- Punch requests send coordinates when location permission is granted; with no location the body is omitted, which the API records as a remote punch needing approval.
- Dates are `YYYY-MM-DD` and times are shown in the zone `/api/me` returns (`setAppTimeZone` in `src/lib/dates.ts`), not the phone's.
- API errors are `{ error: { code, message, details? } }` and surface through `errorMessage()`.
