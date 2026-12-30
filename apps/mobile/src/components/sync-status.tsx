import { View, type StyleProp, type ViewStyle } from 'react-native';
import { Button, Icon, Text } from 'react-native-paper';

import { Card, Divider, Row } from '@/components/ui';
import { useSync } from '@/hooks/use-sync';
import { describeMutation } from '@/lib/sync/mutations';
import { useAppColors, radius, spacing } from '@/theme';

function ago(ms: number | null): string | null {
  if (!ms) return null;
  const minutes = Math.round((Date.now() - ms) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return `${Math.round(hours / 24)} d ago`;
}

/**
 * Offline / waiting-to-sync / rejected-changes strip. Renders nothing when online with an empty outbox.
 * `detailed` also lists the queued changes (More tab).
 */
export function SyncStatus({ detailed = false, style }: { detailed?: boolean; style?: StyleProp<ViewStyle> }) {
  const colors = useAppColors();
  const { status, pending, failed, retry, discard, syncNow } = useSync();
  const offline = status.online === false;

  if (!offline && pending.length === 0 && failed.length === 0 && !detailed) return null;

  const synced = ago(status.lastSyncedAt);
  const headline = offline
    ? 'Offline. You are working on data saved on this phone.'
    : pending.length > 0
      ? status.syncing
        ? 'Syncing your changes…'
        : 'Changes are waiting to sync.'
      : 'Everything on this phone is synced.';

  return (
    <View style={[{ gap: spacing.md }, style]}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: spacing.sm,
          padding: spacing.md,
          borderRadius: radius.md,
          backgroundColor: offline || pending.length > 0 ? colors.warnSoft : colors.surface2,
        }}
      >
        <Icon
          source={offline ? 'cloud-off-outline' : pending.length > 0 ? 'cloud-upload-outline' : 'cloud-check-outline'}
          size={18}
          color={offline || pending.length > 0 ? colors.warn : colors.ink3}
        />
        <View style={{ flex: 1 }}>
          <Text variant="labelMedium" style={{ color: colors.ink }}>
            {headline}
          </Text>
          <Text variant="labelSmall" style={{ color: colors.ink3, marginTop: 1 }}>
            {[
              pending.length > 0 ? `${pending.length} waiting` : null,
              synced ? `last synced ${synced}` : null,
            ]
              .filter(Boolean)
              .join(' · ') || 'Changes sync automatically when you are online.'}
          </Text>
        </View>
        {!offline && (pending.length > 0 || detailed) ? (
          <Button compact mode="text" onPress={() => syncNow()} disabled={status.syncing}>
            Sync now
          </Button>
        ) : null}
      </View>

      {detailed && pending.length > 0 ? (
        <Card>
          {pending.map((mutation, index) => (
            <View key={mutation.id}>
              {index > 0 ? <Divider /> : null}
              <Row style={{ justifyContent: 'space-between', paddingVertical: spacing.sm }}>
                <View style={{ flex: 1 }}>
                  <Text variant="bodyMedium" style={{ color: colors.ink }}>
                    {describeMutation(mutation)}
                  </Text>
                  {mutation.lastError ? (
                    <Text variant="labelSmall" style={{ color: colors.ink3, marginTop: 1 }}>
                      Last try: {mutation.lastError}
                    </Text>
                  ) : null}
                </View>
                <Button compact mode="text" onPress={() => discard(mutation.id)}>
                  Discard
                </Button>
              </Row>
            </View>
          ))}
        </Card>
      ) : null}

      {failed.length > 0 ? (
        <Card>
          <Text variant="titleSmall" style={{ color: colors.bad }}>
            {failed.length === 1 ? 'A change was not accepted' : `${failed.length} changes were not accepted`}
          </Text>
          {failed.map((mutation) => (
            <View key={mutation.id} style={{ marginTop: spacing.md }}>
              <Text variant="bodyMedium" style={{ color: colors.ink }}>
                {describeMutation(mutation)}
              </Text>
              <Text variant="labelSmall" style={{ color: colors.ink2, marginTop: 1 }}>
                {mutation.lastError ?? 'The server rejected this change.'}
              </Text>
              <Row gap={spacing.sm} style={{ marginTop: spacing.xs }}>
                <Button compact mode="text" onPress={() => retry(mutation.id)}>
                  Try again
                </Button>
                <Button compact mode="text" onPress={() => discard(mutation.id)}>
                  Dismiss
                </Button>
              </Row>
            </View>
          ))}
        </Card>
      ) : null}
    </View>
  );
}
