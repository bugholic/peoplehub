import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { Button, Text } from 'react-native-paper';

import { Avatar } from '@/components/avatar';
import { BannerImage } from '@/components/hero';
import { Card, Row, StatusPill } from '@/components/ui';
import { useToast } from '@/components/toast';
import { useOnlineApi } from '@/hooks/use-online-api';
import type { EmployeeDetail } from '@/lib/types';
import { spacing, useAppColors } from '@/theme';
import { errorMessage } from '@/lib/api';
import { fileForm } from '@/lib/upload';

const AVATAR = 80;
const RING = 4;

/** Company banner with the avatar overlapping it, then name, title, status and the photo / deactivate actions. */
export function ProfileHeader({
  employee,
  bannerUrl,
  canChangePhoto,
  canDeactivate,
  onPhotoChanged,
  onDeactivated,
}: {
  employee: EmployeeDetail;
  bannerUrl: string | null;
  canChangePhoto: boolean;
  canDeactivate: boolean;
  onPhotoChanged: (photoUrl: string | null) => void;
  onDeactivated: (employee: EmployeeDetail) => void;
}) {
  const colors = useAppColors();
  const api = useOnlineApi();
  const toast = useToast();
  const [busy, setBusy] = useState<'photo' | 'remove' | 'deactivate' | null>(null);
  const name = `${employee.firstName} ${employee.lastName}`.trim();

  async function run(kind: NonNullable<typeof busy>, task: () => Promise<void>) {
    setBusy(kind);
    try {
      await task();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  async function changePhoto() {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      toast.info('Photo library permission is needed to change the picture.');
      return;
    }
    const picked = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.8,
    });
    const asset = picked.canceled ? null : picked.assets[0];
    if (!asset) return;

    await run('photo', async () => {
      const result = await api<{ photoUrl: string }>(`/api/employees/${employee.id}/photo`, {
        method: 'PUT',
        form: fileForm(asset.uri),
      });
      onPhotoChanged(result.photoUrl);
      toast.success('Photo updated.');
    });
  }

  function removePhoto() {
    run('remove', async () => {
      await api(`/api/employees/${employee.id}/photo`, { method: 'DELETE' });
      onPhotoChanged(null);
      toast.success('Photo removed.');
    });
  }

  function confirmDeactivate() {
    Alert.alert(`Deactivate ${employee.firstName}?`, 'They will no longer be able to sign in. Their records are kept.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Deactivate',
        style: 'destructive',
        onPress: () => {
          run('deactivate', async () => {
            onDeactivated(await api<EmployeeDetail>(`/api/employees/${employee.id}`, { method: 'DELETE' }));
            toast.success(`${employee.firstName} was deactivated.`);
          });
        },
      },
    ]);
  }

  const showDeactivate = canDeactivate && employee.status === 'ACTIVE';

  return (
    <Card padded={false}>
      <View style={[styles.banner, { backgroundColor: colors.night }]}>
        <BannerImage url={bannerUrl} />
      </View>
      <View style={styles.body}>
        <Row align="flex-end" style={styles.top}>
          <View style={[styles.ring, { backgroundColor: colors.surface }]}>
            <Avatar name={name} photoUrl={employee.photoUrl} size={AVATAR} />
          </View>
          <StatusPill status={employee.status} />
        </Row>
        <Text variant="headlineSmall" style={{ color: colors.ink, marginTop: spacing.sm }}>
          {name}
        </Text>
        <Text variant="bodyMedium" style={{ color: colors.ink2 }}>
          {employee.designation?.name ?? 'No designation'}
          {employee.department ? <Text style={{ color: colors.ink3 }}> in {employee.department.name}</Text> : null}
        </Text>
        {canChangePhoto || showDeactivate ? (
          <Row gap={spacing.sm} style={styles.actions}>
            {canChangePhoto ? (
              <Button
                compact
                mode="outlined"
                icon="camera-outline"
                loading={busy === 'photo'}
                disabled={busy !== null}
                onPress={() => {
                  changePhoto().catch((err) => toast.error(errorMessage(err)));
                }}
              >
                {employee.photoUrl ? 'Change photo' : 'Add photo'}
              </Button>
            ) : null}
            {canChangePhoto && employee.photoUrl ? (
              <Button compact mode="outlined" loading={busy === 'remove'} disabled={busy !== null} onPress={removePhoto}>
                Remove
              </Button>
            ) : null}
            {showDeactivate ? (
              <Button
                compact
                mode="outlined"
                textColor={colors.bad}
                loading={busy === 'deactivate'}
                disabled={busy !== null}
                onPress={confirmDeactivate}
              >
                Deactivate
              </Button>
            ) : null}
          </Row>
        ) : null}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  banner: { height: 112, overflow: 'hidden' },
  body: { paddingHorizontal: spacing.lg, paddingBottom: spacing.lg },
  top: { justifyContent: 'space-between', marginTop: -AVATAR / 2 },
  ring: { padding: RING, borderRadius: (AVATAR + RING * 2) / 2, marginLeft: -RING },
  actions: { flexWrap: 'wrap', marginTop: spacing.md },
});
