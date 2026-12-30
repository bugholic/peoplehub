import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Text } from 'react-native-paper';

import { Avatar } from '@/components/avatar';
import { DateField } from '@/components/date-field';
import { SyncStatus } from '@/components/sync-status';
import { useToast } from '@/components/toast';
import {
  Card,
  EmptyState,
  ErrorState,
  Field,
  Header,
  Loader,
  Notice,
  PrimaryButton,
  Row,
  Screen,
  SectionTitle,
  SegmentedControl,
  StatusPill,
} from '@/components/ui';
import { useLocalQuery } from '@/hooks/use-local-query';
import { useMe } from '@/hooks/use-me';
import { useOnlineApi } from '@/hooks/use-online-api';
import { useSync } from '@/hooks/use-sync';
import { errorMessage } from '@/lib/api';
import { cycleLabel, formatDate, isoToDate, todayIso } from '@/lib/dates';
import {
  applicationRange,
  canCancel,
  canReturnEarly,
  groupRequests,
  returnDates,
  typeLabel,
  type LeaveApplication,
} from '@/lib/leave';
import { isLocalId, mutationIdOf } from '@/lib/sync/mutations';
import type { LeaveBalance, LeaveBalances, LeaveRequest } from '@/lib/types';
import { useAppColors, radius, spacing } from '@/theme';

type Tab = 'mine' | 'approvals';
type Requests = { items: LeaveRequest[] };

export default function LeaveScreen() {
  const { employeeId, can } = useMe();
  const canApproveAll = can('leave.approve_all');
  const canTeam = can('leave.approve_team');
  const isApprover = canApproveAll || canTeam;

  // The tab lives in the route params, so a notification link switches it even when this screen is mounted.
  const params = useLocalSearchParams<{ tab?: string }>();
  const tab: Tab = params.tab === 'approvals' && isApprover ? 'approvals' : 'mine';

  // Approvers without the team permission start on "Everyone".
  const [scopeChoice, setScope] = useState<'team' | 'all' | null>(null);
  const scope = canApproveAll ? (scopeChoice ?? (canTeam ? 'team' : 'all')) : 'team';
  const [status, setStatus] = useState<'PENDING' | 'APPROVED'>('PENDING');

  // Read from the local cache, so both tabs open offline.
  const enabled = Boolean(employeeId);
  const balances = useLocalQuery<LeaveBalances>('/api/leave/balances', { enabled });
  const mine = useLocalQuery<Requests>('/api/leave/requests?scope=mine', { enabled });
  const approvals = useLocalQuery<Requests>(`/api/leave/requests?scope=${scope}&status=${status}`, {
    enabled: enabled && isApprover,
  });
  const list = tab === 'approvals' ? approvals : mine;

  return (
    <Screen
      scroll
      bottomInset={120}
      refreshing={list.refreshing || balances.refreshing}
      onRefresh={() => {
        balances.refresh();
        list.refresh();
      }}
    >
      <Header
        title="Leave"
        subtitle="Request time off and keep track of approvals"
        right={
          <Button mode="contained" compact onPress={() => router.push('/leave/apply')} icon="plus">
            Apply
          </Button>
        }
      />

      <SyncStatus style={{ marginBottom: spacing.md }} />

      <MyBalances query={balances} />

      {isApprover ? (
        <SegmentedControl<Tab>
          value={tab}
          options={[
            { value: 'mine', label: 'My requests', icon: 'text-box-outline' },
            { value: 'approvals', label: 'Approvals', icon: 'check-decagram-outline' },
          ]}
          onChange={(next) => router.setParams({ tab: next })}
        />
      ) : (
        <SectionTitle>My requests</SectionTitle>
      )}

      <View style={{ marginTop: isApprover ? spacing.lg : 0, gap: spacing.md }}>
        {tab === 'approvals' ? (
          <>
            {canApproveAll ? (
              <SegmentedControl
                value={scope}
                options={[
                  { value: 'team', label: 'My team' },
                  { value: 'all', label: 'Everyone' },
                ]}
                onChange={setScope}
              />
            ) : null}
            <SegmentedControl
              value={status}
              options={[
                { value: 'PENDING', label: 'Pending' },
                { value: 'APPROVED', label: 'Approved (revoke)' },
              ]}
              onChange={setStatus}
            />
          </>
        ) : null}

        {list.loading && !list.data ? <Loader label="Loading requests…" /> : null}
        {list.error ? <ErrorState error={list.error} onRetry={list.reload} /> : null}
        {list.data && tab === 'mine' ? <MyRequests items={list.data.items} /> : null}
        {list.data && tab === 'approvals' ? <Approvals items={list.data.items} status={status} /> : null}
      </View>
    </Screen>
  );
}

