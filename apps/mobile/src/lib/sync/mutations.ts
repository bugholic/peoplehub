import { estimateSegments } from '@/lib/leave';
import type { LeaveBalances, LeaveRequest, Regularization, RemoteRequest } from '@/lib/types';

/**
 * Self-service writes that work offline. Each queued row in `mutation_outbox` is one of these kinds; the
 * definition says how to replay it (`request`), which cached GETs to refetch once the server accepted it
 * (`invalidates`, path prefixes) and how to show it on top of cached server data until then (`overlay`).
 *
 * Overlays are pure functions of (cached server data, pending mutation), applied at read time in
 * `useLocalQuery`. Nothing is written into the cache optimistically, so a rejected or discarded mutation
 * simply stops being applied: there's no rollback step.
 *
 * Admin setup (employees, structure, holidays, locations, organization, uploads) is intentionally not here:
 * it's online-only through `engine.online()`.
 */

type Person = { id: string; name: string; empCode: string };

export type MutationPayloads = {
  'leave.apply': {
    leaveTypeId: string;
    fromDate: string;
    toDate: string;
    dayPart: 'FULL' | 'FIRST_HALF' | 'SECOND_HALF';
    reason: string;
    /** Display-only, for the optimistic row. */
    leaveType: { id: string; name: string; code: string };
    employee: Person;
    /** Client-side estimate (weekdays); the server's own count replaces it after sync. */
    days: number;
  };
  /** One application over several leave types (POST with `parts`); the server decides it as a whole. */
  'leave.applyCombined': {
    fromDate: string;
    toDate: string;
    reason: string;
    /** `leaveType` is display-only, for the optimistic rows. */
    parts: { leaveTypeId: string; days: number; leaveType: { id: string; name: string; code: string } }[];
    employee: Person;
  };
  /** The optional fields are missing on rows queued by older app versions. */
  'leave.cancel': {
    id: string;
    days: number;
    previousStatus: LeaveRequest['status'];
    leaveTypeId: string;
    /** Every part of a combined leave, for the balances; `id` is any one of them. */
    parts?: { leaveTypeId: string; days: number; status: LeaveRequest['status'] }[];
    employeeId?: string;
    fromDate?: string;
  };
  'leave.decide': { id: string; approve: boolean };
  'regularization.request': { date: string; checkIn: string; checkOut: string; reason: string; employee: Person };
  'regularization.decide': { id: string; approve: boolean };
  'remote.decide': { id: string; approve: boolean };
};

export type MutationKind = keyof MutationPayloads;

export type QueuedMutation<K extends MutationKind = MutationKind> = {
  id: string;
  kind: K;
  payload: MutationPayloads[K];
  status: 'pending' | 'failed';
  attempts: number;
  lastError: string | null;
  createdAt: number;
};

type HttpRequest = { method: 'POST' | 'PATCH' | 'PUT' | 'DELETE'; path: string; body?: unknown };

type Definition<K extends MutationKind> = {
  label: (payload: MutationPayloads[K]) => string;
  request: (payload: MutationPayloads[K]) => HttpRequest;
  invalidates: string[];
  overlay?: (key: string, data: unknown, mutation: QueuedMutation<K>) => unknown;
};

/** `/api/leave/requests?scope=mine` → { path: '/api/leave/requests', params } */
function parseKey(key: string) {
  const [path, query = ''] = key.split('?');
  const params = new Map<string, string>();
  for (const part of query.split('&')) {
    if (!part) continue;
    const [k, v = ''] = part.split('=');
    params.set(decodeURIComponent(k), decodeURIComponent(v));
  }
  return { path, params };
}

/** Optimistic rows carry this id until the server's own row replaces them. */
export const localId = (mutationId: string) => `local:${mutationId}`;
export const isLocalId = (id: string) => id.startsWith('local:');
/** Also accepts the ids of a combined leave's parts, `local:<mutation id>:<part>`. */
export const mutationIdOf = (id: string) => id.split(':')[1];

type Items<T> = { items: T[] };
const isItems = <T,>(data: unknown): data is Items<T> =>
  Boolean(data && typeof data === 'object' && Array.isArray((data as Items<T>).items));
const isBalances = (data: unknown): data is LeaveBalances =>
  Boolean(data && typeof data === 'object' && Array.isArray((data as LeaveBalances).balances));

function adjustBalance(
  data: LeaveBalances,
  leaveTypeId: string,
  delta: number,
  field: 'pending' | 'used' = 'pending',
): LeaveBalances {
  return {
    ...data,
    balances: data.balances.map((balance) =>
      balance.leaveTypeId === leaveTypeId
        ? {
            ...balance,
            [field]: Math.max(0, balance[field] + delta),
            available: balance.paid ? balance.available - delta : balance.available,
          }
        : balance,
    ),
  };
}

