import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Icon, Text } from 'react-native-paper';

import { DeskScene } from '@/components/office-scene';
import { useAppLocation } from '@/hooks/use-app-location';
import { formatDuration, formatMinutes, formatTime } from '@/lib/dates';
import type { OutboxPunch } from '@/lib/punch-outbox';
import type { AttendanceDay, AttendanceLog, Shift } from '@/lib/types';
import { radius, spacing, useAppColors } from '@/theme';

/** How long an org with no shifts configured is expected to work, for the progress bar. */
const DEFAULT_WORKDAY_MINUTES = 9 * 60;
const WORK_MODE_LABEL = { OFFICE: 'Office', REMOTE: 'Remote', HYBRID: 'Hybrid' } as const;
const ROSE = '#f43f5e';
const EMERALD = '#10b981';

/** One line about a punch the server accepted, incl. where it was recorded (the web's punchMessage). */
export function punchMessage(action: 'check-in' | 'check-out', log: AttendanceLog | null): string {
  const session = log?.sessions[log.sessions.length - 1];
  if (action === 'check-in') {
    if (!session) return 'Checked in.';
    return session.workMode === 'OFFICE' ? `Checked in at ${session.office?.name ?? 'the office'}.` : 'Checked in as remote.';
  }
  if (session?.workMode === 'REMOTE') {
    if (log?.checkOutOffice) {
      return `Checked out. This session is recorded as remote, but you checked out at ${log.checkOutOffice.name}. The remote work request went to HR; if you worked from the office, request a correction.`;
    }
    return 'Remote check-out sent to HR. Wrong? Request a correction.';
  }
  if (session?.workMode === 'OFFICE') {
    const at = session.office?.name ?? 'the office';
    if (log?.checkOutMode === 'REMOTE') {
      return `Checked out from ${at}. Your location at check-out was outside the office; if this is wrong, request a correction.`;
    }
    return `Checked out from ${at}. You can check in again.`;
  }
  return 'Checked out. You can check in again any time today.';
}