// ── balances ─────────────────────────────────────────────────────────────────

function MyBalances({ query }: { query: ReturnType<typeof useLocalQuery<LeaveBalances>> }) {
  const colors = useAppColors();
  const { yearCycle } = useMe();

  if (query.error) {
    return (
      <View style={{ marginBottom: spacing.lg }}>
        <Notice>Couldn’t load your leave balances: {errorMessage(query.error)}</Notice>
      </View>
    );
  }
  if (!query.data) return query.loading ? <Loader label="Loading balances…" /> : null;
  // Unpaid types have no balance to show.
  const limited = query.data.balances.filter((balance) => !balance.unlimited);
  if (limited.length === 0) return null;

  return (
    <View style={{ marginBottom: spacing.xl }}>
      <Text variant="labelLarge" style={{ color: colors.ink2, marginBottom: spacing.sm }}>
        Your balances · {cycleLabel(query.data.year, yearCycle?.startMonth)}
      </Text>
      <View style={styles.tiles}>
        {limited.map((balance) => (
          <BalanceTile key={balance.leaveTypeId} balance={balance} />
        ))}
      </View>
    </View>
  );
}

function BalanceTile({ balance }: { balance: LeaveBalance }) {
  const colors = useAppColors();
  // Segments are shares of the year's entitlement; clamped so debits past zero don't overflow.
  const total = Math.max(balance.granted, balance.used + balance.pending, 0);
  const share = (n: number) =>
    total > 0 ? (`${Math.min(100, (Math.max(0, n) / total) * 100)}%` as const) : ('0%' as const);

  return (
    <Card padded={false} style={styles.tile}>
      <View style={{ padding: spacing.md, gap: spacing.sm }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <Text variant="labelLarge" numberOfLines={1} style={{ color: colors.ink, flexShrink: 1 }}>
            {balance.name}
          </Text>
          <View style={[styles.code, { backgroundColor: colors.surface2, borderColor: colors.line }]}>
            <Text variant="labelSmall" style={{ color: colors.ink2 }}>
              {balance.code}
            </Text>
          </View>
        </Row>
        <View>
          <Text variant="headlineSmall" style={{ color: balance.available <= 0 ? colors.bad : colors.ink }}>
            {balance.available}
          </Text>
          <Text variant="bodySmall" style={{ color: colors.ink3 }}>
            of {balance.granted} available
          </Text>
        </View>
        <View
          accessible
          accessibilityLabel={`${balance.used} used, ${balance.pending} pending, ${balance.available} available of ${balance.granted}`}
          style={[styles.bar, { backgroundColor: colors.surface2 }]}
        >
          <View style={{ width: share(balance.used), backgroundColor: colors.brand }} />
          <View style={{ width: share(balance.pending), backgroundColor: colors.marigold }} />
        </View>
        <Text variant="bodySmall" style={{ color: colors.ink3 }}>
          {balance.used} used
          {balance.pending > 0 ? ` · ${balance.pending} pending` : ''}
          {balance.carriedForward > 0 ? ` · ${balance.carriedForward} carried` : ''}
        </Text>
      </View>
    </Card>
  );
}

// ── requests ─────────────────────────────────────────────────────────────────

/** Runs one queued write at a time and reports how it went. */
function useLeaveAction() {
  const sync = useSync();
  const toast = useToast();
  const [busyKey, setBusyKey] = useState<string | null>(null);

  async function run(key: string, action: () => ReturnType<typeof sync.submit>, done: string) {
    setBusyKey(key);
    try {
      const outcome = await action();
      if (outcome.status === 'failed') toast.error(outcome.error);
      else if (outcome.status === 'queued') toast.info(`${done}. It will sync when you're online.`);
      else toast.success(done);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusyKey(null);
    }
  }

  return { sync, toast, busyKey, run };
}

function MyRequests({ items }: { items: LeaveRequest[] }) {
  const colors = useAppColors();
  const { employeeId } = useMe();
  const { sync, toast, busyKey, run } = useLeaveAction();
  const today = todayIso();

  async function cancel(app: LeaveApplication) {
    const { lead } = app;
    // Not on the server yet: cancelling just drops the queued application.
    if (isLocalId(lead.id)) {
      try {
        await sync.discard(mutationIdOf(lead.id));
        toast.success('Leave request removed');
      } catch (err) {
        toast.error(errorMessage(err));
      }
      return;
    }
    await run(
      app.key,
      () =>
        sync.submit('leave.cancel', {
          id: lead.id,
          days: lead.days,
          previousStatus: lead.status,
          leaveTypeId: lead.leaveType.id,
          parts: app.parts.map((part) => ({ leaveTypeId: part.leaveType.id, days: part.days, status: part.status })),
          employeeId: employeeId ?? undefined,
          fromDate: app.fromDate,
        }),
      'Leave request cancelled',
    );
  }

  if (items.length === 0) {
    return (
      <EmptyState
        icon="beach"
        title="No leave requests yet"
        message="Requests you send will show up here."
        action={
          <PrimaryButton onPress={() => router.push('/leave/apply')} icon="plus">
            Apply for leave
          </PrimaryButton>
        }
      />
    );
  }

  return groupRequests(items).map((app) => {
    const { lead } = app;
    return (
      <Card key={app.key}>
        <Row gap={spacing.md} align="flex-start">
          <DateTile iso={app.fromDate} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="titleSmall" style={{ color: colors.ink }}>
              {typeLabel(app)}
            </Text>
            <Text variant="bodySmall" style={{ color: colors.ink2 }}>
              {applicationRange(app)}
            </Text>
            <Text variant="bodySmall" numberOfLines={2} style={{ color: colors.ink3 }}>
              {lead.reason}
            </Text>
          </View>
          <StatusPill status={lead.status} />
        </Row>
        {isLocalId(lead.id) ? (
          <Text variant="labelSmall" style={{ color: colors.warn, marginTop: spacing.sm }}>
            Saved on this phone, waiting to sync.
          </Text>
        ) : null}
        {lead.decisionNote ? (
          <Text variant="bodySmall" style={{ color: colors.ink3, marginTop: spacing.sm }}>
            {lead.approver ? `${lead.approver.name}: ` : ''}“{lead.decisionNote}”
          </Text>
        ) : null}
        {canCancel(app, today) ? (
          <Button
            mode="outlined"
            compact
            onPress={() => cancel(app)}
            loading={busyKey === app.key}
            disabled={busyKey === app.key}
            style={styles.action}
          >
            Cancel request
          </Button>
        ) : null}
        {canReturnEarly(app, today) ? <ShortenAction app={app} revoke={false} /> : null}
      </Card>
    );
  });
}

function Approvals({ items, status }: { items: LeaveRequest[]; status: 'PENDING' | 'APPROVED' }) {
  const colors = useAppColors();
  const { sync, busyKey, run } = useLeaveAction();
  const today = todayIso();
  // "Approved" lists ongoing and upcoming leave, so it can be revoked. Grouped first: a combined leave stays
  // whole when some of its parts are already over.
  const apps = groupRequests(items).filter((app) => status === 'PENDING' || app.toDate >= today);

  function decide(app: LeaveApplication, approve: boolean) {
    return run(
      app.key,
      () => sync.submit('leave.decide', { id: app.lead.id, approve }),
      approve ? 'Leave approved' : 'Leave rejected',
    );
  }

  if (apps.length === 0) {
    return status === 'PENDING' ? (
      <EmptyState
        icon="check-decagram-outline"
        title="You’re all caught up"
        message="New requests from your team will appear here."
      />
    ) : (
      <EmptyState
        icon="calendar-blank-outline"
        title="No ongoing or upcoming approved leave"
        message="Approved leave that is ongoing or still to come shows here."
      />
    );
  }

  return apps.map((app) => {
    const { lead } = app;
    const busy = busyKey === app.key;
    return (
      <Card key={app.key}>
        <Row gap={spacing.md} align="flex-start">
          <Avatar name={lead.employee.name} size={40} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="titleSmall" style={{ color: colors.ink }}>
              {lead.employee.name}{' '}
              <Text variant="labelSmall" style={{ color: colors.ink3 }}>
                {lead.employee.empCode}
              </Text>
            </Text>
            <Text variant="bodySmall" style={{ color: colors.ink2 }}>
              {typeLabel(app)}, {applicationRange(app)}
            </Text>
            <Text variant="bodySmall" numberOfLines={3} style={{ color: colors.ink3 }}>
              “{lead.reason}”
            </Text>
          </View>
        </Row>
        {status === 'APPROVED' ? (
          <ShortenAction app={app} revoke />
        ) : (
          <Row gap={spacing.sm} style={{ marginTop: spacing.md }}>
            <Button
              mode="outlined"
              icon="close"
              disabled={busy}
              onPress={() => decide(app, false)}
              style={styles.half}
            >
              Reject
            </Button>
            <Button mode="contained" icon="check" disabled={busy} onPress={() => decide(app, true)} style={styles.half}>
              {app.parts.length > 1 ? 'Approve all' : 'Approve'}
            </Button>
          </Row>
        )}
      </Card>
    );
  });
}

/**
 * Ends approved leave early: everything from the chosen first day back is released and the balance restored.
 * `revoke` = a manager or HR doing it to someone else's leave, with an optional note. Online only.
 */
function ShortenAction({ app, revoke }: { app: LeaveApplication; revoke: boolean }) {
  const colors = useAppColors();
  const api = useOnlineApi();
  const toast = useToast();
  const { earliest, initial } = returnDates(app, revoke, todayIso());
  const [open, setOpen] = useState(false);
  const [returnOn, setReturnOn] = useState(initial);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit() {
    setBusy(true);
    try {
      const result = await api<{ freedDays: number; cancelled: boolean }>(`/api/leave/requests/${app.lead.id}/shorten`, {
        method: 'POST',
        body: { returnOn, note: note.trim() || undefined },
        invalidates: ['/api/leave/requests', '/api/leave/balances', '/api/attendance?'],
      });
      setOpen(false);
      const days = `${result.freedDays} ${result.freedDays === 1 ? 'day' : 'days'} given back`;
      toast.success(`${result.cancelled ? 'Leave cancelled' : revoke ? 'Leave revoked' : 'Leave shortened'}, ${days}`);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <Button
        mode="outlined"
        compact
        onPress={() => {
          setReturnOn(initial);
          setOpen(true);
        }}
        style={styles.action}
      >
        {revoke ? 'Revoke' : 'Return early'}
      </Button>
    );
  }

  return (
    <View style={[styles.shorten, { borderTopColor: colors.line }]}>
      <DateField
        label={revoke ? 'Release leave from' : 'First day back at work'}
        value={returnOn}
        onChange={setReturnOn}
        minimumDate={earliest}
        maximumDate={app.toDate}
      />
      {revoke ? (
        <Field
          label="Note to the employee (optional)"
          value={note}
          onChangeText={setNote}
          maxLength={500}
          autoCapitalize="sentences"
        />
      ) : null}
      <Text variant="bodySmall" style={{ color: colors.ink3 }}>
        {returnOn <= app.fromDate
          ? 'This cancels the whole leave.'
          : `Leave ends on the working day before ${formatDate(returnOn)}; the days after are given back.`}
      </Text>
      <Row gap={spacing.sm}>
        <Button mode="text" disabled={busy} onPress={() => setOpen(false)} style={styles.half}>
          Back
        </Button>
        <Button mode="contained" loading={busy} disabled={busy} onPress={submit} style={styles.half}>
          {revoke ? 'Confirm revoke' : 'Confirm'}
        </Button>
      </Row>
    </View>
  );
}

/** Compact date block: small month, big day number. */
function DateTile({ iso }: { iso: string }) {
  const colors = useAppColors();
  const date = isoToDate(iso);
  return (
    <View style={[styles.dateTile, { backgroundColor: colors.surface2, borderColor: colors.line }]}>
      <Text variant="labelSmall" style={{ color: colors.brandInk }}>
        {date.toLocaleString('en-GB', { month: 'short', timeZone: 'UTC' })}
      </Text>
      <Text variant="titleMedium" style={{ color: colors.ink }}>
        {date.getUTCDate()}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  tile: { flexGrow: 1, flexBasis: '45%' },
  code: { borderWidth: 1, borderRadius: radius.sm, paddingHorizontal: 6, paddingVertical: 1 },
  bar: { flexDirection: 'row', height: 6, borderRadius: radius.pill, overflow: 'hidden' },
  dateTile: {
    width: 48,
    height: 48,
    borderWidth: 1,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  action: { marginTop: spacing.md, alignSelf: 'flex-start', borderRadius: radius.md },
  half: { flex: 1, borderRadius: radius.md },
  shorten: { marginTop: spacing.md, paddingTop: spacing.md, borderTopWidth: 1, gap: spacing.md },
});
