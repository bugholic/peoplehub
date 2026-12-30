# PeoplesHub mobile: STAR log

Append-only.

## 2026-12-29: Detect office or remote when the app opens

- **Situation:** the punch card gave no indication of whether the phone was inside an office geofence until after a punch, because location was fetched only on the punch tap.
- **Task:** fetch location on every app open and foreground resume, match it to the office geofences, and show whether the person is at an office or remote without changing the server's authority over recorded punches.
- **Action:** added `src/lib/geo.ts` (port of the server's haversine `matchOffice`), `src/hooks/use-app-location.tsx` (`AppLocationProvider`/`useAppLocation`, `AppState` foreground trigger, `Accuracy.Balanced` fix with a 15 s timeout, first-run permission prompt), pre-cached `/api/locations` in `warmupKeys()`, mounted the provider in `src/app/(app)/_layout.tsx`, and showed the detection on `PunchCard` with a pull-to-refresh hook on Home.
- **Result:** `npx tsc --noEmit` and `npx expo lint` clean. Not run on a device.

## 2026-12-24: Check in from the home screen widget without opening the app

- **Situation:** the Android widget's button opened the app for every punch. The recorded reason was that a background punch needs the background location permission. Testing also showed the app had never updated the widget.
- **Task:** punch from the widget with the app closed, without a new location permission and without creating false remote-work records.
- **Action:** used Android's exemption for foreground services started from a widget tap. Added `modules/widget-punch` (a `location` service running a headless JS task), a config plugin that hooks the provider expo-widgets generates, and `src/lib/widget-punch.ts` on top of the existing punch outbox. Moved task registration to `index.ts`, because expo-router loads no layout in a headless start. Tracing a widget stuck on "Checking in…" led to Metro resolving `attendance-widget.ts` (a no-op) before `attendance-widget.android.tsx`; renamed it to `.tsx`.
- **Result:** on an Android 17 emulator with a debug build and a mock API, a tap on a force-stopped app checked in while the launcher stayed in front. Check-out, an offline punch (queued), a server refusal and a removed location permission (nothing recorded, no crash) also behaved as designed.

## 2026-12-28: In-app updates and push notifications for an app outside the stores

- **Situation:** the APK is passed on directly, so nobody was told about new versions, and notifications only showed while the app was open.
- **Task:** download and install updates inside the app, and deliver notifications to the phone, without losing sign-ins or unsynced punches.
- **Action:** the release workflow writes `version.json` from the built APK and the web app serves it. The app downloads with progress, checks the SHA-256 and hands a `content://` URI to Android's installer, with a blocking screen for unsupported versions. Push uses Expo tokens registered per session.
- **Result:** on an emulator a debug build updated itself from 1.0.7 to 1.0.8 with the sign-in kept; cancelling and resuming worked and the finished download was reused. The test showed two extra steps on a first update: Android's permission screen and a Play Protect prompt. Push delivery is not tested yet, because the Firebase project doesn't exist.
