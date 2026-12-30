# PeoplesHub mobile: architecture

## Shared code

`packages/shared` (`@peoplehub/shared`) holds the week-off, profile-field and year-cycle rules used by web and mobile. `src/lib/week-off.ts` and `profile-fields.ts` re-export it; `year-cycle.ts` re-exports it with the start month required. Metro finds the workspace without a `metro.config.js`.

## Provider tree

`index.ts` is the entry point: it registers the background sync and widget punch tasks, then loads `expo-router/entry`. Background starts load no route module, so tasks can't be registered in a layout.

`src/app/_layout.tsx`: `AuthProvider` → `PaperProvider` → `AppUpdateProvider` → root `Stack` with `Stack.Protected` guards: `sign-in` / `forgot-password` (signed out), `select-org` (no active organization), `(app)` (signed in).
`src/app/(app)/_layout.tsx`: `SyncProvider` → `MeProvider` → `AppLocationProvider` → `PunchSyncProvider` → `PushProvider` → `Stack`.

## Auth

- `src/lib/auth-client.ts`: Better Auth client with `expoClient` and `organizationClient`. The cookie and last session live in SecureStore, so the app opens signed in while offline; only a "no session" answer signs out.
- `src/hooks/use-auth.tsx`: `{ isLoaded, isSignedIn, userId, orgId, user, authHeaders }`. `authHeaders` carries the cookie for `expo-image` and PDF downloads. If the server rotates the session (password change), the previous organization is activated again.
- `src/lib/sync/transport.ts` reads the cookie for each request and sends it as a `Cookie` header with `credentials: 'omit'`. It needs no React tree, so the background task uses it too.
- Google: browser session → `/api/auth/callback/google` → `peoplehub://sso-callback`.
- `POST /api/me/organizations` feeds the organization picker and works without an active organization.

## Data flow

- **Reads:** `useLocalQuery(path)` renders the last response from SQLite (`resource_cache`) and asks the engine to refresh it.
- **Self-service writes:** `useSync().submit(kind, payload)` queues in `mutation_outbox` and replays with an `Idempotency-Key`. `src/lib/sync/mutations.ts` defines each kind's request, cache invalidation and optimistic overlay. Payload shapes must stay backward compatible: installed apps hold queued rows.
- **Punches:** `punch_outbox` with `clientId` and `occurredAt`.
- **Synced punches:** the engine writes the server's `AttendanceLog` into the cached month (`foldPunchLog`), so the cache is right in the background task and on `/punch` too, not only while Home is mounted.
- **Admin writes:** `useOnlineApi()`, online only.
- **Uploads:** `fileForm()` (`src/lib/upload.ts`) wraps the picked file in an `expo-file-system` `File`; the global `fetch` is `expo/fetch`, which rejects `{ uri, name, type }` parts.
- **Scope:** every row has `owner = userId:orgId`. Better Auth kept the Clerk ids, so rows queued before the migration still belong to the same owner.
- **Never cached:** identity numbers and bank details (`GET /api/employees/{id}/profile`) stay in component state.

## Home screen widget (Android)

`expo-widgets` with `src/widgets/attendance-widget.android.tsx` (a no-op `attendance-widget.ts` elsewhere). The layout runs in the widget's own JS runtime and only paints the last pushed props.

- `src/lib/widget-state.ts` builds the props from the cached `/api/me`, the cached month and `punch_outbox`. `refreshWidget()` runs on engine events (`startWidgetSync()` in the root layout), on every outbox change and at the end of the background task.
- **Tap:** the button's `clickable` target is `punch:<action>:<key>`. expo-widgets broadcasts it to `AttendanceWidgetProvider` (rewritten by `plugins/with-widget-punch.js`), which calls `WidgetPunch.onReceive()` in `modules/widget-punch`. That starts `WidgetPunchService`, a `location` foreground service; expo-widgets then repaints the widget as "Checking in…".
- **Task:** the service runs the headless JS task `WidgetPunch` (`src/lib/widget-punch.ts`): restore identity, use up the key, check Developer options and today's state, get a fix (Balanced 8 s, then High 20 s), `enqueuePunch()` with the tap time, drain, repaint.
- **No location, mocked location or a refusal by the server:** the widget says why and its button opens the app. Without a location nothing is recorded. If Android refuses the location service type, the service runs as `shortService` so it can still report that.
- **Fallback:** `peoplehub://punch?action=…&key=…` → `src/app/(app)/punch.tsx`. Used when `canPunchInBackground()` is false (no location permission, Developer options on, or after a failed background punch).
- `key` is stored in `sync_meta` (`widget_key`) and deleted on first use. It is what proves a tap: the widget receiver and the URL scheme are open to other apps.
- Both `attendance-widget` files must have the same extension (`.tsx`), or Metro resolves the no-op one on Android.
- Sign-out clears the engine identity in the root layout, which resets the widget.

