import { useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { Button, Dialog, IconButton, Portal, Text } from 'react-native-paper';

import {
  Card,
  Divider,
  EmptyState,
  ErrorState,
  Field,
  Loader,
  Row,
  Screen,
  SegmentedControl,
  StackHeader,
} from '@/components/ui';
import { useOnlineApi } from '@/hooks/use-online-api';
import { useLocalQuery } from '@/hooks/use-local-query';
import { useMe } from '@/hooks/use-me';
import { errorMessage } from '@/lib/api';
import { useAppColors, radius, spacing } from '@/theme';
import { useToast } from '@/components/toast';

type Ref = { id: string; name: string };

export default function StructureScreen() {
  const colors = useAppColors();
  const api = useOnlineApi();
  const { can, has } = useMe();
  const allowed = can('org.structure') && has('settings');
  const [kind, setKind] = useState<'departments' | 'designations'>('departments');
  const [addOpen, setAddOpen] = useState(false);
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);
  const toast = useToast();

  const departments = useLocalQuery<{ items: Ref[] }>('/api/departments', {
    enabled: allowed,
  });
  const designations = useLocalQuery<{ items: Ref[] }>('/api/designations', {
    enabled: allowed,
  });

  const active = kind === 'departments' ? departments : designations;

  async function create() {
    if (!name.trim()) return;
    setSaving(true);
    try {
      await api(`/api/${kind}`, { method: 'POST', body: { name: name.trim() } });
      setName('');
      setAddOpen(false);
      toast.success('Added');
      active.reload();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  function remove(item: Ref) {
    Alert.alert(`Delete ${item.name}?`, 'This cannot be undone. Reassign anyone using it first.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await api(`/api/${kind}/${item.id}`, { method: 'DELETE' });
            toast.success('Deleted');
            active.reload();
          } catch (err) {
            toast.error(errorMessage(err));
          }
        },
      },
    ]);
  }

  if (!allowed) {
    return (
      <Screen>
        <StackHeader title="Departments & designations" />
        <EmptyState icon="lock-outline" title="No access" message="You don't have permission to edit departments and designations." />
      </Screen>
    );
  }

  return (
    <Screen scroll bottomInset={spacing.xxxl}>
      <StackHeader
        title="Departments & designations"
        right={
          <IconButton icon="plus" mode="contained-tonal" onPress={() => setAddOpen(true)} />
        }
      />

      <SegmentedControl
        value={kind}
        options={[
          { value: 'departments', label: 'Departments', icon: 'office-building-outline' },
          { value: 'designations', label: 'Designations', icon: 'badge-account-outline' },
        ]}
        onChange={setKind}
      />

      {active.loading && !active.data ? <Loader label="Loading…" /> : null}
      {active.error ? <ErrorState error={active.error} onRetry={active.reload} /> : null}

      <Card padded={false} style={{ marginTop: spacing.lg }}>
        {active.data?.items.length === 0 ? (
          <Text variant="bodySmall" style={{ color: colors.ink3, padding: spacing.lg }}>
            Nothing here yet. Add the first one.
          </Text>
        ) : null}
        {active.data?.items.map((item, index) => (
          <View key={item.id}>
            {index > 0 ? <Divider inset={spacing.lg} /> : null}
            <Row style={styles.row}>
              <Text variant="bodyLarge" style={{ color: colors.ink, flex: 1 }}>
                {item.name}
              </Text>
              <IconButton icon="trash-can-outline" size={19} onPress={() => remove(item)} />
            </Row>
          </View>
        ))}
      </Card>

      <Button mode="text" onPress={() => setAddOpen(true)} style={{ marginTop: spacing.md }} icon="plus">
        Add {kind === 'departments' ? 'department' : 'designation'}
      </Button>

      <Portal>
        <Dialog visible={addOpen} onDismiss={() => setAddOpen(false)} style={{ borderRadius: radius.lg }}>
          <Dialog.Title>New {kind === 'departments' ? 'department' : 'designation'}</Dialog.Title>
          <Dialog.Content>
            <Field label="Name" value={name} onChangeText={setName} autoFocus />
          </Dialog.Content>
          <Dialog.Actions>
            <Button onPress={() => setAddOpen(false)}>Cancel</Button>
            <Button onPress={create} loading={saving}>
              Add
            </Button>
          </Dialog.Actions>
        </Dialog>
      </Portal>

    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { paddingHorizontal: spacing.lg, paddingVertical: spacing.xs, alignItems: 'center' },
});
