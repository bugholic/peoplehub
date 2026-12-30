import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Button, Icon, Text } from 'react-native-paper';

import { UpdateCard } from '@/components/app-update';
import { Avatar } from '@/components/avatar';
import { CalendarCard } from '@/components/calendar-card';
import { HeroSheetScreen } from '@/components/hero';
import { DeskSetupScreen } from '@/components/office-scene';
import { PoliciesCard, POLICIES_KEY } from '@/components/policies-card';
import { PunchCard, punchMessage } from '@/components/punch-card';
import { Card, Divider, ErrorState, Notice, Row, Screen, SectionTitle, StatTile } from '@/components/ui';
import { SyncStatus } from '@/components/sync-status';
import { useAppLocation } from '@/hooks/use-app-location';
import { useLocalQuery } from '@/hooks/use-local-query';
import { useMe } from '@/hooks/use-me';
import { usePunchSync } from '@/hooks/use-punch-sync';
import { errorMessage } from '@/lib/api';
import { applyPendingPunches } from '@/lib/punch-overlay';
import { syncEngine } from '@/lib/sync/engine';
import { currentMonth, formatDate, formatMinutes, formatTime, greeting, isoToDate, todayIso } from '@/lib/dates';
import type {
  AttendanceMonth,
  CalendarFeed,
  DepartmentStatus,
  Holiday,
  LeaveBalances,
  PresenceMember,
  ReportsStatus,
} from '@/lib/types';
import { useAppColors, radius, spacing } from '@/theme';
import { useToast } from '@/components/toast';

