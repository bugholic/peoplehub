import { createContext, useContext, useEffect, useMemo, useSyncExternalStore, type ReactNode } from 'react';

import { useAuth } from '@/hooks/use-auth';
import { registerBackgroundSync } from '@/lib/sync/background';
import { syncEngine, warmupKeys, type SubmitOutcome, type SyncStatus } from '@/lib/sync/engine';
import type { MutationKind, MutationPayloads, QueuedMutation } from '@/lib/sync/mutations';

type SyncValue = {
  status: SyncStatus;
  /** Writes waiting to sync, oldest first. */
  pending: QueuedMutation[];
  /** Writes the server rejected; shown until retried or dismissed. */
  failed: QueuedMutation[];
  submit: <K extends MutationKind>(kind: K, payload: MutationPayloads[K]) => Promise<SubmitOutcome>;
  discard: (id: string) => Promise<void>;
  retry: (id: string) => Promise<void>;
  syncNow: () => Promise<void>;
};

const SyncContext = createContext<SyncValue | null>(null);

const subscribeEngine = (onChange: () => void) =>
  syncEngine.subscribe((event) => {
    if (event.type === 'outbox' || event.type === 'status' || event.type === 'identity') onChange();
  });

/**
 * Binds the sync engine to the signed-in user + organization (the SQLite `owner`), keeps it running
 * while the app is open (network/foreground triggers, retry timer), warms the cache and registers the
 * background task. Must sit above MeProvider: /api/me itself is read from the local cache.
 */
export function SyncProvider({ children }: { children: ReactNode }) {
  const { isSignedIn, userId, orgId } = useAuth();
  const owner = isSignedIn && userId && orgId ? `${userId}:${orgId}` : null;

  useEffect(() => {
    if (!owner || !userId || !orgId) {
      // Signed out or switching organization: stop syncing the previous account's queue with a session that no
      // longer belongs to it. Its rows stay in SQLite and resume when that account is active again.
      syncEngine.clearIdentity().catch(() => undefined);
      return;
    }
    let active = true;
    const previous = syncEngine.getIdentity();
    syncEngine
      .setIdentity({ owner, userId, orgId, employeeId: previous?.owner === owner ? previous.employeeId : null })
      .then(() => {
        if (!active) return;
        // Fill the cache for the core screens, then push anything queued from an earlier session.
        warmupKeys().forEach((key) => syncEngine.ensureFresh(key));
        syncEngine.syncAll({ refreshRecent: false }).catch(() => undefined);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [owner, userId, orgId]);

  useEffect(() => syncEngine.startForeground(), []);
  useEffect(() => {
    registerBackgroundSync();
  }, []);

  const status = useSyncExternalStore(subscribeEngine, syncEngine.getStatus);
  const outbox = useSyncExternalStore(subscribeEngine, syncEngine.getOutbox);

  const value = useMemo<SyncValue>(
    () => ({
      status,
      pending: outbox.filter((item) => item.status === 'pending'),
      failed: outbox.filter((item) => item.status === 'failed'),
      submit: (kind, payload) => syncEngine.submit(kind, payload),
      discard: (id) => syncEngine.discard(id),
      retry: (id) => syncEngine.retry(id),
      syncNow: () => syncEngine.syncAll(),
    }),
    [status, outbox],
  );

  return <SyncContext.Provider value={value}>{children}</SyncContext.Provider>;
}

export function useSync(): SyncValue {
  const value = useContext(SyncContext);
  if (!value) throw new Error('useSync must be used inside SyncProvider');
  return value;
}
