import * as Crypto from 'expo-crypto';
import * as Network from 'expo-network';
import { AppState, type AppStateStatus } from 'react-native';

import { OfflineError, errorMessage, type ApiRequest } from '@/lib/api';
import { setAppTimeZone } from '@/lib/dates';
import { getDb } from '@/lib/local-db';
import { drainPunches } from '@/lib/punch-drain';
import { foldPunchLog } from '@/lib/punch-overlay';
import {
  definitionOf,
  type MutationKind,
  type MutationPayloads,
  type QueuedMutation,
} from '@/lib/sync/mutations';
import { apiCall, apiCallText, isPermanentError } from '@/lib/sync/transport';
import type { AttendanceLog, AttendanceMonth } from '@/lib/types';

/**
 * Local-first sync engine (module singleton, usable outside React, e.g. from the background task).
 *
 *   screens ──read──▶ resource_cache (SQLite) ◀──pull── engine ◀──GET── API
 *   screens ──write─▶ mutation_outbox (SQLite) ──push─▶ engine ──POST + Idempotency-Key──▶ API
 *
 * Pull: `ensureFresh(key)` refetches a cached GET when it's older than its stale time; triggers are a screen
 * reading it, app foreground, network coming back, pull-to-refresh and the background task.
 * Push: pending mutations are replayed oldest first, each with `Idempotency-Key: <outbox id>` so a retry after a
 * lost response is deduped server-side. A transient failure stops the run (order is kept); a permanent 4xx marks
 * the row failed (shown to the user, never retried). On success the affected GETs are refetched and the outbox
 * row deleted in the same step, so the overlay hands over to server data without a flicker.
 */

export type Identity = { owner: string; userId: string; orgId: string; employeeId: string | null };

export type SyncEvent =
  | { type: 'resource'; key: string }
  | { type: 'outbox' }
  | { type: 'status' }
  | { type: 'identity' }
  /** App foregrounded or network back: mounted queries should check freshness. */
  | { type: 'wake' };

export type CachedResource = { data: unknown; fetchedAt: number };

export type SubmitOutcome =
  | { status: 'synced'; mutation: QueuedMutation }
  | { status: 'queued'; mutation: QueuedMutation }
  | { status: 'failed'; mutation: QueuedMutation; error: string };

export type SyncStatus = {
  /** expo-network's view; null until the first reading. */
  online: boolean | null;
  syncing: boolean;
  lastSyncedAt: number | null;
  lastError: string | null;
};

const DEFAULT_STALE_MS = 30_000;
const REQUEST_TIMEOUT_MS = 10_000;
const RETRY_INTERVAL_MS = 30_000;
/** Resources read within this window are refreshed by `syncAll` (foreground resume, background task). */
const RECENT_READ_MS = 3 * 24 * 60 * 60 * 1000;
const MAX_BACKGROUND_REFRESH = 15;
/** Cache rows nobody read for this long are dropped. */
const CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const IDENTITY_META_KEY = 'identity';

