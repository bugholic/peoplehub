import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Text } from 'react-native-paper';

import { BottomSheet } from '@/components/employee/bottom-sheet';
import {
  Card,
  Divider,
  ErrorState,
  Field,
  Loader,
  Notice,
  PrimaryButton,
  Row,
  SectionTitle,
  SegmentedControl,
  SelectField,
} from '@/components/ui';
import { useToast } from '@/components/toast';
import { useLocalQuery } from '@/hooks/use-local-query';
import { useMe } from '@/hooks/use-me';
import { useOnlineApi } from '@/hooks/use-online-api';
import { cycleLabel, formatDate, yearNow } from '@/lib/dates';
import type { LeaveBalance, LeaveBalances } from '@/lib/types';
import { radius, spacing, useAppColors } from '@/theme';
import { errorMessage } from '@/lib/api';

type Adjustment = {
  id: string;
  leaveType: { id: string; name: string; code: string };
  year: number;
  /** Signed: positive credits, negative debits. */
  days: number;
  kind: 'MANUAL' | 'QUOTA_CHANGE' | 'CYCLE_CHANGE';
  reason: string;
  createdBy: { id: string; name: string } | null;
  createdAt: string;
};

const KIND_LABEL: Partial<Record<Adjustment['kind'], string>> = {
  QUOTA_CHANGE: 'Quota change',
  CYCLE_CHANGE: 'Year cycle change',
};

const signed = (days: number) => (days > 0 ? `+${days}` : String(days));

/** Balances for one employee and cycle year, the adjustment history and, with `canAdjust`, a credit/debit sheet. */
export function LeaveBalancesCard({ employeeId, canAdjust }: { employeeId: string; canAdjust: boolean }) {
  const colors = useAppColors();
  const { yearCycle } = useMe();
  const startMonth = yearCycle?.startMonth ?? 1;
  const thisYear = yearCycle?.year ?? yearNow();
  const [offset, setOffset] = useState<'-1' | '0' | '1'>('0');
  const year = thisYear + Number(offset);
  const label = cycleLabel(year, startMonth);
  const [adjusting, setAdjusting] = useState(false);
  const close = useCallback(() => setAdjusting(false), []);

  const query = `employeeId=${encodeURIComponent(employeeId)}&year=${year}`;
  const balances = useLocalQuery<LeaveBalances>(`/api/leave/balances?${query}`);
  const history = useLocalQuery<{ items: Adjustment[] }>(`/api/leave/adjustments?${query}`);
  const types = balances.data?.balances ?? [];

  return (
    <>
      <SectionTitle
        action={
          canAdjust && types.length > 0 ? (
            <Button compact mode="outlined" icon="plus" onPress={() => setAdjusting(true)}>
              Adjust
            </Button>
          ) : null
        }
      >
        Leave balances
      </SectionTitle>

      <SegmentedControl
        value={offset}
        onChange={setOffset}
        options={(['-1', '0', '1'] as const).map((value) => ({
          value,
          label: cycleLabel(thisYear + Number(value), startMonth),
        }))}
      />

      <Card style={{ marginTop: spacing.md }}>
        {balances.error ? (
          <ErrorState error={balances.error} onRetry={balances.reload} />
        ) : !balances.data ? (
          <Loader label="Loading balances…" />
        ) : types.length === 0 ? (
          <Text variant="bodyMedium" style={{ color: colors.ink3 }}>
            No leave types are set up yet.
          </Text>
        ) : (
          types.map((balance, index) => (
            <View key={balance.leaveTypeId}>
              {index > 0 ? <Divider /> : null}
              <BalanceRow balance={balance} />
            </View>
          ))
        )}
      </Card>

      <Text variant="titleSmall" style={{ color: colors.ink2, marginTop: spacing.xl, marginBottom: spacing.sm }}>
        Adjustment history · {label}
      </Text>
      <Card>
        {history.error ? (
          <Notice>{errorMessage(history.error)}</Notice>
        ) : !history.data ? (
          <Text variant="bodyMedium" style={{ color: colors.ink3 }}>
            Loading…
          </Text>
        ) : history.data.items.length === 0 ? (
          <Text variant="bodyMedium" style={{ color: colors.ink3 }}>
            No adjustments this year.
          </Text>
        ) : (
          history.data.items.map((item, index) => (
            <View key={item.id}>
              {index > 0 ? <Divider /> : null}
              <AdjustmentRow item={item} />
            </View>
          ))
        )}
      </Card>

      {adjusting ? (
        <AdjustSheet employeeId={employeeId} year={year} yearLabel={label} balances={types} onClose={close} />
      ) : null}
    </>
  );
}

