import { BackHandler, Modal, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Button, Icon, ProgressBar, Text } from 'react-native-paper';

import { Card, Notice, PrimaryButton, Row } from '@/components/ui';
import { useAppUpdate } from '@/hooks/use-app-update';
import { spacing, useAppColors } from '@/theme';

const megabytes = (bytes: number) => `${Math.round(bytes / 1024 / 1024)} MB`;

function Progress({ percent }: { percent: number }) {
  const colors = useAppColors();
  return (
    <View style={{ gap: spacing.xs }}>
      <ProgressBar progress={percent / 100} color={colors.brand} />
      <Text variant="labelSmall" style={{ color: colors.ink3 }}>
        {percent < 100 ? `Downloading… ${percent}%` : 'Checking the download…'}
      </Text>
    </View>
  );
}

/** "Update available" with the download button. Renders nothing when the app is up to date. */
export function UpdateCard({ style }: { style?: StyleProp<ViewStyle> }) {
  const colors = useAppColors();
  const { release, percent, error, start, cancel } = useAppUpdate();
  if (!release) return null;
  const downloading = percent !== null;

  return (
    <Card style={style}>
      <Row gap={spacing.md}>
        <Icon source="cellphone-arrow-down" size={24} color={colors.brandInk} />
        <View style={styles.flex}>
          <Text variant="titleSmall" style={{ color: colors.ink }}>
            Update available
          </Text>
          <Text variant="bodySmall" style={{ color: colors.ink3 }}>
            Version {release.versionName} · {megabytes(release.size)}
          </Text>
        </View>
        {downloading ? (
          <Button compact onPress={cancel}>
            Cancel
          </Button>
        ) : (
          <Button compact mode="contained" onPress={() => void start()}>
            Update
          </Button>
        )}
      </Row>
      {downloading ? (
        <View style={{ marginTop: spacing.md }}>
          <Progress percent={percent} />
        </View>
      ) : null}
      {error ? (
        <Text variant="bodySmall" style={{ color: colors.bad, marginTop: spacing.sm }}>
          {error}
        </Text>
      ) : null}
    </Card>
  );
}

/** Covers the app while the installed version is older than the server still supports. */
export function UpdateRequired() {
  const colors = useAppColors();
  const { release, required, percent, error, start } = useAppUpdate();
  if (!release || !required) return null;

  return (
    <Modal visible animationType="fade" onRequestClose={() => BackHandler.exitApp()}>
      <View style={[styles.required, { backgroundColor: colors.canvas }]}>
        <Icon source="cellphone-arrow-down" size={48} color={colors.brandInk} />
        <Text variant="headlineSmall" style={[styles.centered, { color: colors.ink }]}>
          Update PeoplesHub to continue
        </Text>
        <Text variant="bodyMedium" style={[styles.centered, { color: colors.ink2 }]}>
          This version is no longer supported. Version {release.versionName} is a {megabytes(release.size)} download. Your
          sign-in and any changes waiting to sync are kept.
        </Text>
        {error ? <Notice>{error}</Notice> : null}
        <View style={styles.stretch}>
          {percent !== null ? (
            <Progress percent={percent} />
          ) : (
            <PrimaryButton icon="download" onPress={() => void start()}>
              Download update
            </PrimaryButton>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  required: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.lg, padding: spacing.xl },
  centered: { textAlign: 'center' },
  stretch: { alignSelf: 'stretch' },
});
