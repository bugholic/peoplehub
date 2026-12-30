import * as Crypto from 'expo-crypto';
import * as Location from 'expo-location';

import { currentMonth, formatMinutes, formatTime, todayIso } from '@/lib/dates';
import { getDb } from '@/lib/local-db';
import { developerModeBlocksPunch } from '@/lib/location-integrity';
import { listPunches, type PunchAction } from '@/lib/punch-outbox';
import { applyPendingPunches } from '@/lib/punch-overlay';
import { syncEngine } from '@/lib/sync/engine';
import type { AttendanceMonth, Me } from '@/lib/types';
import { renderAttendanceWidget } from '@/widgets/attendance-widget';
import type { AttendanceWidgetProps } from '@/widgets/attendance-widget.types';

/**
 * What the home screen widget shows. The widget itself runs no app code: it paints the last props pushed from
 * here, which come from the same SQLite cache and punch outbox as Home's punch card.
 *
 * Its button punches in the background (modules/widget-punch → src/lib/widget-punch.ts) when a location fix can be
 * expected. Otherwise, or after that failed, it opens `peoplehub://punch` (src/app/(app)/punch.tsx), which can ask
 * for the permission: a punch without a location is recorded as remote work, so it is never sent unseen.
 * Both carry a one-time key: the widget receiver and the scheme are open to other apps, and Android can deliver an
 * old link again when the app is reopened from Recents.
 */

const KEY_META = 'widget_key';
const APP_URL = 'peoplehub://';

const SIGNED_OUT: AttendanceWidgetProps = {
  state: 'signedOut',
  title: 'PeoplesHub',
  detail: 'Open the app to sign in',
  action: null,
  url: APP_URL,
  target: null,
  pending: false,
};

/** A background punch in progress, or why the last one needs the app. In memory: a new process starts clean. */
let punching: PunchAction | null = null;
let notice: string | null = null;

const busyProps = (action: PunchAction): AttendanceWidgetProps => ({
  state: action === 'check-out' ? 'in' : 'out',
  title: action === 'check-out' ? 'Checking out…' : 'Checking in…',
  detail: 'Getting your location',
  action: null,
  url: APP_URL,
  target: null,
  pending: false,
});

/** Shows the punch as in progress. The widget repainted itself on the tap, so `painted` no longer holds. */
export function beginWidgetPunch(action: PunchAction): void {
  punching = action;
  notice = null;
  painted = null;
}

/** Back to today's state; with `message`, says why nothing was recorded and lets the button open the app. */
export function endWidgetPunch(message: string | null = null): Promise<void> {
  punching = null;
  notice = message;
  painted = null;
  return refreshWidget();
}

/** Whether a tap can punch without the app: it needs location, and never while Developer options are on. */
async function canPunchInBackground(): Promise<boolean> {
  if (notice || developerModeBlocksPunch()) return false;
  try {
    return (await Location.getForegroundPermissionsAsync()).granted;
  } catch {
    return false;
  }
}

/** The key the widget currently carries; kept until used, so repainting doesn't break a link being tapped. */
async function currentKey(): Promise<string> {
  const db = await getDb();
  await db.runAsync('INSERT OR IGNORE INTO sync_meta (key, value) VALUES (?, ?)', KEY_META, Crypto.randomUUID());
  const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM sync_meta WHERE key = ?', KEY_META);
  if (!row) throw new Error('No widget key');
  return row.value;
}

/** True once for the key on the widget, false for anything else. A single DELETE, so two calls can't both win. */
export async function takeWidgetKey(key: string): Promise<boolean> {
  const db = await getDb();
  const result = await db.runAsync('DELETE FROM sync_meta WHERE key = ? AND value = ?', KEY_META, key);
  return result.changes === 1;
}

/** `takeWidgetKey` for the deep link. */
export async function consumeWidgetKey(key: string): Promise<boolean> {
  if (!(await takeWidgetKey(key))) return false;
  notice = null; // the app is open, which is what it asked for
  refreshWidget().catch(() => undefined); // give the widget its next key
  return true;
}

