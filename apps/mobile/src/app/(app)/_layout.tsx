import { Stack } from 'expo-router';

import { AppLocationProvider } from '@/hooks/use-app-location';
import { MeProvider } from '@/hooks/use-me';
import { PunchSyncProvider } from '@/hooks/use-punch-sync';
import { PushProvider } from '@/hooks/use-push';
import { SyncProvider } from '@/hooks/use-sync';

export default function AppLayout() {
  // SyncProvider binds the local SQLite store to this account; everything below reads from it.
  return (
    <SyncProvider>
    <MeProvider>
      <AppLocationProvider>
      <PunchSyncProvider>
      <PushProvider>
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="employee/[id]" />
        <Stack.Screen name="employee/new" options={{ presentation: 'modal' }} />
        <Stack.Screen name="punch" />
        <Stack.Screen name="notifications" />
        <Stack.Screen name="org-chart" />
        <Stack.Screen name="structure" />
        <Stack.Screen name="organization" />
        <Stack.Screen name="organization-settings" />
        <Stack.Screen name="office-locations" />
        <Stack.Screen name="shifts" />
        <Stack.Screen name="leave/types" />
        <Stack.Screen name="account" />
        <Stack.Screen name="holidays" />
        <Stack.Screen name="leave/apply" options={{ presentation: 'modal' }} />
        <Stack.Screen name="attendance/regularize" options={{ presentation: 'modal' }} />
      </Stack>
      </PushProvider>
      </PunchSyncProvider>
      </AppLocationProvider>
    </MeProvider>
    </SyncProvider>
  );
}
