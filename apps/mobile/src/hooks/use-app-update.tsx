import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

import { errorMessage } from '@/lib/api';
import {
  canSelfUpdate,
  clearDownloads,
  downloadUpdate,
  findUpdate,
  installUpdate,
  isRequired,
  type AndroidRelease,
  type UpdateDownload,
} from '@/lib/app-update';

const CHECK_EVERY_MS = 30 * 60_000;

type AppUpdate = {
  /** A newer version than the installed one; null when up to date or not checked yet. */
  release: AndroidRelease | null;
  required: boolean;
  /** Download progress in percent; null when nothing is downloading. */
  percent: number | null;
  error: string | null;
  /** Looks for a new version now. Resolves to whether there is one; throws when the server can't be reached. */
  check: () => Promise<boolean>;
  /** Downloads the update (unless it already is) and opens the installer. */
  start: () => Promise<void>;
  cancel: () => void;
};

const AppUpdateContext = createContext<AppUpdate | null>(null);

/** Checks for a new version on start and when the app comes back to the screen, signed in or not. */
export function AppUpdateProvider({ children }: { children: ReactNode }) {
  const [release, setRelease] = useState<AndroidRelease | null>(null);
  const [percent, setPercent] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const checkedAt = useRef(0);
  const download = useRef<UpdateDownload | null>(null);

  const check = useCallback(async () => {
    const found = await findUpdate();
    checkedAt.current = Date.now();
    // A running download keeps the release it started with.
    if (!download.current) {
      setRelease(found);
      if (!found) clearDownloads();
    }
    return found !== null;
  }, []);

  useEffect(() => {
    if (!canSelfUpdate) return;
    const checkIfDue = () => {
      if (Date.now() - checkedAt.current >= CHECK_EVERY_MS) check().catch(() => undefined); // offline: next time
    };
    checkIfDue();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') checkIfDue();
    });
    return () => subscription.remove();
  }, [check]);

  const start = useCallback(async () => {
    if (!release || download.current) return;
    setError(null);
    setPercent(0);
    const current = downloadUpdate(release, setPercent);
    download.current = current;
    try {
      const file = await current.file;
      setPercent(null);
      await installUpdate(file);
    } catch (err) {
      // cancel() has already cleared the ref.
      if (download.current === current) setError(errorMessage(err));
    } finally {
      if (download.current === current) {
        download.current = null;
        setPercent(null);
      }
    }
  }, [release]);

  const cancel = useCallback(() => {
    const current = download.current;
    download.current = null;
    setPercent(null);
    current?.cancel();
  }, []);

  const value = useMemo<AppUpdate>(
    () => ({ release, required: release !== null && isRequired(release), percent, error, check, start, cancel }),
    [release, percent, error, check, start, cancel],
  );
  return <AppUpdateContext.Provider value={value}>{children}</AppUpdateContext.Provider>;
}

export function useAppUpdate(): AppUpdate {
  const value = useContext(AppUpdateContext);
  if (!value) throw new Error('useAppUpdate must be used inside AppUpdateProvider');
  return value;
}
