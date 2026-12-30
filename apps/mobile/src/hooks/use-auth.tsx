import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { authClient } from '@/lib/auth-client';

type AuthUser = { id: string; name: string; email: string; image: string | null };

type AuthValue = {
  /** False only until the stored session has been read (the splash screen covers it). */
  isLoaded: boolean;
  isSignedIn: boolean;
  userId: string | null;
  /** The active organization; null until one is picked (src/app/select-org.tsx). */
  orgId: string | null;
  user: AuthUser | null;
  /** Headers for auth-checked images (expo-image can't use the API client). */
  authHeaders: Record<string, string> | undefined;
};

const AuthContext = createContext<AuthValue | null>(null);

/**
 * The active organization, kept when the server replaces the session. Changing the password with "sign out other
 * devices" issues a new session that has no active organization for someone who belongs to several, which would
 * throw them back to the picker. Then the previous one is activated again, and reported meanwhile.
 * Switching organization on purpose keeps the same session id, so it isn't affected.
 */
function useOrgAcrossRotation(userId: string | null, sessionId: string | null, activeOrgId: string | null): string | null {
  const [known, setKnown] = useState<{ userId: string | null; sessionId: string | null; orgId: string | null }>({
    userId: null,
    sessionId: null,
    orgId: null,
  });
  const lostOrgId =
    userId !== null && known.userId === userId && known.sessionId !== sessionId && activeOrgId === null ? known.orgId : null;
  if (!lostOrgId && (known.userId !== userId || known.sessionId !== sessionId || known.orgId !== activeOrgId)) {
    setKnown({ userId, sessionId, orgId: activeOrgId });
  }

  useEffect(() => {
    if (!lostOrgId) return;
    const giveUp = () => setKnown({ userId, sessionId, orgId: null }); // e.g. removed from it: show the picker
    authClient.organization.setActive({ organizationId: lostOrgId }).then(({ error }) => {
      if (error) giveUp();
    }, giveUp);
  }, [lostOrgId, userId, sessionId]);

  return lostOrgId ?? activeOrgId;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const { data, isPending } = authClient.useSession();
  const sessionId = data?.session.id ?? null;
  const userId = data?.user.id ?? null;
  const token = data?.session.token ?? null;
  const orgId = useOrgAcrossRotation(userId, sessionId, data?.session.activeOrganizationId ?? null);
  const name = data?.user.name ?? '';
  const email = data?.user.email ?? '';
  const image = data?.user.image ?? null;

  // Read once here instead of in every avatar: each read goes to SecureStore. The token is part of the key, so a
  // rotated session is picked up; until its cookie is read, the previous one stays in place.
  const [stored, setStored] = useState<{ userId: string; cookie: string } | null>(null);
  useEffect(() => {
    if (!userId || !token) return;
    let active = true;
    authClient
      .getCookie()
      .then((cookie) => {
        if (active) setStored({ userId, cookie });
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [userId, token]);
  const cookie = stored && stored.userId === userId ? stored.cookie : '';

  const isLoaded = Boolean(sessionId) || !isPending;
  const value = useMemo<AuthValue>(
    () => ({
      isLoaded,
      isSignedIn: userId !== null,
      userId,
      orgId,
      user: userId ? { id: userId, name, email, image } : null,
      authHeaders: cookie ? { Cookie: cookie } : undefined,
    }),
    [isLoaded, userId, orgId, name, email, image, cookie],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside AuthProvider');
  return value;
}