/** False for a colleague's balances, or a year cycle the leave doesn't start in. */
function balancesCover(data: LeaveBalances, employeeId?: string, fromDate?: string): boolean {
  if (employeeId && data.employeeId && data.employeeId !== employeeId) return false;
  const { cycle } = data as LeaveBalances & { cycle?: { from?: string; to?: string } };
  if (!fromDate || !cycle?.from || !cycle.to) return true;
  return fromDate >= cycle.from && fromDate <= cycle.to;
}

function decideOverlay<T extends { id: string; status: string; groupId?: string | null }>(
  listPath: string,
  key: string,
  data: unknown,
  payload: { id: string; approve: boolean },
): unknown {
  const { path, params } = parseKey(key);
  if (path !== listPath || !isItems<T>(data)) return data;
  // Deciding one part of a combined leave decides every pending part.
  const groupId = data.items.find((item) => item.id === payload.id)?.groupId;
  const decided = (item: T) =>
    item.id === payload.id || Boolean(groupId && item.groupId === groupId && item.status === 'PENDING');
  // A "pending only" list drops the decided item; other lists show its new status.
  if (params.get('status') === 'PENDING') {
    return { ...data, items: data.items.filter((item) => !decided(item)) };
  }
  const status = payload.approve ? 'APPROVED' : 'REJECTED';
  return { ...data, items: data.items.map((item) => (decided(item) ? { ...item, status } : item)) };
}

