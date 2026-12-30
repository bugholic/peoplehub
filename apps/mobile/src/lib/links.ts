import type { Href } from 'expo-router';

/** Web tab names (`?tab=`) to this app's tab values; keep in step with the attendance and leave screens. */
const ATTENDANCE_TABS: Record<string, string> = {
  'My attendance': 'mine',
  Regularizations: 'regularize',
  'Remote work': 'remote',
  'Team report': 'report',
};
const LEAVE_TABS: Record<string, string> = { Apply: 'mine', 'My requests': 'mine', Approvals: 'approvals' };

/** Where a notification's web `link` opens in the app; null when there's no matching screen. */
export function appRoute(link: string | null): Href | null {
  if (!link) return null;
  const [path, query = ''] = link.split('?');
  const params = new URLSearchParams(query);
  const tab = params.get('tab') ?? '';
  const missing = params.get('missing');

  if (path === '/attendance') {
    if (missing) return { pathname: '/attendance/regularize', params: { date: missing } };
    return { pathname: '/attendance', params: { tab: ATTENDANCE_TABS[tab] ?? 'mine' } };
  }
  if (path === '/leave') return { pathname: '/leave', params: { tab: LEAVE_TABS[tab] ?? 'mine' } };
  const employee = /^\/employees\/([^/]+)$/.exec(path);
  if (employee && employee[1] !== 'new') return { pathname: '/employee/[id]', params: { id: employee[1] } };
  if (path === '/employees') return '/people';
  if (path === '/org-chart') return '/org-chart';
  if (path === '/dashboard') return '/';
  return null;
}
