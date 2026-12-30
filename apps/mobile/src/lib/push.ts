import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { apiCall } from '@/lib/sync/transport';

export const pushSupported = Platform.OS === 'android' || Platform.OS === 'ios';

/** Must match ANDROID_CHANNEL in peoplehub/src/lib/push.ts and `defaultChannel` in app.json. */
const CHANNEL = 'default';

if (pushSupported) {
  // Without a handler, a push that arrives while the app is open is not shown.
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

/** Android 13+ only shows the permission prompt once a channel exists. */
async function ensureChannel(): Promise<void> {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(CHANNEL, {
    name: 'Requests and reminders',
    // eslint-disable-next-line import/namespace -- exported through `export *`, which the rule can't follow
    importance: Notifications.AndroidImportance.HIGH,
    // Leave reasons and names stay hidden on a locked screen when the phone hides sensitive content.
    // eslint-disable-next-line import/namespace
    lockscreenVisibility: Notifications.AndroidNotificationVisibility.PRIVATE,
  });
}

export type PushPermission = { granted: boolean; canAskAgain: boolean };

export async function pushPermission(ask = false): Promise<PushPermission> {
  await ensureChannel();
  const { granted, canAskAgain } = ask
    ? await Notifications.requestPermissionsAsync()
    : await Notifications.getPermissionsAsync();
  return { granted, canAskAgain };
}

/** Sends this phone's push token to the server for the signed-in account and organization. */
export async function registerPush(devicePushToken?: Notifications.DevicePushToken): Promise<void> {
  const projectId: string | undefined = Constants.expoConfig?.extra?.eas?.projectId;
  const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId, devicePushToken });
  await apiCall('/api/me/push-devices', { method: 'POST', body: { token, platform: Platform.OS } });
}

/**
 * After signing out: removes shown notifications and invalidates the push token. The server drops the phone together
 * with the session, but a sign-out without a network never reaches it.
 */
export async function clearPush(): Promise<void> {
  if (!pushSupported) return;
  await Notifications.dismissAllNotificationsAsync().catch(() => undefined);
  await Notifications.unregisterForNotificationsAsync().catch(() => undefined);
}
