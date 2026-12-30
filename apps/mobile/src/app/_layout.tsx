import {
  GoogleSans_400Regular,
  GoogleSans_500Medium,
  GoogleSans_600SemiBold,
  GoogleSans_700Bold,
} from '@expo-google-fonts/google-sans';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { useColorScheme } from 'react-native';
import { PaperProvider } from 'react-native-paper';

import { UpdateRequired } from '@/components/app-update';
import { LogoSplash } from '@/components/logo-splash';
import { AppUpdateProvider } from '@/hooks/use-app-update';
import { AuthProvider, useAuth } from '@/hooks/use-auth';
import { clearPush } from '@/lib/push';
import { syncEngine } from '@/lib/sync/engine';
import { startWidgetSync } from '@/lib/widget-state';
import { darkTheme, lightTheme, palette } from '@/theme';

SplashScreen.preventAutoHideAsync().catch(() => undefined);

export default function RootLayout() {
  const scheme = useColorScheme();
  const dark = scheme === 'dark';
  const [fontsLoaded] = useFonts({
    GoogleSans_400Regular,
    GoogleSans_500Medium,
    GoogleSans_600SemiBold,
    GoogleSans_700Bold,
  });

  return (
    <AuthProvider>
      <PaperProvider theme={dark ? darkTheme : lightTheme}>
        <StatusBar style={dark ? 'light' : 'dark'} />
        <AppUpdateProvider>
          <RootNavigator fontsLoaded={fontsLoaded} dark={dark} />
          <UpdateRequired />
        </AppUpdateProvider>
      </PaperProvider>
    </AuthProvider>
  );
}

function RootNavigator({ fontsLoaded, dark }: { fontsLoaded: boolean; dark: boolean }) {
  const { isLoaded, isSignedIn, orgId } = useAuth();
  const ready = fontsLoaded && isLoaded;

  useEffect(() => {
    if (ready) SplashScreen.hideAsync().catch(() => undefined);
  }, [ready]);

  useEffect(() => startWidgetSync(), []);
  // Signing out unmounts (app) together with SyncProvider, so the identity is cleared here: otherwise the
  // background task would restore it and the widget would keep showing the previous account.
  const signedOut = isLoaded && !(isSignedIn && orgId);
  useEffect(() => {
    if (signedOut) syncEngine.clearIdentity().catch(() => undefined);
  }, [signedOut]);
  const noAccount = isLoaded && !isSignedIn;
  useEffect(() => {
    if (noAccount) void clearPush();
  }, [noAccount]);

  if (!ready) return null;

  return (
    <>
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: dark ? palette.dark.canvas : palette.light.canvas },
          animation: 'fade',
        }}
      >
        <Stack.Protected guard={!isSignedIn}>
          <Stack.Screen name="sign-in" />
          <Stack.Screen name="forgot-password" />
        </Stack.Protected>
        <Stack.Screen name="sso-callback" />
        <Stack.Protected guard={Boolean(isSignedIn && !orgId)}>
          <Stack.Screen name="select-org" />
        </Stack.Protected>
        <Stack.Protected guard={Boolean(isSignedIn && orgId)}>
          <Stack.Screen name="(app)" />
        </Stack.Protected>
      </Stack>
      <LogoSplash />
    </>
  );
}
