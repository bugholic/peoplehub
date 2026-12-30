import { useCallback, useEffect, useRef, useState, type DependencyList } from 'react';

export type AsyncState<T> = {
  data: T | null;
  error: unknown;
  loading: boolean;
  refreshing: boolean;
  reload: () => void;
  refresh: () => void;
  /** Patch the cached value locally (optimistic updates) without a network round trip. */
  mutate: (updater: (current: T | null) => T | null) => void;
};

export function useAsync<T>(
  loader: (signal: AbortSignal) => Promise<T>,
  deps: DependencyList,
  options: { enabled?: boolean } = {},
): AsyncState<T> {
  const enabled = options.enabled ?? true;
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(enabled);
  const [refreshing, setRefreshing] = useState(false);

  const loaderRef = useRef(loader);
  const enabledRef = useRef(enabled);
  const requestId = useRef(0);
  const controller = useRef<AbortController | null>(null);

  useEffect(() => {
    loaderRef.current = loader;
    enabledRef.current = enabled;
  }, [loader, enabled]);

  const run = useCallback(async (mode: 'load' | 'refresh') => {
    if (!enabledRef.current) return;
    const id = requestId.current + 1;
    requestId.current = id;
    controller.current?.abort();
    const nextController = new AbortController();
    controller.current = nextController;

    if (mode === 'refresh') setRefreshing(true);
    else setLoading(true);

    try {
      const result = await loaderRef.current(nextController.signal);
      if (id !== requestId.current) return;
      setData(result);
      setError(null);
    } catch (err) {
      if (nextController.signal.aborted) return;
      if (id === requestId.current) setError(err);
    } finally {
      if (id === requestId.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!enabled) {
      requestId.current += 1;
      controller.current?.abort();
      return;
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect
    run('load');
    return () => controller.current?.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, run, ...deps]);

  // Stable identities, so callers can list them as effect deps (e.g. MeProvider's AppState listener).
  const reload = useCallback(() => {
    run('load');
  }, [run]);
  const refresh = useCallback(() => {
    run('refresh');
  }, [run]);

  const mutate = useCallback((updater: (current: T | null) => T | null) => {
    setData((current) => updater(current));
  }, []);

  return {
    data: enabled ? data : null,
    error: enabled ? error : null,
    loading: enabled ? loading : false,
    refreshing: enabled ? refreshing : false,
    reload,
    refresh,
    mutate,
  };
}