async function buildProps(): Promise<AttendanceWidgetProps> {
  const identity = syncEngine.getIdentity();
  if (!identity) {
    const db = await getDb();
    await db.runAsync('DELETE FROM sync_meta WHERE key = ?', KEY_META);
    return SIGNED_OUT;
  }

  const unavailable = (detail: string): AttendanceWidgetProps => ({
    state: 'unavailable',
    title: 'PeoplesHub',
    detail,
    action: null,
    url: APP_URL,
    target: null,
    pending: false,
  });

  // First, because reading it also sets the time zone "today" is worked out in.
  const me = (await syncEngine.readResource('/api/me'))?.data as Me | undefined;
  if (!me) return unavailable('Open the app to refresh');
  const employeeId = me.session.employeeId;
  if (!employeeId) return unavailable('No employee record yet');
  if (me.session.plan && !me.session.plan.modules.includes('attendance')) {
    return unavailable('Attendance is not in your plan');
  }

  const month = (await syncEngine.readResource(`/api/attendance?month=${currentMonth()}`))?.data as
    | AttendanceMonth
    | undefined;
  const today = todayIso();
  const punches = (await listPunches(employeeId, identity.orgId)).filter((row) => row.status === 'pending');
  const day = applyPendingPunches(month?.days.find((item) => item.date === today) ?? null, punches);
  if (!day) return unavailable('Open the app to refresh');

  if (punching) return busyProps(punching);

  const background = await canPunchInBackground();
  const button = async (action: PunchAction) => {
    const key = await currentKey();
    return {
      url: `${APP_URL}punch?action=${action}&key=${key}`,
      target: background ? `punch:${action}:${key}` : null,
    };
  };
  const pending = punches.length > 0;
  if (day.openSince) {
    return {
      state: 'in',
      title: 'Checked in',
      detail: notice ?? `Since ${formatTime(day.openSince)}`,
      action: 'Check out',
      ...(await button('check-out')),
      pending,
    };
  }
  if (day.checkOut) {
    return {
      state: 'out',
      title: 'Checked out',
      detail: notice ?? `${formatTime(day.checkOut)} · ${formatMinutes(day.workedMinutes)} worked`,
      action: 'Check in again',
      ...(await button('check-in')),
      pending,
    };
  }
  return {
    state: 'out',
    title: 'Not checked in',
    detail: notice ?? (me.shift ? `Shift ${me.shift.startTime}–${me.shift.endTime}` : 'No punch yet today'),
    action: 'Check in',
    ...(await button('check-in')),
    pending,
  };
}

let running: Promise<void> | null = null;
let queued: Promise<void> | null = null;
let painted: string | null = null;

async function paint(): Promise<void> {
  const props = await buildProps();
  const next = JSON.stringify(props);
  if (next === painted) return;
  renderAttendanceWidget(props);
  painted = next;
}

/** Repaints the widget if its content changed. Single-flight: calls during a run share one follow-up run. */
export function refreshWidget(): Promise<void> {
  const start = () => {
    const current = paint().finally(() => {
      running = null;
    });
    running = current;
    return current;
  };
  if (!running) return start();
  if (!queued) {
    const next = () => {
      queued = null;
      return start();
    };
    queued = running.then(next, next);
  }
  return queued;
}

/** While the app is open: repaint when today's data, the profile or the account changes, and on app resume. */
export function startWidgetSync(): () => void {
  return syncEngine.subscribe((event) => {
    if (event.type === 'wake' || event.type === 'identity') notice = null;
    const relevant =
      event.type === 'identity' ||
      event.type === 'wake' ||
      (event.type === 'resource' && (event.key === '/api/me' || event.key.startsWith('/api/attendance?month=')));
    if (relevant) refreshWidget().catch(() => undefined);
  });
}
