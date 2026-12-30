/** Year-cycle helpers, copied from the web's src/lib/year-cycle.ts; the start month is always passed in. */

export const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

const pad = (n: number) => String(n).padStart(2, '0');

/** The cycle a date falls in: with an April start, 2027-02-10 is in cycle 2026. */
export function cycleYearOf(date: string, startMonth: number): number {
  const y = Number(date.slice(0, 4));
  const m = Number(date.slice(5, 7));
  return m >= startMonth ? y : y - 1;
}

/** First and last day (ISO) of a cycle. */
export function cycleRange(year: number, startMonth: number): { from: string; to: string } {
  const last = new Date(Date.UTC(year + 1, startMonth - 1, 0)); // day 0 of the next cycle's first month
  return { from: `${year}-${pad(startMonth)}-01`, to: `${last.getUTCFullYear()}-${pad(last.getUTCMonth() + 1)}-${pad(last.getUTCDate())}` };
}

/** 'January – December', 'April – March'. */
export function cycleName(startMonth: number): string {
  return `${MONTH_NAMES[startMonth - 1]} – ${MONTH_NAMES[(startMonth + 10) % 12]}`;
}
