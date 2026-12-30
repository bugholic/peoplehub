import { createContext, useContext, useEffect, useMemo, type ReactNode } from 'react';

import { useAuth } from '@/hooks/use-auth';
import { useLocalQuery } from '@/hooks/use-local-query';
import { syncEngine } from '@/lib/sync/engine';
import type { AuthSession, Me, Role, YearCycle } from '@/lib/types';

type MeValue = {
  loading: boolean;
  error: unknown;
  session: AuthSession | null;
  employeeId: string | null;
  employee: Me['employee'] | null;
  organization: Me['organization'] | null;
  shift: Me['shift'];
  timeZone: string | null;
  /** The organization's year cycle and current cycle year; null until /api/me loads or on an older server. */
  yearCycle: YearCycle | null;
  role: Role;
  /** Organization admin. Gate features with `can`, not with this: custom roles hold any mix of rights. */
  isAdmin: boolean;
  /** True when the person holds at least one of these permission keys (peoplehub/src/lib/permissions.ts). */
  can: (...permissions: string[]) => boolean;
  /** True when the organization's plan includes the module (peoplehub/src/lib/plans.ts). */
  has: (module: string) => boolean;
  reload: () => void;
  refresh: () => void;
};

const MeContext = createContext<MeValue | null>(null);

export function MeProvider({ children }: { children: ReactNode }) {
  const { isSignedIn, orgId } = useAuth();
  const enabled = Boolean(isSignedIn && orgId);
  // From the local cache, so the app opens offline with the last known profile. The sync engine refreshes it
  // on foreground (changes made elsewhere, e.g. HR assigning your reporting manager on the web, show up then).
  const state = useLocalQuery<Me>('/api/me', { enabled });

  // Punch replay (and the background task) need the employee id; it's only known from /api/me.
  const employeeId = state.data?.session?.employeeId ?? null;
  useEffect(() => {
    const identity = syncEngine.getIdentity();
    if (identity && employeeId && identity.employeeId !== employeeId) {
      syncEngine.setIdentity({ ...identity, employeeId }).catch(() => undefined);
    }
  }, [employeeId]);

  const value = useMemo<MeValue>(() => {
    const session = state.data?.session ?? null;
    const role = session?.role ?? 'EMPLOYEE';
    return {
      loading: state.loading,
      error: state.error,
      session,
      employeeId: session?.employeeId ?? null,
      employee: state.data?.employee ?? null,
      organization: state.data?.organization ?? null,
      shift: state.data?.shift ?? null,
      timeZone: state.data?.timeZone ?? null,
      yearCycle: state.data?.yearCycle ?? null,
      role,
      isAdmin: role === 'ADMIN',
      can: (...keys) => keys.some((key) => session?.permissions.includes(key)),
      // Unknown until /api/me loads: show the module and let the API decide.
      has: (module) => session?.plan?.modules.includes(module) ?? true,
      reload: state.reload,
      refresh: state.refresh,
    };
  }, [state.data, state.error, state.loading, state.reload, state.refresh]);

  return <MeContext.Provider value={value}>{children}</MeContext.Provider>;
}

export function useMe(): MeValue {
  const value = useContext(MeContext);
  if (!value) throw new Error('useMe must be used inside MeProvider');
  return value;
}
