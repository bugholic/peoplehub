import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState, Linking } from 'react-native';

import { useAuth } from '@/hooks/use-auth';
import { appRoute } from '@/lib/links';
import { pushPermission, pushSupported, registerPush, type PushPermission } from '@/lib/push';
import { syncEngine } from '@/lib/sync/engine';

/** Set once the app has asked by itself; after that only the More tab asks. */
const ASKED_KEY = 'push_permission_asked';

type PushValue = {
  /** `failed`: allowed, but this phone couldn't be registered (offline, or a build without Firebase). */
  status: 'unsupported' | 'loading' | 'off' | 'on' | 'failed';
  /** Asks for permission, or opens the system settings when Android no longer lets the app ask. */
  enable: () => Promise<void>;
};

const PushContext = createContext<PushValue | null>(null);

type PushData = { notificationId?: string; link?: string | null };

/** Registers this phone for push while someone is signed in, and opens the right screen when one is tapped. */
export function PushProvider({ children }: { children: ReactNode }) {
  const { orgId, authHeaders } = useAuth();
  // A new session (e.g. after a password change) or another organization needs a new registration.
  const cookie = authHeaders?.Cookie;
  const account = orgId && cookie ? `${orgId}|${cookie}` : null;
  const [status, setStatus] = useState<PushValue['status']>(pushSupported ? 'loading' : 'unsupported');
  const registered = useRef<string | null>(null);

  const apply = useCallback(
    async (permission: PushPermission, token?: Notifications.DevicePushToken) => {
      if (!permission.granted) {
        registered.current = null;
        setStatus('off');
        return;
      }
      if (registered.current === account && !token) return;
      try {
        await registerPush(token);
        registered.current = account;
        setStatus('on');
      } catch (error) {
        console.warn('Push registration failed', error);
        setStatus('failed');
      }
    },
    [account],
  );

  useEffect(() => {
    if (!pushSupported || !account) return;
    let active = true;
    const refresh = async () => {
      let permission = await pushPermission();
      if (!permission.granted && permission.canAskAgain && !(await SecureStore.getItemAsync(ASKED_KEY))) {
        await SecureStore.setItemAsync(ASKED_KEY, '1');
        permission = await pushPermission(true);
      }
      if (active) await apply(permission);
    };
    refresh().catch(() => undefined);
    // Back from the system settings, or online again after a failed registration.
    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active') pushPermission().then((permission) => (active ? apply(permission) : undefined)).catch(() => undefined);
    });
    // Reading the token also fires this, so only a token that differs from the last one counts as rolled.
    let last: string | null = null;
    const token = Notifications.addPushTokenListener((next) => {
      const rolled = last !== null && last !== next.data;
      last = next.data;
      if (rolled) apply({ granted: true, canAskAgain: true }, next).catch(() => undefined);
    });
    const received = Notifications.addNotificationReceivedListener(() => {
      syncEngine.invalidate(['/api/notifications'], { silent: true }).catch(() => undefined);
    });
    return () => {
      active = false;
      appState.remove();
      token.remove();
      received.remove();
    };
  }, [account, apply]);

  const enable = useCallback(async () => {
    let permission = await pushPermission();
    if (!permission.granted && permission.canAskAgain) permission = await pushPermission(true);
    else if (!permission.granted) await Linking.openSettings();
    await apply(permission);
  }, [apply]);

  const value = useMemo(() => ({ status, enable }), [status, enable]);
  return (
    <PushContext.Provider value={value}>
      {children}
      {pushSupported ? <PushTaps /> : null}
    </PushContext.Provider>
  );
}

/** Opens a tapped notification, also when the tap started the app. */
function PushTaps() {
  const response = Notifications.useLastNotificationResponse();
  const handled = useRef<string | null>(null);

  useEffect(() => {
    if (!response || response.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return;
    const { identifier, content } = response.notification.request;
    if (handled.current === identifier) return;
    handled.current = identifier;
    Notifications.clearLastNotificationResponseAsync().catch(() => undefined);

    const { notificationId, link } = (content.data ?? {}) as PushData;
    if (notificationId) {
      syncEngine
        .online('/api/notifications/read', { method: 'POST', body: { ids: [notificationId] }, invalidates: ['/api/notifications'] })
        .catch(() => undefined); // it just stays unread
    }
    router.push(appRoute(link ?? null) ?? '/notifications');
  }, [response]);

  return null;
}

export function usePush(): PushValue {
  const value = useContext(PushContext);
  if (!value) throw new Error('usePush must be used inside PushProvider');
  return value;
}
