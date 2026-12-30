import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, IconButton, Text } from 'react-native-paper';

import { DateField } from '@/components/date-field';
import { useToast } from '@/components/toast';
import {
  Card,
  ErrorState,
  Field,
  Loader,
  Notice,
  PrimaryButton,
  Row,
  Screen,
  SelectField,
  StackHeader,
} from '@/components/ui';
import { useLocalQuery } from '@/hooks/use-local-query';
import { useMe } from '@/hooks/use-me';
import { useOnlineApi } from '@/hooks/use-online-api';
import { useSync } from '@/hooks/use-sync';
import { errorMessage } from '@/lib/api';
import { todayIso } from '@/lib/dates';
import {
  MAX_PARTS,
  dayCount,
  estimateLeaveDays,
  estimatePreview,
  initialParts,
  partsTotal,
  partsValid,
  type DayPart,
  type PartDraft,
} from '@/lib/leave';
import { isPermanentError } from '@/lib/sync/transport';
import type { LeaveBalances, LeavePreview, LeaveType } from '@/lib/types';
import { useAppColors, radius, spacing } from '@/theme';

const PREVIEW_TIMEOUT_MS = 8_000;

/** The server's answer for one selection; `rejected` when it refused it (e.g. dates across two leave years). */
type PreviewResult = { query: string; preview: LeavePreview | null; rejected: string | null };

