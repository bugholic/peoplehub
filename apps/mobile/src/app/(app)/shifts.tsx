import { useState } from 'react';
import { Alert, View } from 'react-native';
import { Button, Checkbox, IconButton, Text } from 'react-native-paper';

import { TimeField } from '@/components/date-field';
import {
  Card,
  EmptyState,
  ErrorState,
  Field,
  InfoRow,
  Loader,
  Notice,
  PrimaryButton,
  Row,
  Screen,
  SecondaryButton,
  StackHeader,
  StatusPill,
} from '@/components/ui';
import { useLocalQuery } from '@/hooks/use-local-query';
import { useMe } from '@/hooks/use-me';
import { useOnlineApi } from '@/hooks/use-online-api';
import { errorMessage } from '@/lib/api';
import { formatMinutes } from '@/lib/dates';
import { spacing, useAppColors } from '@/theme';

/** A row of GET /api/shifts. */
type AdminShift = {
  id: string;
  name: string;
  startTime: string;
  endTime: string;
  graceMinutes: number;
  halfDayMinutes: number;
  fullDayMinutes: number;
  isDefault: boolean;
  overnight: boolean;
  scheduledMinutes: number;
  employeeCount: number;
};

/** Form state: hour fields are edited as hours ("4.5") and sent as minutes. */
type Draft = {
  id: string | null;
  name: string;
  startTime: string;
  endTime: string;
  grace: string;
  halfDayHours: string;
  fullDayHours: string;
  isDefault: boolean;
};

const EMPTY: Draft = {
  id: null,
  name: '',
  startTime: '09:00',
  endTime: '18:00',
  grace: '15',
  halfDayHours: '4',
  fullDayHours: '8',
  isDefault: false,
};

const hours = (minutes: number) => String(Math.round((minutes / 60) * 100) / 100);
/** Empty or malformed text is NaN (`Number('')` would be 0); accepts a decimal comma. */
const toNumber = (text: string) => (text.trim() ? Number(text.trim().replace(',', '.')) : NaN);

function toDraft(shift: AdminShift): Draft {
  return {
    id: shift.id,
    name: shift.name,
    startTime: shift.startTime,
    endTime: shift.endTime,
    grace: String(shift.graceMinutes),
    halfDayHours: hours(shift.halfDayMinutes),
    fullDayHours: hours(shift.fullDayMinutes),
    isDefault: shift.isDefault,
  };
}

/** Same limits as the API (peoplehub/src/lib/validators.ts, shiftFields). */
function problemWith(draft: Draft): string | null {
  const grace = toNumber(draft.grace);
  const half = toNumber(draft.halfDayHours);
  const full = toNumber(draft.fullDayHours);
  if (!draft.name.trim()) return 'Give the shift a name.';
  if (!Number.isInteger(grace) || grace < 0 || grace > 240) return 'Grace must be a whole number from 0 to 240 minutes.';
  if (!(half >= 0 && half <= 24)) return 'Half day must be from 0 to 24 hours.';
  if (!(full >= 0.25 && full <= 24)) return 'Full day must be from 0.25 to 24 hours.';
  return null;
}