## In-app updates (Android)

- `src/hooks/use-app-update.tsx` asks `GET /api/mobile/version` (public) and compares `versionCode` with `Application.nativeBuildVersion`. Off in `__DEV__`.
- `src/lib/app-update.ts`: `File.createDownloadTask` into `cache/updates`, SHA-256 and size check, then `ACTION_VIEW` on the file's `content://` URI with read permission. Android asks once to allow installs from PeoplesHub and refuses an APK signed with another key.
- `src/components/app-update.tsx`: `UpdateCard` (Home, More) and `UpdateRequired`, a full-screen modal when the installed version is below `minVersionCode`.
- The release data is `version.json`, written by the release workflow from the built APK.

## Push notifications

- `src/lib/push.ts`: handler, Android channel `default` (content hidden on a locked screen that hides sensitive content), Expo push token → `POST /api/me/push-devices`.
- `src/hooks/use-push.tsx` asks for permission once, registers for each session and organization, retries when the app returns, and refreshes the notification list when a push arrives. A tap marks the notification read and opens `appRoute(link)`.
- Sign-out: the server's `PushDevice` row goes with the session; `clearPush()` in the root layout also invalidates the token, for a sign-out without a network.

## Location detection

`src/hooks/use-app-location.tsx` (`AppLocationProvider`, `useAppLocation`) fetches a foreground fix on every app open, every `AppState` `active` transition and Home pull-to-refresh (when the employee has the attendance module). It uses `expo-location` with `Accuracy.Balanced`, `mayShowUserSettingsDialog: false` and a 15 s timeout; it prompts for foreground permission only while the status is `undetermined`, so a refused permission is not asked again automatically. It matches the fix against the geofences in the cached `GET /api/locations` response with `matchOffice` from `src/lib/geo.ts`, copied from the server's geo rules; `warmupKeys()` pre-caches `/api/locations` on sign-in. The result is shown on `PunchCard` (`At <office> · office` or `Outside office · remote`, or the locating/denied/unavailable state) and is advisory only: the server's `checkIn`/`checkOut` still decide the recorded mode from the coordinates sent with the punch.

## Fake location checks

`punch()` in `src/hooks/use-punch-sync.tsx` refuses, before anything is queued, when Android's Developer options are on (`modules/device-integrity`, a local Expo module reading `Settings.Global.DEVELOPMENT_SETTINGS_ENABLED`) or when the fix is `mocked` (`expo-location`). `src/lib/location-integrity.ts` holds the policy and the message. The Developer options check is off in `__DEV__` builds. The API does not check either.

## Permissions, plan and time zone

`useMe()` exposes `can(...keys)` (`session.permissions`) and `has(module)` (`session.plan.modules`). Tabs outside the plan are hidden with `href: null`. The engine calls `setAppTimeZone()` whenever it reads or fetches `/api/me`.

## Design system

- `src/theme.ts`: the web's `globals.css` tokens as sRGB hex; 4px radius everywhere except pills and avatars.
- `src/components/ui.tsx`: `Screen`, `Header`, `Card`, `StatTile`, `StatusPill`, `Notice`, `SegmentedControl`, fields and buttons.
- `src/components/office-scene.tsx`: `DeskScene`, `CommuterStreet`, `DeskSetupScreen`; `src/components/loaders.tsx`: `Spinner`. Each moving part is an `Animated.View` around its own SVG layer; reduced motion shows a still frame.
- `src/components/logo-splash.tsx`: `LogoSplash`, the opening animation. `RootNavigator` mounts it over the `Stack` once fonts and the session are ready, as the native splash hides. Its size, colours and background must match `expo-splash-screen` in `app.json`. The logo's masters are the SVGs in `../peoplehub/public/brand`.

## Routes (`src/app/(app)`)

| Route | Screen |
|---|---|
| `(tabs)/index`, `attendance`, `leave`, `people`, `more` | Bottom tabs |
| `notifications` | Notification list; `src/lib/links.ts` maps web links to app routes |
| `attendance/regularize`, `shifts`, `office-locations` | Correction form, shift and office admin |
| `punch` | Fallback of the widget button: checks in / out in the app, then goes Home |
| `leave/apply`, `leave/types`, `holidays` | Leave form, leave type and holiday admin |
| `employee/[id]`, `employee/new`, `org-chart` | Profile, add employee, chart |
| `organization`, `organization-settings`, `structure`, `account` | Members, settings, departments and designations, own account |

`?tab=` on Attendance and Leave selects the inner tab, also when the screen is already open.

## Code copied from the web

Keep in step by hand: `src/components/calendar-card.tsx` (web `dashboard/calendar-card.tsx`), `src/lib/week-off.ts`, `year-cycle.ts`, `profile-fields.ts`, `leave.ts` (split rules), `geo.ts` (server `src/lib/geo.ts`), `src/components/employee/phone.ts`.