export default function ApplyLeaveScreen() {
  const colors = useAppColors();
  const api = useOnlineApi();
  const { employeeId, employee, yearCycle } = useMe();
  const sync = useSync();
  const toast = useToast();

  const types = useLocalQuery<{ items: LeaveType[] }>('/api/leave/types', { enabled: Boolean(employeeId) });
  const balances = useLocalQuery<LeaveBalances>('/api/leave/balances', { enabled: Boolean(employeeId) });

  const [typeChoice, setTypeChoice] = useState<string | null>(null);
  const [fromDate, setFromDate] = useState(todayIso);
  const [lastDate, setToDate] = useState(todayIso);
  const [partChoice, setDayPart] = useState<DayPart>('FULL');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);

  const typeList = types.data?.items ?? [];
  const selectedType = typeList.find((type) => type.id === typeChoice) ?? typeList[0] ?? null;
  const leaveTypeId = selectedType?.id ?? null;
  const dayPart = selectedType?.allowHalfDay ? partChoice : 'FULL';
  // Half days are a single date, and the end never precedes the start.
  const toDate = dayPart !== 'FULL' || lastDate < fromDate ? fromDate : lastDate;

  const query = leaveTypeId
    ? `leaveTypeId=${encodeURIComponent(leaveTypeId)}&fromDate=${fromDate}&toDate=${toDate}&dayPart=${dayPart}`
    : null;

  // Working days and balance for the current selection, with a suggested split when the type doesn't cover it.
  const [result, setResult] = useState<PreviewResult | null>(null);
  const { online } = sync.status;
  useEffect(() => {
    if (!query) return;
    const controller = new AbortController();
    let live = true;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const debounce = setTimeout(() => {
      timeout = setTimeout(() => controller.abort(), PREVIEW_TIMEOUT_MS);
      api<LeavePreview>(`/api/leave/requests/preview?${query}`, { signal: controller.signal })
        .then((preview) => live && setResult({ query, preview, rejected: null }))
        .catch(
          (err) =>
            live && setResult({ query, preview: null, rejected: isPermanentError(err) ? errorMessage(err) : null }),
        )
        .finally(() => clearTimeout(timeout));
    }, 250);
    return () => {
      live = false;
      clearTimeout(debounce);
      clearTimeout(timeout);
      controller.abort();
    };
  }, [api, query, online]);

  const current = result && result.query === query ? result : null;
  // Couldn't ask the server: estimate from the cached balances, which only hold the current leave year.
  const inCycle = !yearCycle || (fromDate >= yearCycle.from && fromDate <= yearCycle.to);
  const estimated = Boolean(current && !current.preview && !current.rejected);
  const preview =
    current?.preview ??
    (estimated && leaveTypeId && inCycle && balances.data
      ? estimatePreview({ leaveTypeId, fromDate, toDate, dayPart }, balances.data.balances)
      : null);

  // Combined leave breakdown, tied to the selection it was made for; null = a single-type request.
  const [draft, setDraft] = useState<{ query: string | null; parts: PartDraft[] } | null>(null);
  const parts = preview && !preview.covered && dayPart === 'FULL' && draft?.query === query ? draft.parts : null;
  const setParts = (next: PartDraft[] | null) => setDraft(next && { query, parts: next });
  // Offline the day count is a guess (holidays, week-offs), so a different total doesn't block sending.
  const mismatch = Boolean(parts && preview && !estimated && partsTotal(parts) !== preview.days);

  async function submit() {
    if (reason.trim().length < 3) {
      toast.error('Add a short reason (at least 3 characters).');
      return;
    }
    if (parts && !partsValid(parts)) {
      toast.error('Give each leave type at least 1 whole day.');
      return;
    }
    if (!selectedType || !employeeId || !employee) {
      toast.error('Your profile is still loading. Try again in a moment.');
      return;
    }

    const person = {
      id: employeeId,
      name: `${employee.firstName} ${employee.lastName}`.trim(),
      empCode: employee.empCode,
    };
    const display = (id: string) => {
      const type = typeList.find((item) => item.id === id);
      return { id, name: type?.name ?? 'Leave', code: type?.code ?? '' };
    };

    setSaving(true);
    try {
      // Saved to the phone's outbox first; sent right away when online (server validation errors come back
      // here), otherwise synced in the background.
      const outcome = parts
        ? await sync.submit('leave.applyCombined', {
            fromDate,
            toDate,
            reason: reason.trim(),
            parts: parts.map((part) => ({
              leaveTypeId: part.leaveTypeId,
              days: Number(part.days),
              leaveType: display(part.leaveTypeId),
            })),
            employee: person,
          })
        : await sync.submit('leave.apply', {
            leaveTypeId: selectedType.id,
            fromDate,
            toDate,
            dayPart,
            reason: reason.trim(),
            leaveType: display(selectedType.id),
            employee: person,
            days: preview?.days ?? estimateLeaveDays(fromDate, toDate, dayPart),
          });
      if (outcome.status === 'failed') {
        // Keep the form so they can fix it; the rejected row isn't kept around.
        await sync.discard(outcome.mutation.id);
        toast.error(outcome.error);
        return;
      }
      if (outcome.status === 'queued') {
        toast.info("Leave request saved. It will sync when you're online.");
      } else {
        toast.success(
          parts
            ? 'Request sent. Your manager approves it as one request.'
            : 'Request sent. You’ll see it under My requests.',
        );
      }
      router.back();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen scroll bottomInset={spacing.xxxl}>
      <StackHeader title="New leave request" />

      {types.loading && !types.data ? <Loader label="Loading leave types…" /> : null}
      {types.error ? <ErrorState error={types.error} onRetry={types.reload} /> : null}

      <Card>
        <View style={{ gap: spacing.lg }}>
          <SelectField
            label="Leave type"
            value={leaveTypeId}
            options={typeList.map((type) => ({ value: type.id, label: type.name }))}
            onChange={setTypeChoice}
          />
          <Row gap={spacing.md}>
            <View style={{ flex: 1 }}>
              <DateField label="From" value={fromDate} onChange={setFromDate} />
            </View>
            <View style={{ flex: 1 }}>
              <DateField
                label="To"
                value={toDate}
                onChange={setToDate}
                minimumDate={fromDate}
                disabled={dayPart !== 'FULL'}
              />
            </View>
          </Row>
          <SelectField
            label="Duration"
            value={dayPart}
            options={[
              { value: 'FULL', label: 'Full day(s)' },
              ...(selectedType?.allowHalfDay
                ? [
                    { value: 'FIRST_HALF', label: 'First half (single day)' },
                    { value: 'SECOND_HALF', label: 'Second half (single day)' },
                  ]
                : []),
            ]}
            onChange={(value) => setDayPart(value as DayPart)}
          />

          {current?.rejected ? <Notice kind="warning">{current.rejected}</Notice> : null}
          {preview ? (
            <Text variant="bodySmall" style={{ color: colors.ink3 }}>
              {estimated ? 'About ' : ''}
              {dayCount(preview.days)} of leave
              {preview.available === null ? '' : ` · ${preview.available} available`}
              {estimated ? '. You’re offline, so holidays aren’t counted yet.' : ''}
            </Text>
          ) : null}

          {preview && !preview.covered && dayPart === 'FULL' ? (
            <View style={[styles.combine, { backgroundColor: colors.warnSoft, borderColor: colors.warnLine }]}>
              {parts ? (
                <CombinedEditor
                  parts={parts}
                  preview={preview}
                  mismatch={mismatch}
                  onChange={setParts}
                />
              ) : (
                <>
                  <Text variant="bodyMedium" style={{ color: colors.warn }}>
                    Not enough {selectedType?.name} for {dayCount(preview.days)}. Cover the rest with another leave type.
                  </Text>
                  {preview.balances.length > 1 && leaveTypeId ? (
                    <Button
                      mode="outlined"
                      onPress={() => setParts(initialParts(preview, leaveTypeId))}
                      style={{ alignSelf: 'flex-start', borderRadius: radius.md }}
                    >
                      Combine leave types
                    </Button>
                  ) : null}
                </>
              )}
            </View>
          ) : null}

          <Field
            label="Reason"
            placeholder="A short note for your manager"
            value={reason}
            onChangeText={setReason}
            autoCapitalize="sentences"
            maxLength={500}
            multiline
            numberOfLines={3}
            style={{ minHeight: 88 }}
          />
          <PrimaryButton onPress={submit} loading={saving} disabled={!leaveTypeId || mismatch} icon="send-outline">
            {parts ? 'Send combined request' : 'Send request'}
          </PrimaryButton>
        </View>
      </Card>
    </Screen>
  );
}

