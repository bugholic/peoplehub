import { todayIso } from '@/lib/dates';
import type { OutboxPunch } from '@/lib/punch-outbox';
import type { AttendanceDay, AttendanceLog, AttendanceMonth } from '@/lib/types';

/**
 * Today's attendance as the server last reported it, with the punches still waiting in the outbox applied on top,
 * so the punch card, timer and button state are right while offline and across app restarts.
 * Once a punch syncs it leaves the outbox and the server's own numbers take over.
 */
export function applyPendingPunches(day: AttendanceDay | null, pending: OutboxPunch[]): AttendanceDay | null {
  if (!day) return day;
  let next = day;
  for (const punch of pending) {
    if (punch.status !== 'pending') continue;
    if (todayIso(new Date(punch.occurredAt)) !== day.date) continue;

    if (punch.action === 'check-in') {
      next = {
        ...next,
        status: 'PRESENT',
        checkIn: next.checkIn ?? punch.occurredAt,
        openSince: punch.occurredAt,
      };
    } else if (next.openSince) {
      const minutes = Math.max(
        0,
        Math.round((new Date(punch.occurredAt).getTime() - new Date(next.openSince).getTime()) / 60000),
      );
      next = {
        ...next,
        status: 'PRESENT',
        checkOut: punch.occurredAt,
        openSince: null,
        workedMinutes: next.workedMinutes + minutes,
      };
    }
  }
  return next;
}

/** The cached month with the server's answer to a punch written into its day; null when the month isn't cached. */
export function foldPunchLog(month: AttendanceMonth | null, log: AttendanceLog): AttendanceMonth | null {
  if (!month) return null;
  return {
    ...month,
    days: month.days.map((day) =>
      day.date === log.date
        ? {
            ...day,
            status: 'PRESENT',
            checkIn: log.checkIn,
            checkOut: log.checkOut,
            workedMinutes: log.workedMinutes,
            workMode: log.workMode,
            lateMinutes: log.lateMinutes,
            earlyExitMinutes: log.earlyExitMinutes,
            overtimeMinutes: log.overtimeMinutes,
            autoClosed: log.autoClosed,
            autoLogout: log.autoLogout,
            edited: log.edited,
            openSince: log.openSince,
            sessions: log.sessions,
            remoteStatus: log.remoteRequest?.status ?? day.remoteStatus,
          }
        : day,
    ),
  };
}