const definitions: { [K in MutationKind]: Definition<K> } = {
  'leave.apply': {
    label: (p) => `Leave request: ${p.leaveType.name}, ${p.fromDate}${p.toDate !== p.fromDate ? ` to ${p.toDate}` : ''}`,
    request: (p) => ({
      method: 'POST',
      path: '/api/leave/requests',
      body: { leaveTypeId: p.leaveTypeId, fromDate: p.fromDate, toDate: p.toDate, dayPart: p.dayPart, reason: p.reason },
    }),
    invalidates: ['/api/leave/requests', '/api/leave/balances', '/api/attendance?'],
    overlay: (key, data, m) => {
      const { path, params } = parseKey(key);
      const p = m.payload;
      if (path === '/api/leave/balances' && isBalances(data)) {
        return balancesCover(data, p.employee.id, p.fromDate) ? adjustBalance(data, p.leaveTypeId, p.days) : data;
      }
      if (path !== '/api/leave/requests' || params.get('scope') !== 'mine' || !isItems<LeaveRequest>(data)) return data;
      const row: LeaveRequest = {
        id: localId(m.id),
        employee: p.employee,
        leaveType: p.leaveType,
        fromDate: p.fromDate,
        toDate: p.toDate,
        dayPart: p.dayPart,
        days: p.days,
        groupId: null,
        reason: p.reason,
        status: 'PENDING',
        approver: null,
        decisionNote: null,
        decidedAt: null,
        createdAt: new Date(m.createdAt).toISOString(),
      };
      return { ...data, items: [row, ...data.items] };
    },
  },
  'leave.applyCombined': {
    label: (p) => `Combined leave: ${p.parts.map((part) => part.leaveType.name).join(' + ')}, ${p.fromDate} to ${p.toDate}`,
    request: (p) => ({
      method: 'POST',
      path: '/api/leave/requests',
      body: {
        fromDate: p.fromDate,
        toDate: p.toDate,
        reason: p.reason,
        parts: p.parts.map(({ leaveTypeId, days }) => ({ leaveTypeId, days })),
      },
    }),
    invalidates: ['/api/leave/requests', '/api/leave/balances', '/api/attendance?'],
    overlay: (key, data, m) => {
      const { path, params } = parseKey(key);
      const p = m.payload;
      if (path === '/api/leave/balances' && isBalances(data)) {
        if (!balancesCover(data, p.employee.id, p.fromDate)) return data;
        return p.parts.reduce((next, part) => adjustBalance(next, part.leaveTypeId, part.days), data);
      }
      if (path !== '/api/leave/requests' || params.get('scope') !== 'mine' || !isItems<LeaveRequest>(data)) return data;
      const rows = estimateSegments(p.fromDate, p.toDate, p.parts).map(
        (part, index): LeaveRequest => ({
          id: `${localId(m.id)}:${index}`,
          employee: p.employee,
          leaveType: part.leaveType,
          fromDate: part.fromDate,
          toDate: part.toDate,
          dayPart: 'FULL',
          days: part.days,
          groupId: localId(m.id),
          reason: p.reason,
          status: 'PENDING',
          approver: null,
          decisionNote: null,
          decidedAt: null,
          createdAt: new Date(m.createdAt).toISOString(),
        }),
      );
      return { ...data, items: [...rows, ...data.items] };
    },
  },
  'leave.cancel': {
    label: () => 'Cancel leave request',
    request: (p) => ({ method: 'POST', path: `/api/leave/requests/${p.id}/cancel` }),
    invalidates: ['/api/leave/requests', '/api/leave/balances', '/api/attendance?'],
    overlay: (key, data, m) => {
      const { path, params } = parseKey(key);
      const p = m.payload;
      if (path === '/api/leave/balances' && isBalances(data)) {
        if (!balancesCover(data, p.employeeId, p.fromDate)) return data;
        const parts = p.parts ?? [{ leaveTypeId: p.leaveTypeId, days: p.days, status: p.previousStatus }];
        // Pending days are only reserved; approved ones were already deducted as used.
        return parts.reduce((next, part) => {
          if (part.status !== 'PENDING' && part.status !== 'APPROVED') return next;
          return adjustBalance(next, part.leaveTypeId, -part.days, part.status === 'PENDING' ? 'pending' : 'used');
        }, data);
      }
      if (path !== '/api/leave/requests' || !isItems<LeaveRequest>(data)) return data;
      const groupId = data.items.find((item) => item.id === p.id)?.groupId;
      const cancelled = (item: LeaveRequest) =>
        item.id === p.id ||
        Boolean(groupId && item.groupId === groupId && (item.status === 'PENDING' || item.status === 'APPROVED'));
      // A list of one status (approvals) no longer holds it; the others show it as cancelled.
      const only = params.get('status');
      if (only && only !== 'CANCELLED') return { ...data, items: data.items.filter((item) => !cancelled(item)) };
      return { ...data, items: data.items.map((item) => (cancelled(item) ? { ...item, status: 'CANCELLED' } : item)) };
    },
  },
  'leave.decide': {
    label: (p) => (p.approve ? 'Approve leave' : 'Reject leave'),
    request: (p) => ({ method: 'POST', path: `/api/leave/requests/${p.id}/${p.approve ? 'approve' : 'reject'}`, body: {} }),
    invalidates: ['/api/leave/requests'],
    overlay: (key, data, m) => decideOverlay<LeaveRequest>('/api/leave/requests', key, data, m.payload),
  },
  'regularization.request': {
    label: (p) => `Attendance correction for ${p.date}`,
    request: (p) => ({
      method: 'POST',
      path: '/api/attendance/regularizations',
      body: { date: p.date, checkIn: p.checkIn, checkOut: p.checkOut, reason: p.reason },
    }),
    invalidates: ['/api/attendance/regularizations', '/api/attendance?'],
    overlay: (key, data, m) => {
      const { path, params } = parseKey(key);
      if (path !== '/api/attendance/regularizations' || params.get('scope') !== 'mine') return data;
      if (!isItems<Regularization>(data)) return data;
      const p = m.payload;
      const row: Regularization = {
        id: localId(m.id),
        employee: p.employee,
        date: p.date,
        checkIn: p.checkIn,
        checkOut: p.checkOut,
        reason: p.reason,
        status: 'PENDING',
        approver: null,
        decisionNote: null,
        decidedAt: null,
        createdAt: new Date(m.createdAt).toISOString(),
      };
      return { ...data, items: [row, ...data.items] };
    },
  },
  'regularization.decide': {
    label: (p) => (p.approve ? 'Approve attendance correction' : 'Reject attendance correction'),
    request: (p) => ({
      method: 'POST',
      path: `/api/attendance/regularizations/${p.id}/${p.approve ? 'approve' : 'reject'}`,
      body: {},
    }),
    invalidates: ['/api/attendance/regularizations', '/api/attendance/report'],
    overlay: (key, data, m) => decideOverlay<Regularization>('/api/attendance/regularizations', key, data, m.payload),
  },
  'remote.decide': {
    label: (p) => (p.approve ? 'Approve remote work' : 'Reject remote work'),
    request: (p) => ({
      method: 'POST',
      path: `/api/attendance/remote-requests/${p.id}/${p.approve ? 'approve' : 'reject'}`,
      body: {},
    }),
    invalidates: ['/api/attendance/remote-requests', '/api/attendance/report'],
    overlay: (key, data, m) => decideOverlay<RemoteRequest>('/api/attendance/remote-requests', key, data, m.payload),
  },
};

export function definitionOf<K extends MutationKind>(kind: K): Definition<K> {
  return definitions[kind] as Definition<K>;
}

export function describeMutation(mutation: QueuedMutation): string {
  return definitionOf(mutation.kind).label(mutation.payload as never);
}

/** Cached server data for `key` with every pending mutation applied, oldest first. Failed ones are skipped. */
export function applyOverlays(key: string, data: unknown, mutations: readonly QueuedMutation[]): unknown {
  if (data == null) return data;
  let next: unknown = data;
  for (const mutation of mutations) {
    if (mutation.status !== 'pending') continue;
    const overlay = definitionOf(mutation.kind).overlay as
      | ((key: string, data: unknown, mutation: QueuedMutation) => unknown)
      | undefined;
    if (overlay) next = overlay(key, next, mutation);
  }
  return next;
}
