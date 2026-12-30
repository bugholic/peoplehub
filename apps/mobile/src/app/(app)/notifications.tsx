import { router } from 'expo-router';
import { useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import { Button, Text, TouchableRipple } from 'react-native-paper';

import { Avatar } from '@/components/avatar';
import { NOTIFICATIONS_KEY } from '@/components/notification-bell';
import { useToast } from '@/components/toast';
import { Divider, EmptyState, ErrorState, Loader, Screen, StackHeader } from '@/components/ui';
import { useLocalQuery } from '@/hooks/use-local-query';
import { errorMessage } from '@/lib/api';
import { formatDate } from '@/lib/dates';
import { appRoute } from '@/lib/links';
import { syncEngine } from '@/lib/sync/engine';
import type { AppNotification, NotificationFeed } from '@/lib/types';
import { spacing, useAppColors } from '@/theme';

function timeAgo(iso: string): string {
  const seconds = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (seconds < 60) return 'just now';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  return days < 7 ? `${days}d ago` : formatDate(iso);
}

export default function NotificationsScreen() {
  const colors = useAppColors();
  const toast = useToast();
  const feed = useLocalQuery<NotificationFeed>(NOTIFICATIONS_KEY);
  const [markingAll, setMarkingAll] = useState(false);
  const unread = feed.data?.unreadCount ?? 0;

  /** Marks `ids` (or everything) read on the phone at once, then on the server; throws if the server refused. */
  async function markRead(ids?: string[]) {
    feed.mutate((current) =>
      current
        ? {
            items: current.items.map((item) => (!ids || ids.includes(item.id) ? { ...item, read: true } : item)),
            unreadCount: ids ? Math.max(0, current.unreadCount - ids.length) : 0,
          }
        : current,
    );
    try {
      await syncEngine.online('/api/notifications/read', {
        method: 'POST',
        body: ids ? { ids } : {},
        invalidates: ['/api/notifications'],
      });
    } catch (err) {
      feed.reload(); // put the real state back
      throw err;
    }
  }

  function open(item: AppNotification) {
    // Reading is secondary to getting there: offline it just stays unread.
    if (!item.read) markRead([item.id]).catch(() => undefined);
    const route = appRoute(item.link);
    if (route) router.push(route);
  }

  async function markAll() {
    setMarkingAll(true);
    try {
      await markRead();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setMarkingAll(false);
    }
  }

  return (
    <Screen padded={false}>
      <StackHeader
        title="Notifications"
        right={
          unread > 0 ? (
            <Button compact icon="check-all" onPress={() => void markAll()} disabled={markingAll}>
              Mark all read
            </Button>
          ) : undefined
        }
      />
      {feed.loading && !feed.data ? (
        <Loader />
      ) : feed.error && !feed.data ? (
        <ErrorState error={feed.error} onRetry={feed.reload} />
      ) : (
        <FlatList
          data={feed.data?.items ?? []}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          refreshControl={
            <RefreshControl
              refreshing={feed.refreshing}
              onRefresh={feed.refresh}
              tintColor={colors.brand}
              colors={[colors.brand]}
            />
          }
          ItemSeparatorComponent={Divider}
          ListEmptyComponent={<EmptyState icon="bell-outline" title="You're all caught up." />}
          renderItem={({ item }) => (
            <TouchableRipple
              onPress={() => open(item)}
              accessibilityLabel={[item.read ? null : 'Unread', item.title, item.body].filter(Boolean).join('. ')}
            >
              <View style={styles.row}>
                <Avatar name={item.actor?.name ?? 'PeoplesHub'} photoUrl={item.actor?.photoUrl} size={36} />
                <View style={styles.text}>
                  <Text variant={item.read ? 'bodyMedium' : 'titleSmall'} style={{ color: item.read ? colors.ink3 : colors.ink }}>
                    {item.title}
                  </Text>
                  {item.body ? (
                    <Text variant="bodySmall" numberOfLines={2} style={{ color: colors.ink3, marginTop: 2 }}>
                      {item.body}
                    </Text>
                  ) : null}
                  <Text variant="labelSmall" style={{ color: colors.ink3, marginTop: 4 }}>
                    {timeAgo(item.createdAt)}
                  </Text>
                </View>
                {item.read ? null : <View style={[styles.dot, { backgroundColor: colors.brand }]} />}
              </View>
            </TouchableRipple>
          )}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { flexGrow: 1, paddingBottom: spacing.xxl },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  text: { flex: 1, minWidth: 0 },
  dot: { width: 8, height: 8, borderRadius: 4, marginTop: 6 },
});