export default function ShiftsScreen() {
  const colors = useAppColors();
  const api = useOnlineApi();
  const me = useMe();
  const allowed = me.can('attendance.manage_shifts');
  const shifts = useLocalQuery<{ items: AdminShift[] }>('/api/shifts', { enabled: allowed });
  const items = shifts.data?.items;

  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  function open(next: Draft) {
    setError(null);
    setMessage(null);
    setDraft(next);
  }

  function cancel() {
    setError(null);
    setDraft(null);
  }

  function set(patch: Partial<Draft>) {
    setDraft((current) => current && { ...current, ...patch });
  }

  /** Runs an online write, then shows `done` or the server's error. */
  async function run(write: () => Promise<unknown>, done: string) {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await write();
      setDraft(null);
      setMessage(done);
      shifts.reload();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  function save() {
    if (!draft) return;
    const problem = problemWith(draft);
    if (problem) {
      setError(problem);
      return;
    }
    const body = {
      name: draft.name.trim(),
      startTime: draft.startTime,
      endTime: draft.endTime,
      graceMinutes: toNumber(draft.grace),
      halfDayMinutes: Math.round(toNumber(draft.halfDayHours) * 60),
      fullDayMinutes: Math.round(toNumber(draft.fullDayHours) * 60),
      // The API doesn't allow unticking the default; only send it when making this one the default.
      ...(draft.isDefault ? { isDefault: true } : {}),
    };
    run(
      () =>
        draft.id
          ? api(`/api/shifts/${draft.id}`, { method: 'PATCH', body })
          : api('/api/shifts', { method: 'POST', body }),
      `${body.name} saved. Changes apply to attendance from the next punch; past days keep their figures.`,
    );
  }

  function makeDefault(shift: AdminShift) {
    run(
      () => api(`/api/shifts/${shift.id}`, { method: 'PATCH', body: { isDefault: true } }),
      `${shift.name} is now the default shift.`,
    );
  }

  function remove(shift: AdminShift) {
    const count = shift.employeeCount;
    const who = count ? ` ${count} ${count === 1 ? 'employee moves' : 'employees move'} to the default shift.` : '';
    Alert.alert(`Delete ${shift.name}?`, `This can't be undone.${who}`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete shift',
        style: 'destructive',
        onPress: () => run(() => api(`/api/shifts/${shift.id}`, { method: 'DELETE' }), `${shift.name} deleted.`),
      },
    ]);
  }

  if (!allowed) {
    return (
      <Screen>
        <StackHeader title="Shifts" />
        {me.loading ? (
          <Loader />
        ) : (
          <EmptyState icon="lock-outline" title="No access" message="Your role doesn't include managing shifts." />
        )}
      </Screen>
    );
  }

  if (draft) {
    const alreadyDefault = items?.find((shift) => shift.id === draft.id)?.isDefault ?? false;
    return (
      <Screen key="form" scroll bottomInset={spacing.xxxl}>
        <StackHeader title={draft.id ? 'Edit shift' : 'New shift'} />
        <Card>
          <View style={{ gap: spacing.md }}>
            <Field
              label="Name"
              placeholder="General, Night…"
              autoCapitalize="sentences"
              maxLength={60}
              value={draft.name}
              onChangeText={(name) => set({ name })}
            />
            <Row gap={spacing.md}>
              <View style={{ flex: 1 }}>
                <TimeField label="Starts" value={draft.startTime} onChange={(startTime) => set({ startTime })} />
              </View>
              <View style={{ flex: 1 }}>
                <TimeField label="Ends" value={draft.endTime} onChange={(endTime) => set({ endTime })} />
              </View>
            </Row>
            {draft.endTime <= draft.startTime ? (
              <Text variant="bodySmall" style={{ color: colors.ink3 }}>
                Overnight: ends the next day.
              </Text>
            ) : null}
            <Field
              label="Grace (min)"
              keyboardType="number-pad"
              value={draft.grace}
              onChangeText={(grace) => set({ grace })}
            />
            <Row gap={spacing.md}>
              <View style={{ flex: 1 }}>
                <Field
                  label="Half day (h)"
                  keyboardType="decimal-pad"
                  value={draft.halfDayHours}
                  onChangeText={(halfDayHours) => set({ halfDayHours })}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Field
                  label="Full day (h)"
                  keyboardType="decimal-pad"
                  value={draft.fullDayHours}
                  onChangeText={(fullDayHours) => set({ fullDayHours })}
                />
              </View>
            </Row>
            {!alreadyDefault ? (
              <Checkbox.Item
                mode="android"
                position="leading"
                label="Default shift for everyone without one"
                labelVariant="bodyMedium"
                labelStyle={{ textAlign: 'left' }}
                style={{ paddingHorizontal: 0 }}
                status={draft.isDefault ? 'checked' : 'unchecked'}
                onPress={() => set({ isDefault: !draft.isDefault })}
              />
            ) : null}
            {error ? <Notice>{error}</Notice> : null}
            <PrimaryButton onPress={save} loading={busy}>
              Save
            </PrimaryButton>
            <Button mode="text" disabled={busy} onPress={cancel}>
              Cancel
            </Button>
          </View>
        </Card>
      </Screen>
    );
  }

  const create = () => open({ ...EMPTY, isDefault: items?.length === 0 });

  return (
    <Screen key="list" scroll bottomInset={spacing.xxxl} refreshing={shifts.refreshing} onRefresh={shifts.refresh}>
      <StackHeader
        title="Shifts"
        right={<IconButton icon="plus" accessibilityLabel="Add shift" disabled={!items} onPress={create} />}
      />
      <View style={{ gap: spacing.md }}>
        <Text variant="bodySmall" style={{ color: colors.ink2 }}>
          A shift sets when the day starts and ends. Check-ins after the grace period count as late, and a finished day
          needs the full-day hours to count as present (half-day hours for a half day). Employees without a shift follow
          the default.
        </Text>
        {error ? <Notice>{error}</Notice> : null}
        {message ? <Notice kind="success">{message}</Notice> : null}
        {shifts.loading && !items ? <Loader label="Loading shifts…" /> : null}
        {shifts.error ? <ErrorState error={shifts.error} onRetry={shifts.reload} /> : null}
        {items?.length === 0 ? (
          <EmptyState
            icon="clock-outline"
            title="No shifts yet"
            message="Without a shift, any check-in counts as a full present day."
            action={
              <PrimaryButton onPress={create} icon="plus">
                Add shift
              </PrimaryButton>
            }
          />
        ) : null}
        {items?.map((shift) => (
          <Card key={shift.id}>
            <Row style={{ justifyContent: 'space-between' }}>
              <Text variant="titleMedium" style={{ color: colors.ink, flex: 1 }}>
                {shift.name}
              </Text>
              {shift.isDefault ? <StatusPill status="APPROVED" label="Default" /> : null}
            </Row>
            <View style={{ marginTop: spacing.sm }}>
              <InfoRow
                label="Timing"
                value={`${shift.startTime}–${shift.endTime} (${formatMinutes(shift.scheduledMinutes)}${shift.overnight ? ', overnight' : ''})`}
              />
              <InfoRow label="Grace" value={`${shift.graceMinutes} min`} />
              <InfoRow
                label="Half / full day"
                value={`${formatMinutes(shift.halfDayMinutes)} / ${formatMinutes(shift.fullDayMinutes)}`}
              />
              <InfoRow
                label="Employees"
                value={shift.isDefault ? `${shift.employeeCount} + unassigned` : String(shift.employeeCount)}
              />
            </View>
            <Row style={{ marginTop: spacing.sm, flexWrap: 'wrap' }}>
              <SecondaryButton disabled={busy} onPress={() => open(toDraft(shift))}>
                Edit
              </SecondaryButton>
              {!shift.isDefault ? (
                <Button mode="text" disabled={busy} onPress={() => makeDefault(shift)}>
                  Make default
                </Button>
              ) : null}
              {!shift.isDefault || items.length === 1 ? (
                <Button mode="text" textColor={colors.bad} disabled={busy} onPress={() => remove(shift)}>
                  Delete
                </Button>
              ) : null}
            </Row>
          </Card>
        ))}
      </View>
    </Screen>
  );
}
