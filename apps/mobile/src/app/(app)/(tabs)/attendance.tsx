import { router, useLocalSearchParams } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Linking, ScrollView, Share, StyleSheet, View, type StyleProp, type TextStyle } from 'react-native';
import { Button, Dialog, Icon, Portal, Text, TouchableRipple } from 'react-native-paper';

import { Avatar } from '@/components/avatar';
import { MonthSwitcher } from '@/components/month-switcher';
import { SyncStatus } from '@/components/sync-status';
import { useToast } from '@/components/toast';
import {
  Card,
  Divider,
  EmptyState,
  ErrorState,
  Header,
  InfoRow,
  Loader,
  Notice,
  PrimaryButton,
  Row,
  Screen,
  SecondaryButton,
  SectionTitle,
  SegmentedControl,
  StatusPill,
} from '@/components/ui';
import { useLocalQuery, type LocalQuery } from '@/hooks/use-local-query';
import { useMe } from '@/hooks/use-me';
import { usePunchSync } from '@/hooks/use-punch-sync';
import { useSync } from '@/hooks/use-sync';
import { errorMessage } from '@/lib/api';
import {
  currentMonth,
  formatDate,
  formatDateLong,
  formatMinutes,
  formatTime,
  todayIso,
  weekdayShort,
} from '@/lib/dates';
import { applyPendingPunches } from '@/lib/punch-overlay';
import { syncEngine } from '@/lib/sync/engine';
import type {
  AttendanceDay,
  AttendanceMonth,
  AttendanceReport,
  AttendanceSummary,
  Regularization,
  RemoteRequest,
} from '@/lib/types';
import { radius, spacing, useAppColors, type AppColors } from '@/theme';

/** Also the `?tab=` values lib/links.ts sends. */
type Tab = 'mine' | 'regularize' | 'remote' | 'report';
/** `locationFlags` is for HR's `scope=all` list. */
type RemoteItem = RemoteRequest & { locationFlags?: string[] };
type Decide = (id: string, approve: boolean) => void;

const MODE_LABEL: Record<string, string> = { OFFICE: 'Office', REMOTE: 'Remote', HYBRID: 'Hybrid' };
const modeLabel = (mode: string) => MODE_LABEL[mode] ?? mode;

/** A correction still in the outbox holds the typed "HH:mm", not an instant. */
const clock = (value: string) => (/^\d{2}:\d{2}$/.test(value) ? value : formatTime(value));

const requestCorrection = (date?: string) =>
  router.push(date ? { pathname: '/attendance/regularize', params: { date } } : '/attendance/regularize');

