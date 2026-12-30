# Releasing the Android app

Releases are built by GitHub Actions (`.github/workflows/release-android.yml`) when a `vX.Y.Z` tag is
pushed to this repo. The signed APK is published as a Release on the **public** web repo
`bugholic/bugs-peoplehub` (tag `android-vX.Y.Z`), because release assets on this private repo need a
GitHub login to download.

Stable download link (the web app's `NEXT_PUBLIC_ANDROID_APK_URL`):

    https://github.com/bugholic/bugs-peoplehub/releases/latest/download/peopleshub.apk

## Cutting a release

    git tag v1.0.1
    git push origin v1.0.1

The version comes from the tag: `versionName` = `1.0.1`, `versionCode` = `10001`
(`major*10000 + minor*100 + patch`, computed in `app.config.js`). Minor and patch go up to 99.
A version must be higher than the last one, or phones refuse the update.
To build with EAS instead, raise `version` in `app.json` first, then run `npx eas-cli@latest build -p android --profile production`. This does not publish the release or `version.json`, so installed apps are not offered it.

To rebuild without a tag: Actions → "Release Android APK" → Run workflow, enter the version.

Deploy the web app first when a release depends on new API routes. The first Better Auth release does: it needs
`expo()`, the `peoplehub://` trusted origin and `POST /api/me/organizations` on the server.

## Signing

`plugins/with-release-signing.js` adds a release signing config to `android/app/build.gradle` on every
`expo prebuild` (android/ is generated and gitignored). Keystore and passwords are read at build time:

| Where | How |
|---|---|
| CI | repo secrets `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`; `REQUIRE_RELEASE_SIGNING=1` fails the build without them, and the workflow rejects a debug-signed APK |
| Local (`npm run build:apk`) | `~/.peoplehub-signing/signing.properties` is loaded automatically; without it the APK is debug-signed (warning printed) |

The upload key lives in `C:\Users\ayush\.peoplehub-signing\` (outside the repo). **Back it up.** If it is
lost, new APKs can't be installed over existing ones; every user would have to uninstall first.

Certificate SHA-256: `DA:5A:4C:87:68:16:42:A8:39:99:78:E6:A5:2C:1C:AC:39:15:86:D7:EF:3D:DB:77:D6:6E:D7:82:C5:D9:32:74`

## In-app updates

The workflow also publishes `version.json` (version, tag URL of the APK, SHA-256, size). The web app serves it at `GET /api/mobile/version`, cached for 5 minutes, and installed apps (1.0.7 and later) offer the update. Nothing else to do per release.

What people see the first time: Android asks them to allow installs from PeoplesHub, then they tap Update again (the download is kept). Google Play Protect may offer to scan an app it doesn't know; "More details" → "Install without scanning" also continues.

To force old versions to update, set `MOBILE_MIN_VERSION` (e.g. `1.0.7`) on the web app in Vercel and redeploy. It never blocks more than the published version can fix.

## Push notifications

One-time Firebase setup, done 2026-12-28 for project `peoplehub-68686` (first build with it: 1.0.9). The service account key is kept in `C:\Users\ayush\.peoplehub-signing\`. Steps, if it has to be redone:

1. [Firebase console](https://console.firebase.google.com): create a project, add an Android app with package `com.peoplehub.mobile`, download `google-services.json` into this folder and commit it (it holds no secret).
2. Firebase → Project settings → Service accounts → Generate new private key. **This one is secret; don't commit it.**
3. `npx eas-cli@latest credentials` → Android → production → Google Service Account → FCM V1 → upload that key.
4. Release a new version.

If "enhanced push security" is turned on for the Expo project, set `EXPO_ACCESS_TOKEN` on the web app.

## One-time setup

1. `gh auth login`
2. Signing secrets (from this repo's folder, Git Bash):

       d=~/.peoplehub-signing
       . <(grep -v '^#' $d/signing.properties | sed 's/^/export /')
       gh secret set ANDROID_KEYSTORE_BASE64 < $d/peoplehub-upload.jks.base64
       gh secret set ANDROID_KEYSTORE_PASSWORD --body "$ANDROID_KEYSTORE_PASSWORD"
       gh secret set ANDROID_KEY_ALIAS --body "$ANDROID_KEY_ALIAS"
       gh secret set ANDROID_KEY_PASSWORD --body "$ANDROID_KEY_PASSWORD"

3. App config baked into the bundle:

       gh secret set EXPO_PUBLIC_API_URL --body "https://bugs-peoplehub.vercel.app"

4. `RELEASES_TOKEN`: a fine-grained personal access token (GitHub → Settings → Developer settings),
   repository access **only** `bugholic/bugs-peoplehub`, permission **Contents: Read and write**.

       gh secret set RELEASES_TOKEN

5. Web app: set `NEXT_PUBLIC_ANDROID_APK_URL` to the stable link above in Vercel and redeploy.

## Moving off the debug-signed 1.0.0

The first APK (1.0.0) was signed with the shared debug key. Android won't update an app across
signing keys, so anyone with 1.0.0 installed must uninstall it once before installing 1.0.1 or later.
