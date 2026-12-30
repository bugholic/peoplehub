import { Tabs } from 'expo-router';

import { AppTabBar } from '@/components/tab-bar';
import { useMe } from '@/hooks/use-me';
import { useAppColors } from '@/theme';

export default function TabsLayout() {
  const colors = useAppColors();
  const { has } = useMe();
  // Same modules the web sidebar checks: a tab the plan doesn't include is hidden.
  const only = (module: string) => (has(module) ? {} : { href: null });

  return (
    <Tabs
      tabBar={(props) => <AppTabBar {...props} />}
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: colors.canvas },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Home' }} />
      <Tabs.Screen name="attendance" options={{ title: 'Attendance', ...only('attendance') }} />
      <Tabs.Screen name="leave" options={{ title: 'Leave', ...only('leave') }} />
      <Tabs.Screen name="people" options={{ title: 'People', ...only('employees') }} />
      <Tabs.Screen name="more" options={{ title: 'More' }} />
    </Tabs>
  );
}