function CombinedEditor({
  parts,
  preview,
  mismatch,
  onChange,
}: {
  parts: PartDraft[];
  preview: LeavePreview;
  mismatch: boolean;
  onChange: (parts: PartDraft[] | null) => void;
}) {
  const colors = useAppColors();
  const unused = preview.balances.filter((b) => !parts.some((part) => part.leaveTypeId === b.leaveTypeId));
  const shortfall = preview.suggestion?.shortfall ?? 0;
  const patch = (index: number, change: Partial<PartDraft>) =>
    onChange(parts.map((part, i) => (i === index ? { ...part, ...change } : part)));

  return (
    <>
      <Row style={{ justifyContent: 'space-between' }}>
        <Text variant="titleSmall" style={{ color: colors.warn }}>
          Combined leave
        </Text>
        <Button mode="text" compact textColor={colors.warn} onPress={() => onChange(null)}>
          Use one type
        </Button>
      </Row>
      <Text variant="bodySmall" style={{ color: colors.warn }}>
        Days are taken in this order from the start date. Your manager approves it as one request.
      </Text>
      {parts.map((part, index) => (
        <Row key={part.leaveTypeId} gap={spacing.sm}>
          <View style={{ flex: 1 }}>
            <SelectField
              label={`Leave type ${index + 1}`}
              value={part.leaveTypeId}
              options={preview.balances
                .filter((b) => b.leaveTypeId === part.leaveTypeId || unused.includes(b))
                .map((b) => ({
                  value: b.leaveTypeId,
                  label: `${b.name} ${b.available === null ? '(unpaid)' : `(${b.available} left)`}`,
                }))}
              onChange={(leaveTypeId) => patch(index, { leaveTypeId })}
            />
          </View>
          <Field
            label="Days"
            value={part.days}
            onChangeText={(days) => patch(index, { days: days.replace(/\D/g, '') })}
            keyboardType="number-pad"
            maxLength={3}
            style={{ width: 76 }}
          />
          {parts.length > 2 ? (
            <IconButton
              icon="close"
              size={18}
              accessibilityLabel="Remove"
              onPress={() => onChange(parts.filter((_, i) => i !== index))}
              style={{ margin: 0 }}
            />
          ) : null}
        </Row>
      ))}
      <Row style={{ justifyContent: 'space-between' }}>
        {unused.length > 0 && parts.length < MAX_PARTS ? (
          <Button
            mode="text"
            compact
            icon="plus"
            onPress={() => onChange([...parts, { leaveTypeId: unused[0].leaveTypeId, days: '' }])}
          >
            Add type
          </Button>
        ) : (
          <View />
        )}
        <Text variant="labelLarge" style={{ color: mismatch ? colors.bad : colors.warn }}>
          {partsTotal(parts)} of {dayCount(preview.days)}
        </Text>
      </Row>
      {shortfall > 0 ? (
        <Text variant="bodySmall" style={{ color: colors.bad }}>
          Your balances cover {preview.days - shortfall} of {dayCount(preview.days)}. Shorten the dates or ask HR about
          unpaid leave.
        </Text>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  combine: { borderWidth: 1, borderRadius: radius.md, padding: spacing.md, gap: spacing.md },
});
