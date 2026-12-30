import { router } from 'expo-router';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { IconButton, Text } from 'react-native-paper';

import { useLocalQuery } from '@/hooks/use-local-query';
import type { NotificationFeed } from '@/lib/types';
import { useAppColors } from '@/theme';

/** One cache key for the bell and the list, so reading a notification updates both. */
export const NOTIFICATIONS_KEY = '/api/notifications?limit=50';
const POLL_MS = 60_000;

/** Header bell with the unread count; opens the notifications screen. Polls like the web, since push may be off. */
export function NotificationBell({ color }: { color: string }) {
  const colors = useAppColors();
  const { data, reload } = useLocalQuery<NotificationFeed>(NOTIFICATIONS_KEY);
  const unread = data?.unreadCount ?? 0;

  useEffect(() => {
    const timer = setInterval(reload, POLL_MS);
    return () => clearInterval(timer);
  }, [reload]);

  return (
    <View>
      <IconButton
        icon="bell-outline"
        size={22}
        iconColor={color}
        style={styles.button}
        accessibilityLabel={unread ? `Notifications, ${unread} unread` : 'Notifications'}
        onPress={() => router.push('/notifications')}
      />
      {unread > 0 ? (
        <View pointerEvents="none" style={[styles.badge, { backgroundColor: colors.brand }]}>
          <Text allowFontScaling={false} style={[styles.count, { color: colors.onBrand }]}>
            {unread > 99 ? '99+' : unread}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  button: { margin: 0, width: 44, height: 44 },
  badge: {
    position: 'absolute',
    top: 4,
    right: 2,
    minWidth: 17,
    height: 17,
    borderRadius: 9,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  count: { fontSize: 10, lineHeight: 13, fontFamily: 'GoogleSans_600SemiBold' },
});
