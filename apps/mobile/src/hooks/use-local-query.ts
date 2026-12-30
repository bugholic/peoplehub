import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';

import type { AsyncState } from '@/hooks/use-async';
import { syncEngine, type CachedResource } from '@/lib/sync/engine';
import { applyOverlays } from '@/lib/sync/mutations';

export type LocalQuery<T> = AsyncState<T> & {
  /** When the cached copy was fetched from the server (ms epoch); null if nothing is cached yet. */
  fetchedAt: number | null;
  /** The last refresh failed but cached data is being shown. */
  stale: boolean;
};

const subscribeOutbox = (onChange: () => void) =>
  syncEngine.subscribe((event) => {
    if (event.type === 'outbox') onChange();
  });
const subscribeOwner = (onChange: () => void) =>
  syncEngine.subscribe((event) => {
    if (event.type === 'identity') onChange();
  });

/**
 * Reads a GET resource from the phone's SQLite cache, never from the network. The sync engine refreshes it in
 * the background (when stale, on foreground / reconnect, pull-to-refresh) and this hook re-reads the row when
 * the engine says it changed. Pending offline writes are applied on top (see `lib/sync/mutations.ts`).
 *
 * Same shape as `useAsync`, so screens swap `useAsync(signal => api(path))` for `useLocalQuery(path)`.
 * `error` is only set when there's nothing cached to show.
 */
export function useLocalQuery<T>(
  key: string | null,
  options: { enabled?: boolean; staleMs?: number } = {},
): LocalQuery<T> {
  const enabled = (options.enabled ?? true) && Boolean(key);
  const staleMs = options.staleMs;
  const owner = useSyncExternalStore(subscribeOwner, syncEngine.getOwner);
  const outbox = useSyncExternalStore(subscribeOutbox, syncEngine.getOutbox);

  const [cached, setCached] = useState<{ id: string; value: CachedResource | null } | null>(null);
  const [fetching, setFetching] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const id = `${owner}|${key}`;
  const active = enabled && Boolean(owner) && Boolean(key);

  const readCache = useCallback(async () => {
    if (!key) return;
    const value = await syncEngine.readResource(key);
    setCached({ id: `${syncEngine.getOwner()}|${key}`, value });
    setError(value ? null : syncEngine.errorFor(key));
  }, [key]);

  const pull = useCallback(
    async (mode: 'background' | 'refresh' | 'reload') => {
      if (!key) return;
      if (mode === 'refresh') setRefreshing(true);
      setFetching(true);
      try {
        if (mode === 'background') await syncEngine.ensureFresh(key, staleMs);
        else await syncEngine.fetchResource(key).catch(() => undefined);
      } finally {
        setFetching(false);
        setRefreshing(false);
        await readCache();
      }
    },
    [key, staleMs, readCache],
  );

  // Show what's on disk first, then refresh in the background if it's stale.
  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    // readCache sets state after an awaited SQLite read, not synchronously in the effect body.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    readCache().then(() => {
      if (!cancelled) pull('background');
    });
    return () => {
      cancelled = true;
    };
  }, [active, id, readCache, pull]);

  useEffect(() => {
    if (!active || !key) return;
    return syncEngine.subscribe((event) => {
      if (event.type === 'resource' && event.key === key) readCache();
      if (event.type === 'wake') pull('background');
    });
  }, [active, key, readCache, pull]);

  const current = cached && cached.id === id ? cached.value : null;
  const data = useMemo(
    () => (active && current && key ? (applyOverlays(key, current.data, outbox) as T) : null),
    [active, current, key, outbox],
  );

  const reload = useCallback(() => {
    pull('reload');
  }, [pull]);
  const refresh = useCallback(() => {
    pull('refresh');
  }, [pull]);
  const mutate = useCallback(
    (updater: (value: T | null) => T | null) => {
      if (key) syncEngine.patchResource<T>(key, updater);
    },
    [key],
  );

  const diskLoaded = cached?.id === id;
  return {
    data,
    error: active && !current ? error : null,
    loading: active && (!diskLoaded || (!current && fetching)),
    refreshing: active && refreshing,
    reload,
    refresh,
    mutate,
    fetchedAt: current?.fetchedAt ?? null,
    stale: Boolean(active && current && key && syncEngine.errorFor(key)),
  };
}
