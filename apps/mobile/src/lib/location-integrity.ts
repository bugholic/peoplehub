import { Alert, Linking, Platform } from 'react-native';

import { isDeveloperModeEnabled } from '../../modules/device-integrity';

/**
 * Why a punch was refused on the phone. Fake GPS apps only work once Developer options are on, so that switch alone
 * blocks a punch; `mockLocation` is a fix the OS itself marks as coming from such an app.
 * A deterrent, not proof: a rooted phone can hide both, and the API doesn't check either.
 */
export type PunchBlock = 'developerMode' | 'mockLocation';

/** Off in development builds, which need USB debugging and so Developer options. */
export function developerModeBlocksPunch(): boolean {
  return !__DEV__ && isDeveloperModeEnabled();
}

const TEXT: Record<PunchBlock, { title: string; body: string }> = {
  developerMode: {
    title: 'Turn off Developer options',
    body: "You can't check in or out while Developer options are on, because they allow fake locations. Switch them off in Settings, then try again.",
  },
  mockLocation: {
    title: 'Fake location detected',
    body: "Your phone's location is coming from a mock location app. Turn that app off, then try again.",
  },
};

/** Nothing was recorded: says why, with a shortcut to the setting on Android. */
export function explainPunchBlock(block: PunchBlock): void {
  const { title, body } = TEXT[block];
  if (Platform.OS !== 'android') {
    Alert.alert(title, body);
    return;
  }
  Alert.alert(title, body, [
    { text: 'Not now', style: 'cancel' },
    {
      text: 'Open settings',
      onPress: () => {
        // Some makers don't expose the page while the switch is off: fall back to the main settings screen.
        Linking.sendIntent('android.settings.APPLICATION_DEVELOPMENT_SETTINGS').catch(() =>
          Linking.sendIntent('android.settings.SETTINGS').catch(() => undefined),
        );
      },
    },
  ]);
}
