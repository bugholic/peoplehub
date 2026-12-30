import { dateToIso, formatDate, isoToDate } from '@/lib/dates';
import type { LeaveBalance, LeavePreview, LeaveRequest, LeaveType } from '@/lib/types';

/** Pure leave rules and labels, kept in step with the web's leave page and peoplehub/src/lib/leave.ts. */

export type DayPart = LeaveRequest['dayPart'];
export type LeavePart = { leaveTypeId: string; days: number };

export const MAX_PARTS = 5;

// ── applications (single requests and combined leave) ────────────────────────

/** One application: a single request, or the parts of a combined leave (same groupId), in date order. */
export type LeaveApplication = {
  key: string;
  /** The first part; approve, reject, cancel and shorten on its id act on the whole application. */
  lead: LeaveRequest;
  parts: LeaveRequest[];
  fromDate: string;
  toDate: string;
  days: number;
};

export function groupRequests(items: readonly LeaveRequest[]): LeaveApplication[] {
  const groups = new Map<string, LeaveRequest[]>();
  for (const item of items) {
    const key = item.groupId ?? item.id;
    const group = groups.get(key);
    if (group) group.push(item);
    else groups.set(key, [item]);
  }
  return [...groups].map(([key, group]) => {
    // Returning early cancels the later parts of a combined leave: only what's still booked counts.
    const live = group.filter((item) => item.status !== 'CANCELLED');
    const parts = (live.length ? live : group).sort((a, b) => a.fromDate.localeCompare(b.fromDate));
    return {
      key,
      lead: parts[0],
      parts,
      fromDate: parts[0].fromDate,
      toDate: parts[parts.length - 1].toDate,
      days: parts.reduce((sum, part) => sum + part.days, 0),
    };
  });
}