export default function AttendanceScreen() {
  const me = useMe();
  const { employeeId, can } = me;
  const sync = useSync();
  const toast = useToast();
  const isApprover = can('attendance.approve_team', 'attendance.approve_all');
  const isHr = can('attendance.remote_approve');
  const canReport = can('attendance.report_team', 'attendance.report_all');

  const tabs: { value: Tab; label: string }[] = [
    { value: 'mine', label: 'My attendance' },
    { value: 'regularize', label: 'Regularizations' },
    { value: 'remote', label: 'Remote work' },
    ...(canReport ? [{ value: 'report' as const, label: 'Team report' }] : []),
  ];
  // The route param is the tab state, so a link that arrives while this screen is mounted switches it too.
  const params = useLocalSearchParams<{ tab?: string }>();
  const tab = tabs.find((item) => item.value === params.tab)?.value ?? 'mine';

  const [month, setMonth] = useState(currentMonth());
  const [reportMonth, setReportMonth] = useState(currentMonth());
  // Approvers start on their team's requests, like on the web: that's where the notification link sends them.
  const [regChoice, setRegScope] = useState<'mine' | 'team'>('team');
  const [remoteChoice, setRemoteScope] = useState<'mine' | 'all'>('mine');
  const regScope = isApprover ? regChoice : 'mine';
  const remoteScope = isHr ? remoteChoice : 'mine';
  const [busy, setBusy] = useState<string | null>(null);

  // Read from the local cache. "Mine" lists are prefetched by the sync engine so they open offline.
  const signedIn = Boolean(employeeId);
  const thisMonth = useLocalQuery<AttendanceMonth>(`/api/attendance?month=${currentMonth()}`, {
    enabled: signedIn && tab === 'mine',
  });
  const attendance = useLocalQuery<AttendanceMonth>(`/api/attendance?month=${month}`, {
    enabled: signedIn && tab === 'mine',
  });
  const regularizations = useLocalQuery<{ items: Regularization[] }>(
    `/api/attendance/regularizations?scope=${regScope}`,
    { enabled: signedIn && tab === 'regularize' },
  );
  const remote = useLocalQuery<{ items: RemoteItem[] }>(`/api/attendance/remote-requests?scope=${remoteScope}`, {
    enabled: signedIn && tab === 'remote',
  });
  const report = useLocalQuery<AttendanceReport>(`/api/attendance/report?month=${reportMonth}`, {
    enabled: signedIn && tab === 'report',
  });
  const active = { mine: attendance, regularize: regularizations, remote, report }[tab];

  async function decide(kind: 'regularization.decide' | 'remote.decide', id: string, approve: boolean) {
    setBusy(id);
    try {
      const outcome = await sync.submit(kind, { id, approve });
      if (outcome.status === 'failed') toast.error(outcome.error);
      else if (outcome.status === 'queued')
        toast.info("Decision saved. It will sync when you're online.");
      else toast.success(approve ? 'Approved' : 'Rejected');
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  return (
    <Screen
      scroll
      bottomInset={spacing.xxxl}
      refreshing={active.refreshing}
      onRefresh={() => {
        active.refresh();
        if (tab === 'mine' && month !== currentMonth()) thisMonth.refresh();
      }}
    >
      <Header title="Attendance" subtitle="Your check-ins, corrections and team reports" />
      <SyncStatus style={{ marginBottom: spacing.md }} />
      <SegmentedControl value={tab} options={tabs} onChange={(next) => router.setParams({ tab: next })} scrollable />

      <View style={{ marginTop: spacing.lg, gap: spacing.md }}>
        {!employeeId && me.loading ? <Loader /> : null}
        {!employeeId && me.error ? <ErrorState error={me.error} onRetry={me.reload} /> : null}

        {tab === 'mine' ? (
          <MyAttendance thisMonth={thisMonth} attendance={attendance} month={month} onMonth={setMonth} />
        ) : null}
        {tab === 'regularize' ? (
          <Regularizations
            query={regularizations}
            scope={regScope}
            onScope={isApprover ? setRegScope : undefined}
            busy={busy}
            onDecide={(id, approve) => decide('regularization.decide', id, approve)}
          />
        ) : null}
        {tab === 'remote' ? (
          <RemoteWork
            query={remote}
            scope={remoteScope}
            onScope={isHr ? setRemoteScope : undefined}
            myId={employeeId}
            busy={busy}
            onDecide={(id, approve) => decide('remote.decide', id, approve)}
          />
        ) : null}
        {tab === 'report' ? <TeamReport query={report} month={reportMonth} onMonth={setReportMonth} /> : null}
      </View>
    </Screen>
  );
}

// ---------- My attendance ----------

function MyAttendance({
  thisMonth,
  attendance,
  month,
  onMonth,
}: {
  thisMonth: LocalQuery<AttendanceMonth>;
  attendance: LocalQuery<AttendanceMonth>;
  month: string;
  onMonth: (month: string) => void;
}) {
  const colors = useAppColors();
  const { pending } = usePunchSync();
  const [selected, setSelected] = useState<AttendanceDay | null>(null);
  const todayDate = todayIso();
  const today = applyPendingPunches(thisMonth.data?.days.find((day) => day.date === todayDate) ?? null, pending);
  const summary = attendance.data?.summary;
  const extras = summary ? summaryLine(summary) : '';
  // Newest first, starting today. The web's monthly log runs oldest first.
  const days = (attendance.data?.days ?? [])
    .filter((day) => day.date <= todayDate)
    .sort((a, b) => b.date.localeCompare(a.date));

  return (
    <>
      <TodayBand day={today} />

      <SectionTitle>Monthly log</SectionTitle>
      <MonthSwitcher month={month} onChange={onMonth} />
      {attendance.loading && !attendance.data ? <Loader label="Loading month…" /> : null}
      {attendance.error ? <ErrorState error={attendance.error} onRetry={attendance.reload} /> : null}

      {attendance.data && summary ? (
        <>
          <Row gap={spacing.md}>
            <Stat label="Present" value={String(summary.present)} dot="#10b981" />
            <Stat label="Absent" value={String(summary.absent)} dot="#f43f5e" />
          </Row>
          <Row gap={spacing.md}>
            <Stat label="On leave" value={String(summary.leave)} dot="#0ea5e9" />
            <Stat label="Hours worked" value={formatMinutes(summary.workedMinutes)} dot={colors.marigold} />
          </Row>
          {extras ? <Muted>{extras}</Muted> : null}

          <LogTable
            days={days.map((day) => (day.date === todayDate ? (applyPendingPunches(day, pending) ?? day) : day))}
            today={todayDate}
            onPress={setSelected}
          />
        </>
      ) : null}

      <Card>
        <Text variant="titleMedium" style={{ color: colors.ink }}>
          Fix a missed check-in
        </Text>
        <Muted style={{ marginTop: 2, marginBottom: spacing.md }}>
          Forgot to punch? Send the correct times to your manager for approval.
        </Muted>
        <SecondaryButton icon="calendar-edit" onPress={() => requestCorrection()}>
          Request correction
        </SecondaryButton>
      </Card>

      <DayDialog day={selected} onClose={() => setSelected(null)} />
    </>
  );
}

function summaryLine({ lateDays, earlyExitDays, overtimeMinutes }: AttendanceSummary): string {
  return [
    lateDays > 0 && `${lateDays} late ${lateDays === 1 ? 'arrival' : 'arrivals'}`,
    earlyExitDays > 0 && `${earlyExitDays} early ${earlyExitDays === 1 ? 'exit' : 'exits'}`,
    overtimeMinutes > 0 && `${formatMinutes(overtimeMinutes)} overtime`,
  ]
    .filter(Boolean)
    .join(' · ');
}

/** The web's punch band without its buttons: checking in and out stays on Home. */
function TodayBand({ day }: { day: AttendanceDay | null }) {
  const colors = useAppColors();
  const open = day?.openSince ?? null;
  const cells: { label: string; value: string; pin?: boolean }[] = [
    { label: 'First in', value: formatTime(day?.checkIn) },
    { label: open ? 'In since' : 'Last out', value: formatTime(open ?? day?.checkOut) },
  ];
  if (day?.workMode) cells.push({ label: 'Working from', value: modeLabel(day.workMode), pin: true });

  return (
    <View style={[styles.band, { backgroundColor: colors.night }]}>
      <Row gap={spacing.xxl} align="flex-start" style={{ flexWrap: 'wrap' }}>
        {cells.map((cell) => (
          <View key={cell.label}>
            <Text variant="bodySmall" style={styles.bandLabel}>
              {cell.label}
            </Text>
            <Row gap={4}>
              {cell.pin ? <Icon source="map-marker-outline" size={16} color={colors.marigold} /> : null}
              <Text variant="titleLarge" style={styles.bandValue}>
                {cell.value}
              </Text>
            </Row>
          </View>
        ))}
      </Row>
      {day && day.sessions.length > 1 ? (
        <Row style={{ flexWrap: 'wrap', marginTop: spacing.md }}>
          {day.sessions.map((session) => (
            <View key={session.id} style={styles.bandChip}>
              <Text variant="labelMedium" style={styles.bandChipText}>
                {formatTime(session.checkIn)}–{session.checkOut ? formatTime(session.checkOut) : 'now'}
                {session.workMode ? ` · ${modeLabel(session.workMode)}` : ''}
              </Text>
            </View>
          ))}
        </Row>
      ) : null}
    </View>
  );
}

type Tag = { label: string; color: string; note?: string };

/** Late / early / overtime figures, and who closed or changed the day; `note` is the web's tooltip. */
function dayTags(day: AttendanceDay, colors: AppColors): Tag[] {
  const tags: Tag[] = [];
  if (day.lateMinutes > 0) tags.push({ label: `Late ${formatMinutes(day.lateMinutes)}`, color: colors.warn });
  if (day.earlyExitMinutes > 0)
    tags.push({ label: `Left ${formatMinutes(day.earlyExitMinutes)} early`, color: colors.warn });
  if (day.overtimeMinutes > 0) tags.push({ label: `OT ${formatMinutes(day.overtimeMinutes)}`, color: colors.good });
  if (day.edited)
    tags.push({
      label: 'Edited by admin',
      color: colors.info,
      note: 'Set by an administrator; the reason is in the audit trail.',
    });
  if (day.autoLogout)
    tags.push({
      label: 'Auto-logout',
      color: colors.warn,
      note: 'You were still checked in 6 hours after your shift ended, so the system logged you out from your check-in location. Request a correction if the time is wrong.',
    });
  else if (day.autoClosed)
    tags.push({
      label: 'Auto-closed',
      color: colors.warn,
      note: "You didn't check out; closed by the system. Request a correction if the time is wrong.",
    });
  return tags;
}

/** The web's `Stat`: a coloured dot and label above the figure. */
function Stat({ label, value, dot }: { label: string; value: string; dot: string }) {
  const colors = useAppColors();
  return (
    <Card style={{ flex: 1 }}>
      <Row>
        <View style={[styles.statDot, { backgroundColor: dot }]} />
        <Muted>{label}</Muted>
      </Row>
      <Text variant="headlineSmall" numberOfLines={1} adjustsFontSizeToFit style={[styles.figureText, { color: colors.ink }]}>
        {value}
      </Text>
    </Card>
  );
}

/** Fixed widths keep header and rows aligned; like the web's table it is wider than a phone and scrolls sideways. */
const COLUMNS = [
  { label: 'Date', width: 168 },
  { label: 'Status', width: 132 },
  { label: 'Mode', width: 184 },
  { label: 'First in', width: 88 },
  { label: 'Last out', width: 124 },
  { label: 'Worked', width: 176 },
] as const;

/** The web's monthly log table (attendance/page.tsx). Tapping a row opens the day, where the web has tooltips. */
function LogTable({
  days,
  today,
  onPress,
}: {
  days: AttendanceDay[];
  today: string;
  onPress: (day: AttendanceDay) => void;
}) {
  const colors = useAppColors();
  return (
    <Card padded={false} style={{ overflow: 'hidden' }}>
      <ScrollView horizontal>
        <View>
          <View style={[styles.tableRow, { backgroundColor: colors.surface2 }]}>
            {COLUMNS.map((column) => (
              <View key={column.label} style={[styles.headCell, { width: column.width }]}>
                <Text variant="labelMedium" style={{ color: colors.ink3 }}>
                  {column.label}
                </Text>
              </View>
            ))}
          </View>
          {days.map((day) => (
            <View key={day.date}>
              <Divider />
              <TouchableRipple
                onPress={() => onPress(day)}
                accessibilityRole="button"
                style={day.date === today ? { backgroundColor: colors.brandSoft } : undefined}
              >
                <View style={styles.tableRow}>
                  {dayCells(day, colors).map((cell, index) => (
                    <View key={COLUMNS[index].label} style={[styles.cell, { width: COLUMNS[index].width }]}>
                      {cell}
                    </View>
                  ))}
                </View>
              </TouchableRipple>
            </View>
          ))}
        </View>
      </ScrollView>
    </Card>
  );
}

/** One cell per entry in COLUMNS, in the same order. */
function dayCells(day: AttendanceDay, colors: AppColors): ReactNode[] {
  const tags = dayTags(day, colors);
  const value = (text: string) => (
    <Text variant="bodyMedium" style={[styles.figureText, { color: colors.ink2 }]}>
      {text}
    </Text>
  );
  const marks = (list: Tag[]) =>
    list.map((tag) => (
      <Text key={tag.label} variant="labelSmall" style={{ color: tag.color }}>
        {tag.label}
      </Text>
    ));

  return [
    <Row key="date">
      <Text variant="labelLarge" style={{ color: colors.ink }}>
        {formatDate(day.date)}
      </Text>
      <Muted>{weekdayShort(day.date)}</Muted>
    </Row>,
    <Row key="status">
      <StatusPill status={day.status} />
    </Row>,
    day.workMode ? (
      <Row key="mode">
        <StatusPill status={day.workMode} label={modeLabel(day.workMode)} />
        {day.remoteStatus ? <Muted>HR {day.remoteStatus.toLowerCase()}</Muted> : null}
      </Row>
    ) : (
      <Muted key="mode">—</Muted>
    ),
    value(formatTime(day.checkIn)),
    <View key="out">
      {value(day.openSince ? 'On the clock' : formatTime(day.checkOut))}
      {marks(tags.filter((tag) => tag.note))}
    </View>,
    <View key="worked">
      <Row gap={6}>
        {value(day.workedMinutes ? formatMinutes(day.workedMinutes) : '—')}
        {day.sessions.length > 1 ? <Muted>({day.sessions.length} sessions)</Muted> : null}
      </Row>
      <Row style={{ flexWrap: 'wrap' }}>{marks(tags.filter((tag) => !tag.note))}</Row>
    </View>,
  ];
}

function DayDialog({ day, onClose }: { day: AttendanceDay | null; onClose: () => void }) {
  const colors = useAppColors();
  const tags = day ? dayTags(day, colors) : [];
  const flags = tags.filter((tag) => !tag.note).map((tag) => tag.label);

  return (
    <Portal>
      <Dialog visible={Boolean(day)} onDismiss={onClose} style={{ borderRadius: radius.lg, maxHeight: '85%' }}>
        <Dialog.Title>{day ? formatDateLong(day.date) : ''}</Dialog.Title>
        <Dialog.ScrollArea style={{ borderColor: 'transparent' }}>
          <ScrollView>
            {day ? (
              <View style={{ gap: spacing.sm }}>
                <Row>
                  <StatusPill status={day.status} />
                  {day.workMode ? <StatusPill status={day.workMode} label={modeLabel(day.workMode)} /> : null}
                </Row>
                <View>
                  <InfoRow label="First in" value={formatTime(day.checkIn)} />
                  <InfoRow label="Last out" value={day.openSince ? 'On the clock' : formatTime(day.checkOut)} />
                  <InfoRow label="Worked" value={day.workedMinutes ? formatMinutes(day.workedMinutes) : '—'} />
                  {day.leaveType ? <InfoRow label="Leave" value={day.leaveType} /> : null}
                  {day.remoteStatus ? (
                    <InfoRow label="Remote work" value={`HR ${day.remoteStatus.toLowerCase()}`} />
                  ) : null}
                  {flags.length > 0 ? <InfoRow label="Shift" value={flags.join(' · ')} /> : null}
                  {day.regularized ? <InfoRow label="Corrected" value="Yes" /> : null}
                </View>
                {tags.map((tag) =>
                  tag.note ? (
                    <View key={tag.label}>
                      <Text variant="labelMedium" style={{ color: tag.color }}>
                        {tag.label}
                      </Text>
                      <Muted>{tag.note}</Muted>
                    </View>
                  ) : null,
                )}
                {day.sessions.length > 0 ? (
                  <View style={{ gap: spacing.xs }}>
                    <Text variant="labelLarge" style={{ color: colors.ink }}>
                      Sessions
                    </Text>
                    {day.sessions.map((session) => (
                      <Muted key={session.id}>
                        {formatTime(session.checkIn)}–{session.checkOut ? formatTime(session.checkOut) : 'now'}
                        {session.workMode ? ` · ${session.office?.name ?? modeLabel(session.workMode)}` : ''}
                      </Muted>
                    ))}
                  </View>
                ) : null}
              </View>
            ) : null}
          </ScrollView>
        </Dialog.ScrollArea>
        <Dialog.Actions>
          <Button onPress={onClose}>Close</Button>
          {day && day.date <= todayIso() ? (
            <Button
              onPress={() => {
                onClose();
                requestCorrection(day.date);
              }}
            >
              Request correction
            </Button>
          ) : null}
        </Dialog.Actions>
      </Dialog>
    </Portal>
  );
}

// ---------- Regularizations ----------

function Regularizations({
  query,
  scope,
  onScope,
  busy,
  onDecide,
}: {
  query: LocalQuery<{ items: Regularization[] }>;
  scope: 'mine' | 'team';
  /** Set for approvers only. */
  onScope?: (scope: 'mine' | 'team') => void;
  busy: string | null;
  onDecide: Decide;
}) {
  const colors = useAppColors();
  const team = scope === 'team';
  return (
    <>
      {onScope ? (
        <SegmentedControl
          value={scope}
          options={[
            { value: 'mine', label: 'Mine' },
            { value: 'team', label: 'My team' },
          ]}
          onChange={onScope}
        />
      ) : null}
      {!team ? (
        <SecondaryButton icon="calendar-edit" onPress={() => requestCorrection()}>
          Request correction
        </SecondaryButton>
      ) : null}
      {query.loading && !query.data ? <Loader label="Loading corrections…" /> : null}
      {query.error ? <ErrorState error={query.error} onRetry={query.reload} /> : null}
      {query.data?.items.length === 0 ? (
        <EmptyState
          icon="calendar-check-outline"
          title="No correction requests"
          message={
            team ? "Your team hasn't asked for any corrections." : 'Requests you make from My attendance show up here.'
          }
        />
      ) : null}
      {query.data?.items.map((item) => (
        <Card key={item.id}>
          <Row gap={spacing.md} align="flex-start">
            {team ? <Avatar name={item.employee.name} size={40} /> : null}
            <View style={{ flex: 1, gap: 2 }}>
              <Text variant="titleSmall" style={{ color: colors.ink }}>
                {team ? item.employee.name : formatDate(item.date)}
              </Text>
              {team ? <Muted>for {formatDate(item.date)}</Muted> : null}
              <Text variant="bodyMedium" style={{ color: colors.ink2 }}>
                {clock(item.checkIn)}–{clock(item.checkOut)}
              </Text>
              <Muted>{item.reason}</Muted>
              {item.decisionNote ? <Muted>Note: {item.decisionNote}</Muted> : null}
            </View>
            <StatusPill status={item.status} />
          </Row>
          {team && item.status === 'PENDING' ? (
            <DecisionButtons id={item.id} disabled={busy === item.id} onDecide={onDecide} />
          ) : null}
        </Card>
      ))}
    </>
  );
}

// ---------- Remote work ----------

const mapLink = (lat: number, lon: number) =>
  `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=16/${lat}/${lon}`;

function RemoteWork({
  query,
  scope,
  onScope,
  myId,
  busy,
  onDecide,
}: {
  query: LocalQuery<{ items: RemoteItem[] }>;
  scope: 'mine' | 'all';
  /** Set for HR only. */
  onScope?: (scope: 'mine' | 'all') => void;
  myId: string | null;
  busy: string | null;
  onDecide: Decide;
}) {
  const colors = useAppColors();
  const all = scope === 'all';
  return (
    <>
      {onScope ? (
        <SegmentedControl
          value={scope}
          options={[
            { value: 'mine', label: 'Mine' },
            { value: 'all', label: 'HR review' },
          ]}
          onChange={onScope}
        />
      ) : null}
      {query.loading && !query.data ? <Loader label="Loading remote work…" /> : null}
      {query.error ? <ErrorState error={query.error} onRetry={query.reload} /> : null}
      {query.data?.items.length === 0 ? (
        <EmptyState
          icon="laptop"
          title="No remote work requests"
          message={
            all
              ? 'Remote days show up here when people check out.'
              : 'Checking out of a day outside the office sends HR a request automatically.'
          }
        />
      ) : null}
      {query.data?.items.map((item) => {
        const { latitude, longitude } = item;
        return (
          <Card key={item.id}>
            <Row gap={spacing.md} align="flex-start">
              {all ? <Avatar name={item.employee.name} size={40} /> : null}
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="titleSmall" style={{ color: colors.ink }}>
                  {all ? item.employee.name : formatDate(item.date)}
                </Text>
                {all ? <Muted>{formatDate(item.date)}</Muted> : null}
                <Text variant="bodyMedium" style={{ color: colors.ink2 }}>
                  {formatTime(item.checkIn)}–{formatTime(item.checkOut)} · {formatMinutes(item.workedMinutes)}
                </Text>
                {item.approver ? <Muted>by {item.approver.name}</Muted> : null}
              </View>
              <StatusPill status={item.status} />
            </Row>
            {latitude !== null && longitude !== null ? (
              <Button
                compact
                mode="text"
                icon="map-marker-outline"
                style={{ alignSelf: 'flex-start', marginTop: spacing.xs }}
                onPress={() => Linking.openURL(mapLink(latitude, longitude)).catch(() => undefined)}
              >
                Check-in location
              </Button>
            ) : null}
            {all && item.locationFlags?.length ? (
              <View style={{ marginTop: spacing.sm }}>
                <Notice kind="warning">
                  {`Location looks unusual: ${item.locationFlags.join(', ')}. Advisory; review the check-in point.`}
                </Notice>
              </View>
            ) : null}
            {all && item.status === 'PENDING' && item.employee.id !== myId ? (
              <DecisionButtons id={item.id} disabled={busy === item.id} onDecide={onDecide} />
            ) : null}
          </Card>
        );
      })}
    </>
  );
}

// ---------- Team report ----------

function TeamReport({
  query,
  month,
  onMonth,
}: {
  query: LocalQuery<AttendanceReport>;
  month: string;
  onMonth: (month: string) => void;
}) {
  const colors = useAppColors();
  const toast = useToast();
  const [sharing, setSharing] = useState(false);

  async function shareCsv() {
    setSharing(true);
    try {
      const csv = await syncEngine.onlineText(`/api/attendance/report?month=${month}&format=csv`);
      await Share.share({ message: csv, title: `attendance-${month}.csv` });
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSharing(false);
    }
  }

  return (
    <>
      <MonthSwitcher month={month} onChange={onMonth} />
      <SecondaryButton icon="share-variant-outline" disabled={sharing} onPress={shareCsv}>
        {sharing ? 'Preparing…' : 'Share CSV'}
      </SecondaryButton>
      {query.loading && !query.data ? <Loader label="Building report…" /> : null}
      {query.error ? <ErrorState error={query.error} onRetry={query.reload} /> : null}
      {query.data?.items.length === 0 ? (
        <EmptyState icon="chart-box-outline" title="No attendance recorded for this month" />
      ) : null}
      {query.data?.items.map((row) => {
        const figures: { label: string; value: string; color?: string }[] = [
          { label: 'Present', value: String(row.present), color: colors.good },
          { label: 'Absent', value: String(row.absent) },
          { label: 'Leave', value: String(row.leave) },
          { label: 'Late', value: row.lateDays ? String(row.lateDays) : '—' },
          { label: 'Worked', value: formatMinutes(row.workedMinutes) },
          { label: 'Overtime', value: row.overtimeMinutes ? formatMinutes(row.overtimeMinutes) : '—' },
        ];
        return (
          <Card key={row.empCode}>
            <Row gap={spacing.md}>
              <Avatar name={row.name} size={36} />
              <View style={{ flex: 1 }}>
                <Text variant="titleSmall" style={{ color: colors.ink }}>
                  {row.name}
                </Text>
                <Muted>{row.empCode}</Muted>
              </View>
            </Row>
            <View style={styles.figures}>
              {figures.map((figure) => (
                <View key={figure.label} style={styles.figure}>
                  <Muted>{figure.label}</Muted>
                  <Text variant="titleSmall" style={{ color: figure.color ?? colors.ink }}>
                    {figure.value}
                  </Text>
                </View>
              ))}
            </View>
          </Card>
        );
      })}
    </>
  );
}

// ---------- Shared ----------

function Muted({ children, style }: { children: ReactNode; style?: StyleProp<TextStyle> }) {
  const colors = useAppColors();
  return (
    <Text variant="bodySmall" style={[{ color: colors.ink3 }, style]}>
      {children}
    </Text>
  );
}

function DecisionButtons({ id, disabled, onDecide }: { id: string; disabled: boolean; onDecide: Decide }) {
  return (
    <Row style={{ marginTop: spacing.md }}>
      <SecondaryButton icon="close" disabled={disabled} onPress={() => onDecide(id, false)} style={{ flex: 1 }}>
        Reject
      </SecondaryButton>
      <PrimaryButton icon="check" disabled={disabled} onPress={() => onDecide(id, true)} style={{ flex: 1 }}>
        Approve
      </PrimaryButton>
    </Row>
  );
}

const styles = StyleSheet.create({
  band: { borderRadius: radius.lg, padding: spacing.xl },
  bandLabel: { color: 'rgba(255,255,255,0.6)' },
  bandValue: { color: '#ffffff' },
  bandChip: {
    borderRadius: radius.md,
    backgroundColor: 'rgba(255,255,255,0.1)',
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  bandChipText: { color: 'rgba(255,255,255,0.8)' },
  statDot: { width: 8, height: 8, borderRadius: 4 },
  figureText: { fontVariant: ['tabular-nums'] },
  tableRow: { flexDirection: 'row', alignItems: 'center' },
  headCell: { paddingHorizontal: spacing.lg, paddingVertical: 10 },
  cell: { paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  figures: { flexDirection: 'row', flexWrap: 'wrap', rowGap: spacing.sm, marginTop: spacing.md },
  figure: { width: '33.33%' },
});
