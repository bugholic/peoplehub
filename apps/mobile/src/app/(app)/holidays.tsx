import { useState } from 'react';
import { Alert, View } from 'react-native';
import { Button, Dialog, IconButton, Portal, Text } from 'react-native-paper';

import { DateField } from '@/components/date-field';
import {
  Card,
  Divider,
  EmptyState,
  ErrorState,
  Field,
  Loader,
  Row,
  Screen,
  SectionTitle,
  SelectField,
  StackHeader,
} from '@/components/ui';
import { useOnlineApi } from '@/hooks/use-online-api';
import { useLocalQuery } from '@/hooks/use-local-query';
import { useMe } from '@/hooks/use-me';
import { errorMessage } from '@/lib/api';
import { cycleLabel, formatDate, todayIso } from '@/lib/dates';
import type { Holiday, Lookups } from '@/lib/types';
import { useAppColors, radius, spacing } from '@/theme';
import { useToast } from '@/components/toast';

export default function HolidaysScreen() {
  const colors = useAppColors();
  const api = useOnlineApi();
  const { can, employeeId, yearCycle } = useMe();
  const canManage = can('holidays.manage');
  // Years follow the organization's year cycle (e.g. 2026 = Apr 2026 – Mar 2027); step from the current one.
  const [offset, setOffset] = useState(0);
  const year = (yearCycle?.year ?? new Date().getFullYear()) + offset;
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [date, setDate] = useState(todayIso());
  const [locationId, setLocationId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const toast = useToast();

  const holidays = useLocalQuery<{ items: Holiday[] }>(`/api/holidays?year=${year}`, {
    enabled: Boolean(employeeId),
  });
  const lookups = useLocalQuery<Lookups>('/api/lookups', { enabled: canManage });

  async function add() {
    if (!name.trim()) {
      toast.info('Give the holiday a name.');
      return;
    }
    setSaving(true);
    try {
      await api('/api/holidays', {
        method: 'POST',
        body: { name: name.trim(), date, locationId: locationId || null },
      });
      setName('');
      setOpen(false);
      toast.success('Holiday added');
      holidays.reload();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function remove(holiday: Holiday) {
    try {
      await api(`/api/holidays/${holiday.id}`, { method: 'DELETE' });
      toast.success('Holiday removed');
      holidays.reload();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  function confirmRemove(holiday: Holiday) {
    Alert.alert('Remove holiday?', `${holiday.name}, ${formatDate(holiday.date)}`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => remove(holiday) },
    ]);
  }

  return (
    <Screen scroll bottomInset={spacing.xxxl} refreshing={holidays.refreshing} onRefresh={holidays.refresh}>
      <StackHeader
        title="Holidays"
        right={canManage ? <IconButton icon="plus" accessibilityLabel="Add a holiday" onPress={() => setOpen(true)} /> : undefined}
      />

      <Row gap={spacing.sm} style={{ justifyContent: 'space-between' }}>
        <IconButton icon="chevron-left" onPress={() => setOffset((value) => value - 1)} />
        <Text variant="titleMedium" style={{ color: colors.ink }}>
          {cycleLabel(year, yearCycle?.startMonth)}
        </Text>
        <IconButton icon="chevron-right" onPress={() => setOffset((value) => value + 1)} />
      </Row>

      {holidays.loading && !holidays.data ? <Loader label="Loading holidays…" /> : null}
      {holidays.error ? <ErrorState error={holidays.error} onRetry={holidays.reload} /> : null}

      {holidays.data?.items.length === 0 ? (
        <EmptyState
          icon="calendar-blank-outline"
          title="No holidays added for this year"
          message={canManage ? 'Add public and company holidays so attendance marks them correctly.' : 'Nothing has been published yet.'}
        />
      ) : null}

      {holidays.data?.items.length ? (
        <>
          <SectionTitle>Holidays in {cycleLabel(year, yearCycle?.startMonth)}</SectionTitle>
          <Card padded={false}>
            {holidays.data.items.map((holiday, index) => (
              <View key={holiday.id}>
                {index > 0 ? <Divider inset={spacing.lg} /> : null}
                <Row gap={spacing.md} style={{ paddingHorizontal: spacing.lg, paddingVertical: spacing.md }}>
                  <View style={{ flex: 1 }}>
                    <Text variant="bodyLarge" style={{ color: colors.ink }}>
                      {holiday.name}
                    </Text>
                    <Text variant="labelSmall" style={{ color: colors.ink3, marginTop: 1 }}>
                      {formatDate(holiday.date)} · {holiday.location?.name ?? 'All locations'}
                    </Text>
                  </View>
                  {canManage ? (
                    <IconButton
                      icon="trash-can-outline"
                      size={19}
                      iconColor={colors.bad}
                      accessibilityLabel={`Remove ${holiday.name}`}
                      onPress={() => confirmRemove(holiday)}
                    />
                  ) : null}
                </Row>
              </View>
            ))}
          </Card>
        </>
      ) : null}

      <Portal>
        <Dialog visible={open} onDismiss={() => setOpen(false)} style={{ borderRadius: radius.lg }}>
          <Dialog.Title>Add a holiday</Dialog.Title>
          <Dialog.Content>
            <View style={{ gap: spacing.md, marginTop: spacing.sm }}>
              <Field label="Name" value={name} onChangeText={setName} autoFocus />
              <DateField label="Date" value={date} onChange={setDate} />
              <SelectField
                label="Location"
                value={locationId}
                options={[
                  { value: '', label: 'All locations' },
                  ...(lookups.data?.locations ?? []).map((item) => ({ value: item.id, label: item.name })),
                ]}
                onChange={(value) => setLocationId(value || null)}
              />
            </View>
          </Dialog.Content>
          <Dialog.Actions>
            <Button onPress={() => setOpen(false)}>Cancel</Button>
            <Button onPress={add} loading={saving}>
              Add
            </Button>
          </Dialog.Actions>
        </Dialog>
      </Portal>

    </Screen>
  );
}