export const dayCount = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`;

/** "Casual leave" or "Casual leave 12 days + Earned leave 3 days". */
export function typeLabel(app: LeaveApplication): string {
  if (app.parts.length === 1) return app.lead.leaveType.name;
  return app.parts.map((part) => `${part.leaveType.name} ${dayCount(part.days)}`).join(' + ');
}

export function applicationRange(app: LeaveApplication): string {
  const range =
    app.fromDate === app.toDate ? formatDate(app.fromDate) : `${formatDate(app.fromDate)} – ${formatDate(app.toDate)}`;
  const { dayPart } = app.lead;
  const half = dayPart === 'FIRST_HALF' ? ', first half' : dayPart === 'SECOND_HALF' ? ', second half' : '';
  return `${range}${half} · ${dayCount(app.days)}`;
}

/** Pending leave, or approved leave that hasn't started. */
export const canCancel = (app: LeaveApplication, today: string) =>
  app.lead.status === 'PENDING' || (app.lead.status === 'APPROVED' && app.fromDate > today);

/** Approved leave that's under way. */
export const canReturnEarly = (app: LeaveApplication, today: string) =>
  app.lead.status === 'APPROVED' && app.fromDate <= today && app.toDate >= today;

export function addIsoDays(iso: string, days: number): string {
  const date = isoToDate(iso);
  date.setUTCDate(date.getUTCDate() + days);
  return dateToIso(date);
}

/** First date that can still be released, and the date the return/revoke form starts on. */
export function returnDates(app: LeaveApplication, revoke: boolean, today: string) {
  const earliest = app.fromDate > today ? app.fromDate : today;
  return { earliest, initial: revoke || earliest >= app.toDate ? earliest : addIsoDays(earliest, 1) };
}

// ── day counts and previews without the server ───────────────────────────────

function weekdays(fromDate: string, toDate: string): string[] {
  const dates: string[] = [];
  for (let date = fromDate; date <= toDate; date = addIsoDays(date, 1)) {
    const weekday = isoToDate(date).getUTCDay();
    if (weekday !== 0 && weekday !== 6) dates.push(date);
  }
  return dates;
}

/** Offline estimate: weekdays in the range, or 0.5 for a half day. The server also skips holidays. */
export function estimateLeaveDays(fromDate: string, toDate: string, dayPart: DayPart): number {
  return dayPart === 'FULL' ? weekdays(fromDate, toDate).length : 0.5;
}

/** Approximate dates of each part of a queued combined leave; the last part always ends on `toDate`. */
export function estimateSegments<P extends LeavePart>(
  fromDate: string,
  toDate: string,
  parts: readonly P[],
): (P & { fromDate: string; toDate: string })[] {
  const dates = weekdays(fromDate, toDate);
  const at = (index: number) => dates[Math.min(index, dates.length - 1)] ?? toDate;
  let start = 0;
  return parts.map((part, index) => {
    const first = index === 0 ? fromDate : at(start);
    start += part.days;
    return { ...part, fromDate: first, toDate: index === parts.length - 1 ? toDate : at(start - 1) };
  });
}

/** Same order as the server: the chosen type, other paid types (most left first), then unpaid leave. */
export function suggestSplit(
  total: number,
  primaryId: string,
  balances: readonly Pick<LeaveBalance, 'leaveTypeId' | 'paid' | 'available'>[],
): { parts: LeavePart[]; shortfall: number } {
  const others = balances.filter((b) => b.leaveTypeId !== primaryId);
  const order = [
    ...balances.filter((b) => b.leaveTypeId === primaryId),
    ...others.filter((b) => b.paid).sort((a, b) => b.available - a.available),
    ...others.filter((b) => !b.paid),
  ];
  const parts: LeavePart[] = [];
  let left = total;
  for (const balance of order) {
    const take = Math.min(left, balance.paid ? Math.max(0, Math.floor(balance.available)) : Infinity);
    if (take <= 0) continue;
    parts.push({ leaveTypeId: balance.leaveTypeId, days: take });
    left -= take;
  }
  return { parts, shortfall: left };
}

/** Stand-in for GET /api/leave/requests/preview while offline, from the cached balances. */
export function estimatePreview(
  input: { leaveTypeId: string; fromDate: string; toDate: string; dayPart: DayPart },
  balances: readonly LeaveBalance[],
): LeavePreview | null {
  const primary = balances.find((b) => b.leaveTypeId === input.leaveTypeId);
  if (!primary) return null;
  const days = estimateLeaveDays(input.fromDate, input.toDate, input.dayPart);
  const covered = !primary.paid || days <= primary.available;
  return {
    days,
    available: primary.unlimited ? null : primary.available,
    covered,
    suggestion: covered || input.dayPart !== 'FULL' ? null : suggestSplit(days, input.leaveTypeId, balances),
    balances: balances.map((b) => ({
      leaveTypeId: b.leaveTypeId,
      name: b.name,
      paid: b.paid,
      available: b.unlimited ? null : b.available,
    })),
  };
}

// ── combined leave editor ────────────────────────────────────────────────────

/** `days` is the raw text of the input. */
export type PartDraft = { leaveTypeId: string; days: string };

/** The server's suggested split; without one, the chosen type's whole days plus one other type. */
export function initialParts(preview: LeavePreview, leaveTypeId: string): PartDraft[] {
  if (preview.suggestion && preview.suggestion.parts.length > 1) {
    return preview.suggestion.parts
      .slice(0, MAX_PARTS)
      .map((part) => ({ leaveTypeId: part.leaveTypeId, days: String(part.days) }));
  }
  const own = Math.max(0, Math.floor(preview.available ?? 0));
  const other = preview.balances.find((b) => b.leaveTypeId !== leaveTypeId);
  return [
    { leaveTypeId, days: String(own) },
    ...(other ? [{ leaveTypeId: other.leaveTypeId, days: String(preview.days - own) }] : []),
  ];
}

export const partsTotal = (parts: readonly PartDraft[]) => parts.reduce((sum, part) => sum + (Number(part.days) || 0), 0);

/** The API takes 2 to 5 types with at least one whole day each. */
export const partsValid = (parts: readonly PartDraft[]) =>
  parts.length >= 2 && parts.length <= MAX_PARTS && parts.every((part) => /^\d+$/.test(part.days) && Number(part.days) >= 1);

// ── leave type admin ─────────────────────────────────────────────────────────

/** Form state; numbers stay text while typing. maxCarryForward '' = no limit. */
export type TypeDraft = {
  name: string;
  code: string;
  annualQuota: string;
  paid: boolean;
  carryForward: boolean;
  maxCarryForward: string;
  allowHalfDay: boolean;
};

export const EMPTY_TYPE: TypeDraft = {
  name: '',
  code: '',
  annualQuota: '12',
  paid: true,
  carryForward: false,
  maxCarryForward: '',
  allowHalfDay: true,
};

// Decimal columns arrive as JSON strings, hence the Number() calls.
export const toDraft = (type: LeaveType): TypeDraft => ({
  name: type.name,
  code: type.code,
  annualQuota: String(Number(type.annualQuota)),
  paid: type.paid,
  carryForward: type.carryForward,
  maxCarryForward: type.maxCarryForward == null ? '' : String(Number(type.maxCarryForward)),
  allowHalfDay: type.allowHalfDay,
});

const inYear = (text: string) => text.trim() !== '' && Number(text) >= 0 && Number(text) <= 365;

export function draftError(draft: TypeDraft): string | null {
  if (!draft.name.trim() || !draft.code.trim()) return 'Give the leave type a name and a code.';
  if (!inYear(draft.annualQuota)) return 'Days per year must be a number from 0 to 365.';
  if (draft.carryForward && draft.maxCarryForward.trim() !== '') {
    if (!inYear(draft.maxCarryForward) || !Number.isInteger(Number(draft.maxCarryForward) * 2)) {
      return 'Carry forward must be 0 to 365, in half days.';
    }
  }
  return null;
}

export const toPayload = (draft: TypeDraft) => ({
  ...draft,
  name: draft.name.trim(),
  code: draft.code.trim(),
  annualQuota: Number(draft.annualQuota),
  maxCarryForward: draft.carryForward && draft.maxCarryForward.trim() !== '' ? Number(draft.maxCarryForward) : null,
});

export function typeSummary(type: LeaveType): string {
  const parts = [`${Number(type.annualQuota)} days/yr`, type.paid ? 'Paid' : 'Unpaid'];
  if (type.carryForward) {
    parts.push(
      type.maxCarryForward == null ? 'Carry forward: all' : `Carry forward: up to ${Number(type.maxCarryForward)}`,
    );
  }
  if (!type.allowHalfDay) parts.push('No half days');
  return parts.join(' · ');
}
