import { currentMonth, todayIso } from '@/lib/dates';
import { listPunches, type PunchAction } from '@/lib/punch-outbox';
import { applyPendingPunches } from '@/lib/punch-overlay';
import { syncEngine } from '@/lib/sync/engine';
import type { AttendanceMonth } from '@/lib/types';

/** Whether the person is on the clock today, queued punches included; null when today isn't cached. */
async function isCheckedIn(employeeId: string, orgId: string): Promise<boolean | null> {
  const cached = await syncEngine.readResource(`/api/attendance?month=${currentMonth()}`);
  const day = (cached?.data as AttendanceMonth | undefined)?.days.find((item) => item.date === todayIso()) ?? null;
  if (!day) return null;
  // Read from SQLite: on a cold start the provider's `pending` may not be loaded yet.
  return Boolean(applyPendingPunches(day, await listPunches(employeeId, orgId))?.openSince);
}

/** For the widget's punches: true when `action` was already done, e.g. on the web since the widget was drawn. */
export async function isAlreadyDone(action: PunchAction, employeeId: string, orgId: string): Promise<boolean> {
  const wantsIn = action === 'check-in';
  let checkedIn = await isCheckedIn(employeeId, orgId);
  if (checkedIn === null || checkedIn === wantsIn) {
    // Maybe only a stale cache: ask the server once.
    await syncEngine.fetchResource(`/api/attendance?month=${currentMonth()}`).catch(() => undefined);
    checkedIn = await isCheckedIn(employeeId, orgId);
  }
  // Still unknown (null): not done as far as we know, the server decides.
  return checkedIn === wantsIn;
}