export function PunchCard({
  day,
  shift,
  busy,
  notice,
  onPunch,
  pendingCount = 0,
  failed = [],
  onSyncNow,
  onDismissFailed,
}: {
  day: AttendanceDay | null;
  shift?: Shift | null;
  busy: boolean;
  /** Result of the punch just made; replaces the remote-request note. */
  notice?: string | null;
  onPunch: () => void;
  /** Punches saved on this device that haven't reached the server yet. */
  pendingCount?: number;
  /** Punches the server refused; shown until dismissed. */
  failed?: OutboxPunch[];
  onSyncNow?: () => void;
  onDismissFailed?: (clientId: string) => void;
}) {
  const colors = useAppColors();
  const detected = useAppLocation();
  const openSince = day?.openSince ?? null;
  const onTheClock = Boolean(openSince);
  const locationLine =
    detected.status === 'locating'
      ? 'Checking your location…'
      : detected.status === 'denied'
        ? 'Location permission is off, so office or remote cannot be detected.'
        : detected.status === 'unavailable'
          ? "Couldn't detect your location."
          : detected.workMode === 'OFFICE'
            ? `At ${detected.office?.name ?? 'the office'} · office`
            : detected.workMode === 'REMOTE'
              ? 'Outside office · remote'
              : null;
  // Kept in state (not read during render), or the React Compiler would memoize the timer.
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!openSince) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [openSince]);

  const checkedOut = !onTheClock && Boolean(day?.checkOut);
  const openSeconds = openSince ? Math.max(0, Math.floor((now - new Date(openSince).getTime()) / 1000)) : 0;
  const workedSeconds = (day?.workedMinutes ?? 0) * 60 + openSeconds;
  const workdaySeconds = (shift?.minutes || DEFAULT_WORKDAY_MINUTES) * 60;
  const progress = Math.min(1, workedSeconds / workdaySeconds);
  const late = day?.lateMinutes ?? 0;

  const tone = !onTheClock
    ? { fill: `${colors.brand}1a`, line: `${colors.brand}66`, text: colors.brand }
    : workedSeconds >= workdaySeconds
      ? { fill: `${EMERALD}26`, line: `${EMERALD}66`, text: colors.good }
      : { fill: `${ROSE}26`, line: `${ROSE}66`, text: colors.bad };

  const note =
    notice ??
    (day?.remoteStatus
      ? day.remoteStatus === 'PENDING'
        ? "Today's remote work request is waiting for HR."
        : `HR ${day.remoteStatus.toLowerCase()} today's remote work.`
      : null);

  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.line }]}>
      <View style={styles.topRow}>
        <View style={[styles.pill, { borderColor: `${colors.ink}33` }]}>
          <Icon source="clock-outline" size={14} color={colors.ink2} />
          <Text variant="labelMedium" style={{ color: colors.ink2 }}>
            {onTheClock ? 'On the clock' : checkedOut ? 'Day closed' : 'Not checked in'}
          </Text>
        </View>
        {day?.workMode ? (
          <View style={[styles.pill, { borderColor: 'transparent', backgroundColor: `${colors.ink}1a` }]}>
            <Icon source="map-marker-outline" size={13} color={colors.ink2} />
            <Text variant="labelSmall" style={{ color: colors.ink2 }}>
              {WORK_MODE_LABEL[day.workMode]}
            </Text>
          </View>
        ) : null}
      </View>

      {locationLine ? (
        <View style={styles.locationRow}>
          <Icon
            source={detected.workMode === 'OFFICE' ? 'office-building-marker-outline' : 'map-marker-outline'}
            size={15}
            color={colors.ink3}
          />
          <Text
            variant="labelSmall"
            accessibilityLiveRegion="polite"
            style={{ color: colors.ink3, flex: 1 }}
          >
            {locationLine}
          </Text>
        </View>
      ) : null}

      <Text variant="labelMedium" style={{ color: colors.ink3, marginTop: spacing.lg }}>
        {onTheClock ? 'Working for' : 'Worked today'}
      </Text>
      <Text variant="displaySmall" adjustsFontSizeToFit numberOfLines={1} style={[styles.timer, { color: colors.ink }]}>
        {onTheClock ? formatDuration(workedSeconds) : formatMinutes(day?.workedMinutes ?? 0)}
      </Text>
      <Text variant="bodySmall" style={{ color: colors.ink3, marginTop: 4 }}>
        {day?.checkIn ? `In ${formatTime(day.checkIn)}` : 'No punch yet'}
        {day?.checkOut ? `  ·  Out ${formatTime(day.checkOut)}` : ''}
      </Text>
      {late > 0 ? (
        <Text variant="labelMedium" style={{ color: colors.warn, marginTop: 4 }}>
          Checked in {late < 60 ? `${late} min` : formatMinutes(late)} late
        </Text>
      ) : null}

      <View style={{ marginTop: spacing.md, gap: 6 }}>
        <View style={[styles.track, { backgroundColor: `${colors.ink}1a` }]}>
          <View style={[styles.fill, { backgroundColor: `${colors.ink}8c`, width: `${progress * 100}%` }]} />
        </View>
        <Text variant="labelSmall" style={{ color: colors.ink3 }}>
          {shift ? `${shift.name} ${shift.startTime}–${shift.endTime}` : 'No shift set'}
        </Text>
      </View>

      <View style={{ marginTop: spacing.lg }}>
        <DeskScene seated={onTheClock} height={112} />
      </View>

      <Button
        mode="outlined"
        onPress={onPunch}
        disabled={busy}
        icon={onTheClock ? 'logout' : 'login'}
        buttonColor={tone.fill}
        textColor={tone.text}
        style={[styles.button, { borderColor: tone.line }]}
        contentStyle={{ height: 48 }}
      >
        {busy ? 'Locating…' : onTheClock ? 'Check out' : checkedOut ? 'Check in again' : 'Check in'}
      </Button>

      {note ? (
        <Text variant="bodySmall" accessibilityLiveRegion="polite" style={{ color: colors.ink3, marginTop: 10 }}>
          {note}
        </Text>
      ) : null}

      {pendingCount > 0 ? (
        <View style={[styles.syncRow, { backgroundColor: colors.warnSoft, borderColor: colors.warnLine }]}>
          <Icon source="cloud-upload-outline" size={16} color={colors.warn} />
          <Text variant="labelMedium" style={{ color: colors.warn, flex: 1 }}>
            {pendingCount === 1
              ? '1 punch saved on this phone, waiting to sync'
              : `${pendingCount} punches saved on this phone, waiting to sync`}
          </Text>
          {onSyncNow ? (
            <Button compact mode="text" textColor={colors.warn} onPress={onSyncNow}>
              Sync now
            </Button>
          ) : null}
        </View>
      ) : null}
      {failed.map((item) => (
        <View key={item.clientId} style={[styles.syncRow, { backgroundColor: colors.badSoft, borderColor: colors.badLine }]}>
          <Icon source="alert-circle-outline" size={16} color={colors.bad} />
          <Text variant="labelMedium" style={{ color: colors.bad, flex: 1 }}>
            {`${item.action === 'check-in' ? 'Check-in' : 'Check-out'} at ${formatTime(item.occurredAt)} wasn't accepted: ${item.lastError ?? 'rejected'}. Use Regularize to fix the day.`}
          </Text>
          {onDismissFailed ? (
            <Button compact mode="text" textColor={colors.bad} onPress={() => onDismissFailed(item.clientId)}>
              Dismiss
            </Button>
          ) : null}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.lg, borderWidth: 1, padding: spacing.xl, overflow: 'hidden' },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  locationRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: spacing.md },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.pill,
  },
  timer: { marginTop: 2, fontVariant: ['tabular-nums'] },
  track: { height: 6, borderRadius: 3, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3 },
  button: { marginTop: spacing.xl, borderRadius: radius.md, borderWidth: 1 },
  syncRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.md,
    paddingLeft: spacing.md,
    paddingVertical: spacing.xs,
    borderWidth: 1,
    borderRadius: radius.md,
  },
});
