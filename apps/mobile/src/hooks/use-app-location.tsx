import * as Location from 'expo-location';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

import { useLocalQuery } from '@/hooks/use-local-query';
import { useMe } from '@/hooks/use-me';
import { matchOffice, type GeoPoint, type Geofence } from '@/lib/geo';
import type { Location as OfficeLocation } from '@/lib/types';

const LOCATE_TIMEOUT_MS = 15_000;

export type AppLocationStatus = 'locating' | 'ready' | 'denied' | 'unavailable';

export type AppLocationValue = {
  status: AppLocationStatus;
  /** Null until a position is known and the office list is cached. */
  workMode: 'OFFICE' | 'REMOTE' | null;
  /** The matched office when inside a geofence, else null. */
  office: { id: string; name: string } | null;
  /** Fetches the location again (e.g. pull-to-refresh). */
  refresh: () => void;
};

const AppLocationContext = createContext<AppLocationValue | null>(null);

async function currentPoint(): Promise<GeoPoint | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const position = await Promise.race([
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced, mayShowUserSettingsDialog: false }),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), LOCATE_TIMEOUT_MS);
      }),
    ]);
    if (!position) return null;
    return { latitude: position.coords.latitude, longitude: position.coords.longitude };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

type FixStatus = 'locating' | 'ready' | 'denied' | 'unavailable';

/**
 * Fetches the phone's location every time the app opens (cold start and foreground resume) and matches it
 * against the organization's office geofences from the cached `/api/locations`, mirroring the server's
 * `matchOfficeAt`. The result is advisory: the server still decides office vs remote from the coordinates
 * sent with each punch.
 */
export function AppLocationProvider({ children }: { children: ReactNode }) {
  const { employeeId, has } = useMe();
  const enabled = Boolean(employeeId) && has('attendance');
  const locations = useLocalQuery<{ items: OfficeLocation[] }>('/api/locations', { enabled });
  const [fixStatus, setFixStatus] = useState<FixStatus>('locating');
  const [point, setPoint] = useState<GeoPoint | null>(null);
  const runId = useRef(0);

  const detect = useCallback(async () => {
    const id = ++runId.current;
    try {
      let permission = await Location.getForegroundPermissionsAsync();
      // Only prompt on the first run; after a refusal it is the punch flow's job to ask again.
      if (permission.status === 'undetermined' && permission.canAskAgain) {
        permission = await Location.requestForegroundPermissionsAsync();
      }
      if (id !== runId.current) return;
      if (permission.status !== 'granted') {
        setPoint(null);
        setFixStatus('denied');
        return;
      }
      setFixStatus('locating');
      const next = await currentPoint();
      if (id !== runId.current) return;
      setPoint(next);
      setFixStatus(next ? 'ready' : 'unavailable');
    } catch {
      if (id !== runId.current) return;
      setPoint(null);
      setFixStatus('unavailable');
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;
    // detect() sets state only after its first await (the permission lookup), not synchronously.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void detect();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void detect();
    });
    return () => {
      sub.remove();
      runId.current += 1;
    };
  }, [enabled, detect]);

  const geofences = useMemo<Geofence[]>(() => {
    const items = locations.data?.items ?? [];
    return items.flatMap((item) =>
      item.latitude != null && item.longitude != null
        ? [{ id: item.id, name: item.name, latitude: item.latitude, longitude: item.longitude, radiusMeters: item.radiusMeters }]
        : [],
    );
  }, [locations.data]);

  const office = useMemo(() => (point ? matchOffice(point, geofences) : null), [point, geofences]);

  const status: AppLocationStatus =
    fixStatus === 'ready' && !locations.data ? (locations.loading ? 'locating' : 'unavailable') : fixStatus;
  const workMode = status === 'ready' && point ? (office ? 'OFFICE' : 'REMOTE') : null;

  const refresh = useCallback(() => {
    if (enabled) void detect();
  }, [enabled, detect]);

  const value = useMemo<AppLocationValue>(
    () => ({ status, workMode, office: office ? { id: office.id, name: office.name } : null, refresh }),
    [status, workMode, office, refresh],
  );

  return <AppLocationContext.Provider value={value}>{children}</AppLocationContext.Provider>;
}

export function useAppLocation(): AppLocationValue {
  const value = useContext(AppLocationContext);
  if (!value) throw new Error('useAppLocation must be used inside AppLocationProvider');
  return value;
}