/** Read on sign-in and refreshed in the background so the core screens open offline. */
export function warmupKeys(now = new Date()): string[] {
  const year = now.getFullYear();
  const month = `${year}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  return [
    '/api/me',
    `/api/attendance?month=${month}`,
    // No year: the server answers for the organization's current year cycle (Jan-Dec, Apr-Mar, ...).
    '/api/leave/balances',
    '/api/leave/types',
    '/api/leave/requests?scope=mine',
    '/api/holidays',
    '/api/locations',
    '/api/attendance/regularizations?scope=mine',
    '/api/attendance/remote-requests?scope=mine',
    '/api/org-chart',
    '/api/notifications?limit=50',
    '/api/policies',
  ];
}

/**
 * What an online write under `path` can change: its own collection (`/api/holidays/x` → `/api/holidays`),
 * plus the lookups, the signed-in profile and the org chart, which aggregate employees and structure.
 */
function defaultInvalidations(path: string): string[] {
  const root = path.split('?')[0].split('/').slice(0, 3).join('/');
  return [root, '/api/lookups', '/api/me', '/api/org-chart'];
}

type MutationRow = {
  id: string;
  kind: MutationKind;
  payload: string;
  status: 'pending' | 'failed';
  attempts: number;
  last_error: string | null;
  created_at: number;
};

const fromRow = (row: MutationRow): QueuedMutation => ({
  id: row.id,
  kind: row.kind,
  payload: JSON.parse(row.payload),
  status: row.status,
  attempts: row.attempts,
  lastError: row.last_error,
  createdAt: row.created_at,
});

function withTimeout<T>(run: (signal: AbortSignal) => Promise<T>, ms = REQUEST_TIMEOUT_MS): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  return run(controller.signal).finally(() => clearTimeout(timer));
}

class SyncEngine {
  private identity: Identity | null = null;
  private outbox: QueuedMutation[] = [];
  private status: SyncStatus = { online: null, syncing: false, lastSyncedAt: null, lastError: null };
  private listeners = new Set<(event: SyncEvent) => void>();
  private inflight = new Map<string, Promise<unknown>>();
  private errors = new Map<string, unknown>();
  private pushRunning: Promise<void> | null = null;
  private pushQueued: Promise<void> | null = null;
  private punchRunning: Promise<void> | null = null;
  private punchQueued: Promise<void> | null = null;
  private stopForeground: (() => void) | null = null;
  private onPunchSynced: ((log: AttendanceLog) => void) | null = null;

  // ── subscriptions ──────────────────────────────────────────────────────────

  subscribe(listener: (event: SyncEvent) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(event: SyncEvent) {
    this.listeners.forEach((listener) => listener(event));
  }

  private setStatus(patch: Partial<SyncStatus>) {
    this.status = { ...this.status, ...patch };
    this.emit({ type: 'status' });
  }

  getStatus = (): SyncStatus => this.status;
  getOutbox = (): QueuedMutation[] => this.outbox;
  getIdentity = (): Identity | null => this.identity;
  getOwner = (): string | null => this.identity?.owner ?? null;

  /** The last pull error for `key` (shown only when there's nothing cached). */
  errorFor(key: string): unknown {
    return this.errors.get(key) ?? null;
  }

  // ── identity ───────────────────────────────────────────────────────────────

  /** Called by SyncProvider (signed-in user + org) and MeProvider (employee id once /api/me is known). */
  async setIdentity(next: Identity | null): Promise<void> {
    const same =
      next?.owner === this.identity?.owner && (next?.employeeId ?? null) === (this.identity?.employeeId ?? null);
    if (same) return;
    const ownerChanged = next?.owner !== this.identity?.owner;
    this.identity = next;
    if (ownerChanged) {
      this.errors.clear();
      this.outbox = [];
    }
    const db = await getDb();
    if (next) {
      await db.runAsync(
        'INSERT OR REPLACE INTO sync_meta (key, value) VALUES (?, ?)',
        IDENTITY_META_KEY,
        JSON.stringify(next),
      );
    }
    if (ownerChanged) await this.loadOutbox();
    this.emit({ type: 'identity' });
  }

  /** For the background task, where no React tree has set the identity. */
  async restoreIdentity(): Promise<Identity | null> {
    if (this.identity) return this.identity;
    const db = await getDb();
    const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM sync_meta WHERE key = ?', IDENTITY_META_KEY);
    if (!row) return null;
    this.identity = JSON.parse(row.value) as Identity;
    await this.loadOutbox();
    return this.identity;
  }

  /** Sign-out: forget who's signed in. Cached data stays owner-scoped; `clearOwnerData` wipes it. */
  async clearIdentity(): Promise<void> {
    this.identity = null;
    this.outbox = [];
    this.errors.clear();
    const db = await getDb();
    await db.runAsync('DELETE FROM sync_meta WHERE key = ?', IDENTITY_META_KEY);
    this.emit({ type: 'identity' });
    this.emit({ type: 'outbox' });
  }

  /** Deletes this owner's cached server data (not their unsynced writes). */
  async clearOwnerData(owner: string): Promise<void> {
    const db = await getDb();
    await db.runAsync('DELETE FROM resource_cache WHERE owner = ?', owner);
  }

  setPunchListener(listener: ((log: AttendanceLog) => void) | null) {
    this.onPunchSynced = listener;
  }

  // ── resources (pull) ───────────────────────────────────────────────────────

  async readResource(key: string): Promise<CachedResource | null> {
    const owner = this.getOwner();
    if (!owner) return null;
    const db = await getDb();
    const row = await db.getFirstAsync<{ data: string; fetched_at: number }>(
      'SELECT data, fetched_at FROM resource_cache WHERE owner = ? AND key = ?',
      owner,
      key,
    );
    if (!row) return null;
    db.runAsync('UPDATE resource_cache SET read_at = ? WHERE owner = ? AND key = ?', Date.now(), owner, key).catch(
      () => undefined,
    );
    const data = JSON.parse(row.data);
    if (key === '/api/me') setAppTimeZone((data as { timeZone?: string } | null)?.timeZone);
    return { data, fetchedAt: row.fetched_at };
  }

  private async writeResource(owner: string, key: string, data: unknown): Promise<void> {
    const db = await getDb();
    const now = Date.now();
    await db.runAsync(
      `INSERT INTO resource_cache (owner, key, data, fetched_at, read_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (owner, key) DO UPDATE SET data = excluded.data, fetched_at = excluded.fetched_at`,
      owner,
      key,
      JSON.stringify(data),
      now,
      now,
    );
  }

  /** GET `key` from the API into the cache. Concurrent calls for one key share a request. */
  fetchResource(key: string, options: { silent?: boolean } = {}): Promise<unknown> {
    const owner = this.getOwner();
    if (!owner) return Promise.resolve(null);
    const dedupeKey = `${owner}|${key}`;
    const existing = this.inflight.get(dedupeKey);
    if (existing) return existing;

    const run = withTimeout((signal) => apiCall<unknown>(key, { signal }))
      .then(async (data) => {
        // Signed out or switched org while the request was in flight: don't write into the new owner's cache.
        if (this.getOwner() !== owner) return data;
        await this.writeResource(owner, key, data);
        this.errors.delete(key);
        if (!options.silent) this.emit({ type: 'resource', key });
        return data;
      })
      .catch((err) => {
        this.errors.set(key, err);
        if (!options.silent) this.emit({ type: 'resource', key });
        throw err;
      })
      .finally(() => {
        this.inflight.delete(dedupeKey);
      });
    this.inflight.set(dedupeKey, run);
    return run;
  }

  isFetching(key: string): boolean {
    const owner = this.getOwner();
    return owner ? this.inflight.has(`${owner}|${key}`) : false;
  }

  /** Refetch `key` if it's missing or older than `staleMs`. Never throws (errors land in `errorFor`). */
  async ensureFresh(key: string, staleMs = DEFAULT_STALE_MS): Promise<void> {
    const cached = await this.readResource(key);
    if (cached && Date.now() - cached.fetchedAt < staleMs) return;
    if (this.status.online === false && cached) return;
    await this.fetchResource(key).catch(() => undefined);
  }

  /** Local edit of a cached resource (e.g. folding a synced punch into the month). */
  async patchResource<T>(key: string, updater: (current: T | null) => T | null): Promise<void> {
    const owner = this.getOwner();
    if (!owner) return;
    const cached = await this.readResource(key);
    const next = updater((cached?.data as T) ?? null);
    if (next == null) return;
    const db = await getDb();
    await db.runAsync(
      `INSERT INTO resource_cache (owner, key, data, fetched_at, read_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (owner, key) DO UPDATE SET data = excluded.data`,
      owner,
      key,
      JSON.stringify(next),
      cached?.fetchedAt ?? 0,
      Date.now(),
    );
    this.emit({ type: 'resource', key });
  }

  /** Cached keys (for this owner) starting with any of `prefixes`. */
  private async cachedKeys(prefixes: string[]): Promise<string[]> {
    const owner = this.getOwner();
    if (!owner || prefixes.length === 0) return [];
    const db = await getDb();
    const rows = await db.getAllAsync<{ key: string }>('SELECT key FROM resource_cache WHERE owner = ?', owner);
    return rows.map((row) => row.key).filter((key) => prefixes.some((prefix) => key.startsWith(prefix)));
  }

  /** Refetch every cached GET under `prefixes` (after an online admin write, or a synced mutation). */
  async invalidate(prefixes: string[], options: { silent?: boolean } = {}): Promise<string[]> {
    const keys = await this.cachedKeys(prefixes);
    await Promise.allSettled(keys.map((key) => this.fetchResource(key, options)));
    return keys;
  }

  // ── outbox (push) ──────────────────────────────────────────────────────────

  private async loadOutbox(): Promise<void> {
    const owner = this.getOwner();
    if (!owner) {
      this.outbox = [];
    } else {
      const db = await getDb();
      const rows = await db.getAllAsync<MutationRow>(
        'SELECT * FROM mutation_outbox WHERE owner = ? ORDER BY created_at ASC, rowid ASC',
        owner,
      );
      this.outbox = rows.map(fromRow);
    }
    this.emit({ type: 'outbox' });
  }

  async enqueue<K extends MutationKind>(kind: K, payload: MutationPayloads[K]): Promise<QueuedMutation<K>> {
    const owner = this.getOwner();
    if (!owner) throw new Error('You are not signed in to an organization');
    const mutation: QueuedMutation<K> = {
      id: Crypto.randomUUID(),
      kind,
      payload,
      status: 'pending',
      attempts: 0,
      lastError: null,
      createdAt: Date.now(),
    };
    const db = await getDb();
    await db.runAsync(
      'INSERT INTO mutation_outbox (id, owner, kind, payload, status, attempts, created_at) VALUES (?, ?, ?, ?, ?, 0, ?)',
      mutation.id,
      owner,
      kind,
      JSON.stringify(payload),
      'pending',
      mutation.createdAt,
    );
    await this.loadOutbox();
    return mutation;
  }

  /**
   * Queue a write and try to send it right away. Online, the caller gets the server's verdict (synced or a
   * validation error) just like a direct API call; offline it's `queued` and shows up optimistically.
   */
  async submit<K extends MutationKind>(kind: K, payload: MutationPayloads[K]): Promise<SubmitOutcome> {
    const mutation = await this.enqueue(kind, payload);
    await this.push().catch(() => undefined);
    const row = this.outbox.find((item) => item.id === mutation.id);
    if (!row) return { status: 'synced', mutation };
    if (row.status === 'failed') {
      return { status: 'failed', mutation: row, error: row.lastError ?? 'The server rejected this change' };
    }
    return { status: 'queued', mutation: row };
  }

  /** Drop a queued or failed write (its overlay disappears with it). */
  async discard(id: string): Promise<void> {
    const db = await getDb();
    await db.runAsync('DELETE FROM mutation_outbox WHERE id = ?', id);
    await this.loadOutbox();
  }

  /** Put a failed write back in the queue (after the user fixed the cause, e.g. a balance adjustment). */
  async retry(id: string): Promise<void> {
    const db = await getDb();
    await db.runAsync(`UPDATE mutation_outbox SET status = 'pending', last_error = NULL WHERE id = ?`, id);
    await this.loadOutbox();
    this.push().catch(() => undefined);
  }

  /** Single-flight: one drain at a time; callers during a run share one follow-up run. */
  push(): Promise<void> {
    const start = () => {
      const current = this.drainOutbox().finally(() => {
        this.pushRunning = null;
      });
      this.pushRunning = current;
      return current;
    };
    if (!this.pushRunning) return start();
    if (!this.pushQueued) {
      this.pushQueued = this.pushRunning.then(() => {
        this.pushQueued = null;
        return start();
      });
    }
    return this.pushQueued;
  }

  private async drainOutbox(): Promise<void> {
    const owner = this.getOwner();
    if (!owner) return;
    const db = await getDb();
    const batch = this.outbox.filter((item) => item.status === 'pending');
    for (const mutation of batch) {
      if (this.getOwner() !== owner) return;
      const definition = definitionOf(mutation.kind);
      const req = definition.request(mutation.payload as never);
      try {
        await withTimeout((signal) =>
          apiCall(req.path, {
            method: req.method,
            body: req.body,
            signal,
            headers: { 'Idempotency-Key': mutation.id },
          }),
        );
      } catch (err) {
        if (isPermanentError(err)) {
          await db.runAsync(
            `UPDATE mutation_outbox SET status = 'failed', attempts = attempts + 1, last_error = ? WHERE id = ?`,
            errorMessage(err),
            mutation.id,
          );
          await this.loadOutbox();
          continue;
        }
        await db.runAsync(
          'UPDATE mutation_outbox SET attempts = attempts + 1, last_error = ? WHERE id = ?',
          errorMessage(err),
          mutation.id,
        );
        await this.loadOutbox();
        this.setStatus({ lastError: errorMessage(err) });
        return;
      }

      // Accepted: pull the server's version of everything it touched, then drop the overlay, then repaint once.
      const keys = await this.invalidate(definition.invalidates, { silent: true });
      await db.runAsync('DELETE FROM mutation_outbox WHERE id = ?', mutation.id);
      await this.loadOutbox();
      keys.forEach((key) => this.emit({ type: 'resource', key }));
      this.setStatus({ lastSyncedAt: Date.now(), lastError: null });
    }
  }

  // ── punches (separate outbox, see punch-outbox.ts) ─────────────────────────

  /**
   * Writes an accepted punch into the cached month, so the cache is right whichever screen is open (or none, in the
   * background task). Never throws: the server already has the punch, a failure here must not look like a retry.
   */
  private async foldPunch(log: AttendanceLog): Promise<void> {
    try {
      await this.patchResource<AttendanceMonth>(`/api/attendance?month=${log.date.slice(0, 7)}`, (current) =>
        foldPunchLog(current, log),
      );
    } catch {
      // The next refresh of the month brings the same data.
    }
  }

  /** Single-flight like `push()`, shared by PunchSyncProvider, `syncAll` and the background task. */
  drainPunchOutbox(): Promise<void> {
    const start = () => {
      const identity = this.identity;
      const current = (
        identity?.employeeId
          ? drainPunches(apiCall, identity.employeeId, identity.orgId, async (log) => {
              await this.foldPunch(log);
              this.onPunchSynced?.(log);
            })
          : Promise.resolve()
      ).finally(() => {
        this.punchRunning = null;
      });
      this.punchRunning = current;
      return current;
    };
    if (!this.punchRunning) return start();
    if (!this.punchQueued) {
      this.punchQueued = this.punchRunning.then(() => {
        this.punchQueued = null;
        return start();
      });
    }
    return this.punchQueued;
  }

  // ── whole sync ─────────────────────────────────────────────────────────────

  /**
   * Push queued writes (mutations and punches), then refresh recently read data. Used on foreground resume,
   * network regained and by the background task.
   */
  async syncAll(options: { refreshRecent?: boolean } = {}): Promise<void> {
    if (!this.identity) return;
    this.setStatus({ syncing: true });
    try {
      await this.push();
      await this.drainPunchOutbox();
      if (options.refreshRecent !== false) await this.refreshRecent();
      await this.pruneCache();
      this.setStatus({ lastSyncedAt: Date.now() });
    } catch (err) {
      this.setStatus({ lastError: errorMessage(err) });
    } finally {
      this.setStatus({ syncing: false });
    }
  }

  private async refreshRecent(): Promise<void> {
    const owner = this.getOwner();
    if (!owner) return;
    const db = await getDb();
    const rows = await db.getAllAsync<{ key: string }>(
      'SELECT key FROM resource_cache WHERE owner = ? AND read_at > ? ORDER BY read_at DESC LIMIT ?',
      owner,
      Date.now() - RECENT_READ_MS,
      MAX_BACKGROUND_REFRESH,
    );
    const keys = new Set([...warmupKeys(), ...rows.map((row) => row.key)]);
    await Promise.allSettled([...keys].map((key) => this.ensureFresh(key)));
  }

  private async pruneCache(): Promise<void> {
    const db = await getDb();
    await db.runAsync('DELETE FROM resource_cache WHERE read_at < ?', Date.now() - CACHE_TTL_MS);
  }

  // ── online-only actions ────────────────────────────────────────────────────

  /**
   * Admin setup, uploads and exports aren't queued: they need the server's answer (new ids, validation,
   * files). Fails fast with OfflineError when the phone is offline; afterwards refetch `invalidates`.
   */
  async online<T>(path: string, init: Omit<ApiRequest, 'token'> & { invalidates?: string[] } = {}): Promise<T> {
    if (this.status.online === false) throw new OfflineError();
    const { invalidates, ...rest } = init;
    const result = await apiCall<T>(path, rest);
    const method = rest.method ?? 'GET';
    const prefixes = invalidates ?? (method === 'GET' ? [] : defaultInvalidations(path));
    // Refresh in the background: the caller already has the server's answer.
    if (prefixes.length) this.invalidate(prefixes).catch(() => undefined);
    return result;
  }

  async onlineText(path: string, init: Omit<ApiRequest, 'token'> = {}): Promise<string> {
    if (this.status.online === false) throw new OfflineError();
    return apiCallText(path, init);
  }

  // ── foreground triggers ────────────────────────────────────────────────────

  /** Network + AppState listeners and the retry timer, while the app UI is mounted. Idempotent. */
  startForeground(): () => void {
    if (this.stopForeground) return this.stopForeground;

    const applyNetwork = (state: Network.NetworkState) => {
      const online = Boolean(state.isConnected) && state.isInternetReachable !== false;
      const wasOffline = this.status.online === false;
      if (online !== this.status.online) this.setStatus({ online });
      if (online && wasOffline) {
        this.emit({ type: 'wake' });
        this.syncAll({ refreshRecent: false }).catch(() => undefined);
      }
    };
    Network.getNetworkStateAsync().then(applyNetwork, () => undefined);
    const networkSub = Network.addNetworkStateListener(applyNetwork);

    const appStateSub = AppState.addEventListener('change', (next: AppStateStatus) => {
      if (next !== 'active') return;
      this.emit({ type: 'wake' });
      this.syncAll({ refreshRecent: false }).catch(() => undefined);
    });

    const timer = setInterval(() => {
      if (AppState.currentState !== 'active') return;
      if (this.outbox.some((item) => item.status === 'pending')) this.push().catch(() => undefined);
    }, RETRY_INTERVAL_MS);

    this.stopForeground = () => {
      networkSub.remove();
      appStateSub.remove();
      clearInterval(timer);
      this.stopForeground = null;
    };
    return this.stopForeground;
  }
}

export const syncEngine = new SyncEngine();