function BalanceRow({ balance }: { balance: LeaveBalance }) {
  const colors = useAppColors();
  const granted = balance.unlimited
    ? 'Granted —'
    : balance.carriedForward > 0
      ? `Granted ${balance.granted} (${balance.annualGrant} + ${balance.carriedForward} carried)`
      : `Granted ${balance.granted}`;
  return (
    <Row gap={spacing.md} style={styles.row}>
      <View style={styles.flex}>
        <Text variant="bodyLarge" style={{ color: colors.ink }}>
          {balance.name} <Text style={[styles.mono, { color: colors.ink3 }]}>{balance.code}</Text>
        </Text>
        <Text variant="bodySmall" style={{ color: colors.ink3, marginTop: 2 }}>
          {granted} · Used {balance.used} · Pending {balance.pending}
        </Text>
      </View>
      <View style={{ alignItems: 'flex-end' }}>
        <Text variant="titleMedium" style={{ color: colors.ink }}>
          {balance.unlimited ? 'Unlimited' : balance.available}
        </Text>
        <Text variant="labelSmall" style={{ color: colors.ink3 }}>
          available
        </Text>
      </View>
    </Row>
  );
}

function AdjustmentRow({ item }: { item: Adjustment }) {
  const colors = useAppColors();
  const kind = KIND_LABEL[item.kind];
  return (
    <Row gap={spacing.md} align="flex-start" style={styles.row}>
      <View style={styles.flex}>
        <Row gap={spacing.sm} style={{ flexWrap: 'wrap' }}>
          <Text variant="labelLarge" style={{ color: colors.ink }}>
            {item.leaveType.name}
          </Text>
          {kind ? (
            <View style={[styles.badge, { backgroundColor: colors.surface2, borderColor: colors.line }]}>
              <Text variant="labelSmall" style={{ color: colors.ink3 }}>
                {kind}
              </Text>
            </View>
          ) : null}
        </Row>
        <Text variant="bodyMedium" style={{ color: colors.ink2, marginTop: 2 }}>
          {item.reason}
        </Text>
        <Text variant="labelSmall" style={{ color: colors.ink3, marginTop: 2 }}>
          {formatDate(item.createdAt)}
          {item.createdBy ? ` · by ${item.createdBy.name}` : ''}
        </Text>
      </View>
      <Text variant="labelLarge" style={{ color: item.days > 0 ? colors.good : colors.bad }}>
        {signed(item.days)} d
      </Text>
    </Row>
  );
}

function AdjustSheet({
  employeeId,
  year,
  yearLabel,
  balances,
  onClose,
}: {
  employeeId: string;
  year: number;
  yearLabel: string;
  balances: LeaveBalance[];
  onClose: () => void;
}) {
  const api = useOnlineApi();
  const toast = useToast();
  const [leaveTypeId, setLeaveTypeId] = useState(balances[0]?.leaveTypeId ?? '');
  const [direction, setDirection] = useState<'credit' | 'debit'>('credit');
  const [days, setDays] = useState('1');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    const amount = Number(days.replace(',', '.'));
    if (!(amount >= 0.5 && amount <= 365) || !Number.isInteger(amount * 2)) {
      setError('Days must be between 0.5 and 365, in steps of 0.5.');
      return;
    }
    if (reason.trim().length < 3) {
      setError('Add a reason of at least 3 characters.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await api('/api/leave/adjustments', {
        method: 'POST',
        body: { employeeId, leaveTypeId, year, days: direction === 'debit' ? -amount : amount, reason: reason.trim() },
        invalidates: ['/api/leave'],
      });
      toast.success(`Balance ${direction === 'credit' ? 'credited' : 'debited'} by ${amount} day(s).`);
      onClose();
    } catch (err) {
      setError(errorMessage(err));
      setSaving(false);
    }
  }

  return (
    <BottomSheet title="Adjust leave balance" onClose={onClose}>
      <SelectField
        label="Leave type"
        value={leaveTypeId}
        options={balances.map((balance) => ({ value: balance.leaveTypeId, label: `${balance.name} (${balance.code})` }))}
        onChange={setLeaveTypeId}
        disabled={saving}
      />
      <SegmentedControl
        value={direction}
        onChange={setDirection}
        options={[
          { value: 'credit', label: 'Credit (+)' },
          { value: 'debit', label: 'Debit (−)' },
        ]}
      />
      <Field label="Days" value={days} onChangeText={setDays} keyboardType="decimal-pad" disabled={saving} />
      <Field
        label={`Reason (kept in the history for ${yearLabel})`}
        placeholder="e.g. Comp-off for weekend release, 22 Nov"
        value={reason}
        onChangeText={setReason}
        autoCapitalize="sentences"
        multiline
        maxLength={500}
        disabled={saving}
      />
      {error ? <Notice>{error}</Notice> : null}
      <PrimaryButton onPress={submit} loading={saving}>
        {saving ? 'Saving…' : 'Save adjustment'}
      </PrimaryButton>
      <Button mode="text" disabled={saving} onPress={onClose}>
        Cancel
      </Button>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  row: { paddingVertical: spacing.md },
  mono: { fontFamily: 'monospace', fontSize: 12 },
  badge: { borderWidth: 1, borderRadius: radius.sm, paddingHorizontal: 6, paddingVertical: 1 },
});
