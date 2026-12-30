import * as Crypto from 'expo-crypto';
import * as Location from 'expo-location';
import { AppRegistry, Platform } from 'react-native';

import { developerModeBlocksPunch } from '@/lib/location-integrity';
import { enqueuePunch, getPunch, type PunchAction } from '@/lib/punch-outbox';
import { isAlreadyDone } from '@/lib/punch-state';
import { syncEngine } from '@/lib/sync/engine';
import type { Me } from '@/lib/types';
import { beginWidgetPunch, endWidgetPunch, refreshWidget, takeWidgetKey } from '@/lib/widget-state';

/**
 * Check-in / check-out from the home screen widget without opening the app. Runs as a headless JS task inside
 * WidgetPunchService (modules/widget-punch), usually with no React tree, so it reads the account from SQLite like
 * the background sync does. The in-app counterpart is `punch()` in src/hooks/use-punch-sync.tsx.
 *
 * Unlike in the app, nothing is recorded without a location: it would count as remote work and go to HR, with
 * nobody looking. The widget then says so and its button opens the app instead.
 */

/** Wi-Fi and cell towers first, as in the app: quick and enough for an office. GPS when those find nothing. */
const LOCATION_ATTEMPTS = [
  { accuracy: Location.Accuracy.Balanced, timeoutMs: 8_000 },
  { accuracy: Location.Accuracy.High, timeoutMs: 20_000 },
];

type WidgetPunchData = {
  action: PunchAction;
  key: string;
  /** When the button was pressed, in ms; starting the JS engine can take seconds. */
  tappedAt: number;
  /** False when Android refused the service access to location. */
  canLocate: boolean;
};

async function locate({ accuracy, timeoutMs }: (typeof LOCATION_ATTEMPTS)[number]): Promise<Location.LocationObject | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      // No settings dialog: there is no screen to show it on.
      Location.getCurrentPositionAsync({ accuracy, mayShowUserSettingsDialog: false }),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), timeoutMs);
      }),
    ]);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function currentFix(): Promise<Location.LocationObject | null> {
  for (const attempt of LOCATION_ATTEMPTS) {
    const fix = await locate(attempt);
    if (fix) return fix;
  }
  return null;
}

/** Records the punch; resolves to a message for the widget when the user has to act. */
async function record({ action, tappedAt, canLocate }: WidgetPunchData): Promise<string | null> {
  const identity = syncEngine.getIdentity();
  // Also sets the time zone "today" is worked out in.
  const me = (await syncEngine.readResource('/api/me'))?.data as Me | undefined;
  const employeeId = identity?.employeeId ?? me?.session.employeeId;
  if (!identity || !employeeId) return 'Open the app to continue';

  if (developerModeBlocksPunch()) return 'Turn off Developer options first';
  if (await isAlreadyDone(action, employeeId, identity.orgId)) return null;

  const fix = canLocate ? await currentFix() : null;
  if (!fix) return "Couldn't get your location. Use the app";
  if (fix.mocked) return 'Fake location detected';

  const clientId = Crypto.randomUUID();
  await enqueuePunch({
    clientId,
    employeeId,
    orgId: identity.orgId,
    action,
    occurredAt: new Date(tappedAt).toISOString(),
    latitude: fix.coords.latitude,
    longitude: fix.coords.longitude,
    accuracy: fix.coords.accuracy ?? null,
  });
  // Offline it stays queued: the widget shows it as waiting, and the background sync sends it.
  await syncEngine.drainPunchOutbox();
  const row = await getPunch(clientId);
  return row?.status === 'failed' ? (row.lastError ?? 'The server rejected this punch') : null;
}

async function runWidgetPunch(data: WidgetPunchData): Promise<void> {
  await syncEngine.restoreIdentity();
  // A second tap on the same button, or another app's broadcast.
  if (!(await takeWidgetKey(data.key))) {
    await refreshWidget();
    return;
  }
  beginWidgetPunch(data.action);
  let message: string | null = 'Something went wrong. Use the app';
  try {
    message = await record(data);
  } finally {
    await endWidgetPunch(message);
  }
}

/** Called from index.ts: a headless start never loads the routes, so src/app/_layout.tsx would be too late. */
export function registerWidgetPunchTask(): void {
  if (Platform.OS !== 'android') return;
  AppRegistry.registerHeadlessTask('WidgetPunch', () => async (data) => {
    try {
      await runWidgetPunch(data as WidgetPunchData);
    } catch (error) {
      console.warn('Widget punch failed', error);
    }
  });
}
