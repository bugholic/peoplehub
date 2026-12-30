import { errorMessage } from '@/lib/api';
import { listPunches, markFailed, recordAttempt, removePunch } from '@/lib/punch-outbox';
import { isPermanentError, type ApiCall } from '@/lib/sync/transport';
import type { AttendanceLog } from '@/lib/types';

/** How long one replay request may take before it counts as "offline" and stays queued. */
export const PUNCH_REQUEST_TIMEOUT_MS = 10_000;

/**
 * Replays this account's pending punches to `/api/attendance/{check-in|check-out}` in tap order, each with its
 * `clientId` (server-side dedupe) and `occurredAt`. Stops at the first transient failure so order is kept;
 * a permanent rejection is marked failed and skipped. Runs from `PunchSyncProvider` (foreground) and from the
 * background sync task, so it takes the API call as an argument instead of a React hook.
 */
export async function drainPunches(
  call: ApiCall,
  employeeId: string,
  orgId: string,
  onSynced?: (log: AttendanceLog) => void | Promise<void>,
): Promise<void> {
  const batch = (await listPunches(employeeId, orgId)).filter((row) => row.status === 'pending');
  for (const row of batch) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), PUNCH_REQUEST_TIMEOUT_MS);
    try {
      const body: Record<string, unknown> = { clientId: row.clientId, occurredAt: row.occurredAt };
      if (row.latitude !== null && row.longitude !== null) {
        body.latitude = row.latitude;
        body.longitude = row.longitude;
        if (row.accuracy !== null) body.accuracy = row.accuracy;
      }
      const log = await call<AttendanceLog>(`/api/attendance/${row.action}`, {
        method: 'POST',
        body,
        signal: controller.signal,
      });
      await removePunch(row.clientId);
      await onSynced?.(log);
    } catch (err) {
      if (isPermanentError(err)) {
        await markFailed(row.clientId, errorMessage(err));
        continue;
      }
      // Offline or flaky: keep this and everything after it, in order, for the next attempt.
      await recordAttempt(row.clientId, errorMessage(err));
      break;
    } finally {
      clearTimeout(timer);
    }
  }
}