export default function HomeScreen() {
  const colors = useAppColors();
  const { employee, session, organization, shift, has, loading, error, refresh: refreshMe } = useMe();
  const employeeId = session?.employeeId;
  const month = currentMonth();
  const today = todayIso();
  const hasAttendance = has('attendance');
  const hasLeave = has('leave');
  const hasTeam = hasAttendance || hasLeave;

  // Every card reads the phone's SQLite cache; the sync engine keeps it fresh in the background.
  const attendance = useLocalQuery<AttendanceMonth>(`/api/attendance?month=${month}`, {
    enabled: Boolean(employeeId) && hasAttendance,
  });
  const balances = useLocalQuery<LeaveBalances>('/api/leave/balances', {
    enabled: Boolean(employeeId) && hasLeave,
  });
  const holidays = useLocalQuery<{ items: Holiday[] }>('/api/holidays', {
    enabled: Boolean(employeeId) && hasLeave,
  });
  const calendar = useLocalQuery<CalendarFeed>('/api/calendar', { enabled: Boolean(employeeId) });
  const department = useLocalQuery<DepartmentStatus>('/api/attendance/department', {
    enabled: Boolean(employeeId) && hasTeam,
  });
  const reports = useLocalQuery<ReportsStatus>('/api/attendance/reports', {
    enabled: Boolean(employeeId) && hasTeam && Boolean(employee?.directReports),
  });

  const [punching, setPunching] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const toast = useToast();
  const sync = usePunchSync();
  const detectedLocation = useAppLocation();

  // The server's view of today with punches still queued on this phone applied, so the timer and button are
  // right offline and after a restart.
  const serverToday = attendance.data?.days.find((day) => day.date === today) ?? null;
  const todayDay = useMemo(() => applyPendingPunches(serverToday, sync.pending), [serverToday, sync.pending]);
  const isOpen = Boolean(todayDay?.openSince);

  // A queued punch reached the server. The engine has already written it into the cached month; refetch the rest.
  const { refresh: refreshAttendance } = attendance;
  const { reload: reloadDepartment } = department;
  const { reload: reloadReports } = reports;
  const { subscribe } = sync;
  useEffect(
    () =>
      subscribe(() => {
        refreshAttendance();
        reloadDepartment();
        reloadReports();
      }),
    [subscribe, refreshAttendance, reloadDepartment, reloadReports],
  );

  const upcoming = useMemo(
    () =>
      (holidays.data?.items ?? [])
        .filter((holiday) => holiday.date >= today)
        .sort((a, b) => a.date.localeCompare(b.date))
        .slice(0, 3),
    [holidays.data, today],
  );

  const team = useMemo(() => {
    const mine = reports.data?.members ?? [];
    if (mine.length > 0) return { members: mine, title: 'My team', subtitle: 'Your direct reports, right now' };
    const dept = department.data;
    return {
      members: dept?.members ?? [],
      title: dept?.department?.name ?? 'Your team',
      subtitle: 'Your department, right now',
    };
  }, [reports.data, department.data]);

  async function punch() {
    setPunching(true);
    setNotice(null);
    try {
      const wasOpen = isOpen;
      const outcome = await sync.punch(wasOpen ? 'check-out' : 'check-in');
      if (outcome.status === 'failed') {
        toast.error(outcome.error);
      } else if (outcome.status === 'queued') {
        toast.info(
          `${wasOpen ? 'Check-out' : 'Check-in'} saved. It will sync when you're online.`,
        );
      } else if (outcome.status === 'synced') {
        setNotice(punchMessage(wasOpen ? 'check-out' : 'check-in', outcome.log));
      }
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setPunching(false);
    }
  }

  async function showCalendar() {
    try {
      const next = await syncEngine.online<CalendarFeed>('/api/calendar/preference', {
        method: 'PUT',
        body: { enabled: true },
      });
      calendar.mutate(() => next);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  if (loading && !employee) {
    return <DeskSetupScreen />;
  }
  if (error && !employee) {
    return (
      <Screen>
        <ErrorState error={error} onRetry={refreshMe} />
      </Screen>
    );
  }

  const name = employee ? `${employee.firstName} ${employee.lastName}`.trim() : (session?.name ?? 'there');
  const first = name.split(' ')[0] || 'there';
  const actions: { icon: string; label: string; onPress: () => void }[] = [
    ...(hasLeave ? [{ icon: 'beach', label: 'Apply leave', onPress: () => router.push('/leave/apply') }] : []),
    ...(hasAttendance
      ? [{ icon: 'clock-outline', label: 'Regularize', onPress: () => router.push('/attendance/regularize') }]
      : []),
    ...(has('employees')
      ? [{ icon: 'account-group-outline', label: 'Directory', onPress: () => router.push('/people') }]
      : []),
    ...(has('org_chart') ? [{ icon: 'sitemap-outline', label: 'Org chart', onPress: () => router.push('/org-chart') }] : []),
  ];
  const refreshing =
    attendance.refreshing ||
    balances.refreshing ||
    holidays.refreshing ||
    calendar.refreshing ||
    department.refreshing ||
    reports.refreshing ||
    (loading && Boolean(employee));

  return (
    <HeroSheetScreen
      bannerUrl={organization?.bannerUrl}
      company={organization?.name ?? 'PeoplesHub'}
      greeting={greeting()}
      title={`Hi, ${first}`}
      subtitle={
        employee
          ? [employee.designation?.name, employee.department?.name, employee.empCode].filter(Boolean).join(' · ')
          : undefined
      }
      avatar={
        employee ? (
          <Avatar
            name={name}
            photoUrl={employee.photoUrl}
            size={48}
            onPress={() => router.push(`/employee/${employee.id}`)}
          />
        ) : undefined
      }
      refreshing={refreshing}
      onRefresh={() => {
        detectedLocation.refresh();
        // refresh() ignores a query's `enabled`, so skip what this person's modules don't show.
        if (employeeId) {
          if (hasAttendance) attendance.refresh();
          if (hasLeave) {
            balances.refresh();
            holidays.refresh();
          }
          if (hasTeam) department.refresh();
          if (hasTeam && employee?.directReports) reports.refresh();
          calendar.refresh();
          syncEngine.fetchResource(POLICIES_KEY).catch(() => undefined);
        }
        refreshMe();
      }}
      bottomInset={120}
    >
      {!employee ? (
        <Card>
          <Text variant="titleSmall" style={{ color: colors.ink }}>
            No employee record yet
          </Text>
          <Text variant="bodySmall" style={{ color: colors.ink2, marginTop: 4 }}>
            Your account is signed in, but PeoplesHub could not match it to an employee. Ask an admin to add your email to
            the directory, then pull to refresh.
          </Text>
        </Card>
      ) : (
        <>
          {hasAttendance ? (
            <PunchCard
              day={todayDay}
              shift={shift}
              busy={punching}
              notice={notice}
              onPunch={punch}
              pendingCount={sync.pending.length}
              failed={sync.failed}
              onSyncNow={sync.syncNow}
              onDismissFailed={sync.dismissFailed}
            />
          ) : null}
          <SyncStatus style={{ marginTop: spacing.md }} />
          <UpdateCard style={{ marginTop: spacing.md }} />

          {actions.length > 0 ? (
            <>
              <SectionTitle>Quick actions</SectionTitle>
              <View style={styles.grid}>
                {actions.map((action) => (
                  <QuickAction key={action.label} {...action} />
                ))}
              </View>
            </>
          ) : null}

          {hasAttendance && (attendance.data || attendance.error) ? (
            <>
              <SectionTitle>This month</SectionTitle>
              {attendance.data ? (
                <View style={{ gap: spacing.md }}>
                  <Row gap={spacing.md}>
                    <StatTile label="Present" value={String(attendance.data.summary.present)} icon="check-circle-outline" tone="green" />
                    <StatTile label="Absent" value={String(attendance.data.summary.absent)} icon="close-circle-outline" tone="rose" />
                  </Row>
                  <Row gap={spacing.md}>
                    <StatTile label="Leave" value={String(attendance.data.summary.leave)} icon="beach" tone="brand" />
                    <StatTile
                      label="Worked"
                      value={formatMinutes(attendance.data.summary.workedMinutes)}
                      icon="timer-outline"
                      tone="amber"
                    />
                  </Row>
                </View>
              ) : (
                <Notice>{errorMessage(attendance.error)}</Notice>
              )}
            </>
          ) : null}

          {hasTeam ? (
            <>
              <SectionTitle
                action={has('org_chart') ? <SectionLink label="View all" onPress={() => router.push('/org-chart')} /> : undefined}
              >
                {team.title}
              </SectionTitle>
              <TeamCard title={team.title} subtitle={team.subtitle} members={team.members} loading={department.loading} />
            </>
          ) : null}

          {calendar.data && calendar.data.status !== 'declined' && calendar.data.status !== 'disabled' ? (
            <CalendarCard calendar={calendar} />
          ) : calendar.data?.status === 'declined' ? (
            <>
              <SectionTitle>Upcoming events</SectionTitle>
              <Card>
                <Row style={{ justifyContent: 'space-between' }}>
                  <View style={{ flex: 1 }}>
                    <Text variant="titleSmall" style={{ color: colors.ink }}>
                      Your calendar is hidden
                    </Text>
                    <Text variant="bodySmall" style={{ color: colors.ink2, marginTop: 2 }}>
                      Show your Google Calendar meetings here.
                    </Text>
                  </View>
                  <Button mode="contained-tonal" compact onPress={showCalendar}>
                    Show
                  </Button>
                </Row>
              </Card>
            </>
          ) : null}

          {hasLeave && balances.data ? (
            <>
              <SectionTitle action={<SectionLink label="All balances" onPress={() => router.push('/leave')} />}>
                Leave balances
              </SectionTitle>
              {balances.data.balances.length === 0 ? (
                <Card>
                  <Text variant="bodySmall" style={{ color: colors.ink3 }}>
                    No leave types configured yet.
                  </Text>
                </Card>
              ) : (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  style={styles.balances}
                  contentContainerStyle={styles.balancesContent}
                >
                  {balances.data.balances.map((balance) => (
                    <Card key={balance.leaveTypeId} style={styles.balanceCard}>
                      <View style={styles.balanceTop}>
                        <View style={[styles.codeChip, { backgroundColor: colors.brandSoft }]}>
                          <Text variant="labelSmall" style={{ color: colors.brandInk }}>
                            {balance.code}
                          </Text>
                        </View>
                        <Text variant="headlineSmall" style={{ color: colors.ink }}>
                          {balance.unlimited ? '∞' : balance.available}
                        </Text>
                      </View>
                      <Text variant="bodySmall" style={{ color: colors.ink3 }} numberOfLines={1}>
                        {balance.name}
                      </Text>
                      <Text variant="labelSmall" style={{ color: colors.ink3, marginTop: 2 }}>
                        {balance.unlimited ? 'Unlimited' : `of ${balance.granted} days`}
                      </Text>
                    </Card>
                  ))}
                </ScrollView>
              )}
            </>
          ) : null}

          {hasLeave ? (
            <>
              <SectionTitle action={<SectionLink label="Calendar" onPress={() => router.push('/holidays')} />}>
                Upcoming holidays
              </SectionTitle>
              <Card padded={false}>
                {upcoming.length === 0 ? (
                  <Text variant="bodySmall" style={{ color: colors.ink3, padding: spacing.lg }}>
                    {holidays.loading ? 'Loading…' : 'No holidays left this year.'}
                  </Text>
                ) : (
                  upcoming.map((holiday, index) => (
                    <View key={holiday.id}>
                      {index > 0 ? <Divider inset={spacing.lg} /> : null}
                      <View style={styles.holidayRow}>
                        <View style={[styles.dateChip, { backgroundColor: colors.surface2 }]}>
                          <Text variant="labelSmall" style={{ color: colors.ink3 }}>
                            {formatDate(holiday.date).slice(0, 6)}
                          </Text>
                        </View>
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text variant="bodyMedium" style={{ color: colors.ink }} numberOfLines={1}>
                            {holiday.name}
                          </Text>
                          <Text variant="labelSmall" style={{ color: colors.ink3, marginTop: 2 }}>
                            {weekdayLong(holiday.date)}
                          </Text>
                        </View>
                        <Icon source="party-popper" size={18} color={colors.ink3} />
                      </View>
                    </View>
                  ))
                )}
              </Card>
            </>
          ) : null}

          <SectionTitle>Policies</SectionTitle>
          <PoliciesCard />
        </>
      )}
    </HeroSheetScreen>
  );
}

const weekdayLong = (iso: string) =>
  new Intl.DateTimeFormat('en-GB', { weekday: 'long', timeZone: 'UTC' }).format(isoToDate(iso));

function SectionLink({ label, onPress }: { label: string; onPress: () => void }) {
  const colors = useAppColors();
  return (
    <Text variant="labelMedium" accessibilityRole="link" onPress={onPress} suppressHighlighting style={{ color: colors.brandInk }}>
      {label}
    </Text>
  );
}

const PRESENCE: Record<PresenceMember['status'], { label: string; tone: 'good' | 'warn' | 'muted' }> = {
  IN: { label: 'Checked in', tone: 'good' },
  OUT: { label: 'Checked out', tone: 'warn' },
  NOT_IN: { label: 'Not in yet', tone: 'muted' },
};

function TeamCard({
  title,
  subtitle,
  members,
  loading,
}: {
  title: string;
  subtitle: string;
  members: PresenceMember[];
  loading: boolean;
}) {
  const colors = useAppColors();
  const inCount = members.filter((member) => member.status === 'IN').length;

  return (
    <Card padded={false}>
      <View style={styles.teamHead}>
        <View style={{ flex: 1 }}>
          <Text variant="titleSmall" style={{ color: colors.ink }}>
            {title}
          </Text>
          <Text variant="labelSmall" style={{ color: colors.ink3, marginTop: 1 }}>
            {subtitle}
          </Text>
        </View>
        {members.length ? (
          <Text variant="labelSmall" style={{ color: colors.brandInk }}>
            {inCount} of {members.length} in
          </Text>
        ) : null}
      </View>
      {loading && members.length === 0 ? (
        <Text variant="bodySmall" style={{ color: colors.ink3, paddingHorizontal: spacing.lg, paddingBottom: spacing.lg }}>
          Loading…
        </Text>
      ) : members.length === 0 ? (
        <Text variant="bodySmall" style={{ color: colors.ink3, paddingHorizontal: spacing.lg, paddingBottom: spacing.lg }}>
          No one else here yet.
        </Text>
      ) : (
        <ScrollView nestedScrollEnabled showsVerticalScrollIndicator={false} style={styles.teamList}>
          {members.map((member, index) => {
            const tone = PRESENCE[member.status];
            const dot = tone.tone === 'good' ? '#10b981' : tone.tone === 'warn' ? '#f59e0b' : `${colors.ink3}66`;
            return (
              <View key={member.id}>
                {index > 0 ? <Divider /> : null}
                <Row gap={spacing.md} style={styles.presenceRow}>
                  <Avatar name={member.name} photoUrl={member.photoUrl} size={36} onPress={() => router.push(`/employee/${member.id}`)} />
                  <View style={{ flex: 1 }}>
                    <Text variant="bodyMedium" style={{ color: colors.ink }} numberOfLines={1}>
                      {member.name}
                    </Text>
                    <Text variant="labelSmall" style={{ color: colors.ink3 }} numberOfLines={1}>
                      {member.designation ?? tone.label}
                    </Text>
                  </View>
                  <Row gap={6}>
                    <View style={[styles.dot, { backgroundColor: dot }]} />
                    <Text variant="labelSmall" style={{ color: colors.ink3 }}>
                      {member.status === 'IN' && member.since ? formatTime(member.since) : tone.label}
                    </Text>
                  </Row>
                </Row>
              </View>
            );
          })}
        </ScrollView>
      )}
    </Card>
  );
}

function QuickAction({ icon, label, onPress }: { icon: string; label: string; onPress: () => void }) {
  const colors = useAppColors();
  return (
    <Card onPress={onPress} style={styles.action} padded={false}>
      <View style={{ padding: spacing.lg, gap: spacing.sm }}>
        <View style={[styles.actionIcon, { backgroundColor: colors.surface2 }]}>
          <Icon source={icon} size={20} color={colors.brandInk} />
        </View>
        <Text variant="labelLarge" style={{ color: colors.ink }}>
          {label}
        </Text>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  // Two per row; a lone last one keeps its half width, as in the web grid.
  action: { flexBasis: '45%', flexGrow: 1, maxWidth: '50%' },
  balances: { marginHorizontal: -spacing.lg },
  balancesContent: { gap: spacing.md, paddingHorizontal: spacing.lg },
  teamList: { maxHeight: 320 },
  balanceCard: { width: 148 },
  balanceTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 },
  codeChip: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.pill },
  actionIcon: { width: 40, height: 40, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  holidayRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.lg },
  dateChip: { paddingHorizontal: 8, paddingVertical: 6, borderRadius: radius.md, minWidth: 58, alignItems: 'center' },
  teamHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.lg, paddingBottom: spacing.sm },
  presenceRow: { paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
  dot: { width: 7, height: 7, borderRadius: 4 },
});
