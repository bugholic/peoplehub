import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { Button, Text } from 'react-native-paper';

import { DateField, TimeField } from '@/components/date-field';
import {
  Card,
  Field,
  PrimaryButton,
  Row,
  Screen,
  SectionTitle,
  StackHeader,
} from '@/components/ui';
import { useMe } from '@/hooks/use-me';
import { useSync } from '@/hooks/use-sync';
import { errorMessage } from '@/lib/api';
import { isIsoDate, todayIso } from '@/lib/dates';
import { useAppColors, radius, spacing } from '@/theme';
import { useToast } from '@/components/toast';

/** `?date=YYYY-MM-DD` picks the day; a link that arrives while this is open restarts the form for its date. */
export default function RegularizeScreen() {
  const { date } = useLocalSearchParams<{ date?: string }>();
  const today = todayIso();
  const initialDate = date && isIsoDate(date) && date <= today ? date : today;
  return <RegularizeForm key={initialDate} initialDate={initialDate} />;
}

function RegularizeForm({ initialDate }: { initialDate: string }) {
  const colors = useAppColors();
  const sync = useSync();
  const { employeeId, employee } = useMe();

  const [date, setDate] = useState(initialDate);
  const [checkIn, setCheckIn] = useState('09:00');
  const [checkOut, setCheckOut] = useState('18:00');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const toast = useToast();

  async function submit() {
    if (reason.trim().length < 3) {
      toast.error('Add a short reason (at least 3 characters).');
      return;
    }
    if (!employeeId || !employee) {
      toast.error('Your profile is still loading. Try again in a moment.');
      return;
    }
    setSaving(true);
    try {
      const outcome = await sync.submit('regularization.request', {
        date,
        checkIn,
        checkOut,
        reason: reason.trim(),
        employee: {
          id: employeeId,
          name: `${employee.firstName} ${employee.lastName}`.trim(),
          empCode: employee.empCode,
        },
      });
      if (outcome.status === 'failed') {
        await sync.discard(outcome.mutation.id);
        toast.error(outcome.error);
        return;
      }
      if (outcome.status === 'queued') toast.info("Correction saved. It will sync when you're online.");
      else toast.success('Correction requested. Your manager will review it.');
      router.back();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen scroll bottomInset={spacing.xxxl}>
      <StackHeader title="Fix a missed check-in" />

      <Text variant="bodySmall" style={{ color: colors.ink2 }}>
        Forgot to punch? Send the correct times to your manager for approval.
      </Text>

      <SectionTitle>Day</SectionTitle>
      <Card>
        <View style={{ gap: spacing.md }}>
          <DateField label="Date" value={date} onChange={setDate} maximumDate={todayIso()} />
          <Row gap={spacing.md}>
            <View style={{ flex: 1 }}>
              <TimeField label="Check-in" value={checkIn} onChange={setCheckIn} />
            </View>
            <View style={{ flex: 1 }}>
              <TimeField label="Check-out" value={checkOut} onChange={setCheckOut} />
            </View>
          </Row>
          {checkOut <= checkIn ? (
            <Text variant="bodySmall" style={{ color: colors.ink3 }}>
              Overnight: check-out is on the next day.
            </Text>
          ) : null}
        </View>
      </Card>

      <SectionTitle>Reason</SectionTitle>
      <Card>
        <Field
          label="What happened?"
          value={reason}
          onChangeText={setReason}
          multiline
          numberOfLines={3}
          style={{ minHeight: 88 }}
        />
      </Card>

      <View style={{ marginTop: spacing.xl, gap: spacing.md }}>
        <PrimaryButton onPress={submit} loading={saving} icon="clock-edit-outline">
          Request correction
        </PrimaryButton>
        <Button mode="text" onPress={() => router.back()} style={{ borderRadius: radius.md }}>
          Cancel
        </Button>
      </View>

    </Screen>
  );
}
