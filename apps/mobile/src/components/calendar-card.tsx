import { useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { Button, Icon, Text } from 'react-native-paper';

import { Card, Divider, Row, SectionTitle } from '@/components/ui';
import { useOnlineApi } from '@/hooks/use-online-api';
import type { AsyncState } from '@/hooks/use-async';
import { errorMessage } from '@/lib/api';
import { authClient, authErrorMessage, oauthCallbackUrl } from '@/lib/auth-client';
import { formatTime, todayIso } from '@/lib/dates';
import type { CalendarEvent, CalendarFeed } from '@/lib/types';
import { useAppColors, radius, spacing } from '@/theme';

const GOOGLE_CALENDAR_SCOPE = 'https://www.googleapis.com/auth/calendar.events.readonly';


/**
 * Optional "Upcoming events" card on the home screen. Asks first: nothing is requested
 * from Google until the person taps Allow; then Google's consent screen (through Better
 * Auth's incremental authorization on their Google account) grants read-only calendar access. Same as the web's dashboard/calendar-card.tsx.
 */
export function CalendarCard({ calendar }: { calendar: AsyncState<CalendarFeed> }) {
  const colors = useAppColors();
  const api = useOnlineApi();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const feed = calendar.data;

  async function setPreference(enabled: boolean) {
    const next = await api<CalendarFeed>('/api/calendar/preference', { method: 'PUT', body: { enabled } });
    calendar.mutate(() => next);
    return next;
  }

  async function connect() {
    setBusy(true);
    setError(null);
    try {
      const next = await setPreference(true);
      if (next.status !== 'needs_permission') return;
      // Connects the Google account, or adds the calendar scope to the connected one. Resolves when the browser closes;
      // the reload then shows events, or keeps asking if the person backed out.
      const { error: refused } = await authClient.linkSocial({
        provider: 'google',
        scopes: [next.scope || GOOGLE_CALENDAR_SCOPE],
        callbackURL: oauthCallbackUrl(),
        errorCallbackURL: oauthCallbackUrl(),
      });
      if (refused) {
        setError(authErrorMessage(refused));
        return;
      }
      calendar.reload();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function decline() {
    setBusy(true);
    setError(null);
    try {
      await setPreference(false);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  if (!feed || feed.status === 'declined' || feed.status === 'disabled') return null;

  return (
    <>
    <SectionTitle
      action={
        feed.status !== 'not_asked' ? (
          <Button compact mode="text" textColor={colors.ink3} onPress={decline} disabled={busy}>
            Turn off
          </Button>
        ) : undefined
      }
    >
      Upcoming events
    </SectionTitle>
    <Card>
      {feed.status === 'not_asked' ? (
        <View style={{ gap: spacing.md }}>
          <Row gap={spacing.md} style={{ alignItems: 'flex-start' }}>
            <View style={[styles.icon, { backgroundColor: colors.brandSoft }]}>
              <Icon source="calendar-month-outline" size={20} color={colors.brandInk} />
            </View>
            <View style={{ flex: 1 }}>
              <Text variant="titleSmall" style={{ color: colors.ink }}>
                Show your calendar here?
              </Text>
              <Text variant="bodySmall" style={{ color: colors.ink2, marginTop: 2 }}>
                Optional. If you allow it, PeoplesHub reads your Google Calendar (read-only) to list your meetings for the
                next 7 days. Nothing is saved, and you can turn it off any time.
              </Text>
            </View>
          </Row>
          <Row gap={spacing.sm} style={{ justifyContent: 'flex-end' }}>
            <Button mode="text" onPress={decline} disabled={busy}>
              Not now
            </Button>
            <Button mode="contained" onPress={connect} loading={busy} disabled={busy}>
              Allow calendar access
            </Button>
          </Row>
        </View>
      ) : null}

      {feed.status === 'needs_permission' ? (
        <View style={{ gap: spacing.sm }}>
          <Text variant="bodySmall" style={{ color: colors.ink2 }}>
            {feed.message ??
              `PeoplesHub needs permission from Google to read your calendar${feed.accountEmail ? ` (${feed.accountEmail})` : ''}.`}
          </Text>
          <Row gap={spacing.sm} style={{ justifyContent: 'flex-end' }}>
            <Button mode="contained" onPress={connect} loading={busy} disabled={busy}>
              Grant access
            </Button>
          </Row>
        </View>
      ) : null}

      {feed.status === 'error' ? (
        <Row gap={spacing.sm}>
          <Text variant="bodySmall" style={{ color: colors.ink2, flex: 1 }}>
            {feed.message ?? "Couldn't load your calendar."}
          </Text>
          <Button mode="text" onPress={calendar.reload}>
            Retry
          </Button>
        </Row>
      ) : null}

      {feed.status === 'connected' ? <EventList events={feed.events} /> : null}

      {error ? (
        <Text variant="bodySmall" style={{ color: colors.bad, marginTop: spacing.sm }}>
          {error}
        </Text>
      ) : null}
    </Card>
    </>
  );
}

const eventDay = (event: CalendarEvent) => (event.allDay ? event.start.slice(0, 10) : todayIso(new Date(event.start)));

function EventList({ events }: { events: CalendarEvent[] }) {
  const colors = useAppColors();
  if (events.length === 0) {
    return (
      <Text variant="bodySmall" style={{ color: colors.ink3 }}>
        Nothing on your calendar for the next 7 days.
      </Text>
    );
  }
  const groups = new Map<string, CalendarEvent[]>();
  for (const event of events) {
    const day = eventDay(event);
    groups.set(day, [...(groups.get(day) ?? []), event]);
  }

  return (
    <View style={{ gap: spacing.lg }}>
      {[...groups].map(([day, list]) => (
        <View key={day}>
          <Text variant="labelSmall" style={[styles.day, { color: colors.ink3 }]}>
            {dayLabel(day)}
          </Text>
          {list.map((event, index) => (
            <View key={event.id}>
              {index > 0 ? <Divider /> : null}
              <EventRow event={event} />
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

function EventRow({ event }: { event: CalendarEvent }) {
  const colors = useAppColors();
  return (
    <Row gap={spacing.md} align="flex-start" style={styles.event}>
      <Text variant="bodySmall" style={[styles.time, { color: colors.ink3 }]}>
        {event.allDay ? 'All day' : `${formatTime(event.start)}–${formatTime(event.end)}`}
      </Text>
      <View style={{ flex: 1 }}>
        <Text
          variant="bodyMedium"
          style={{ color: colors.ink }}
          numberOfLines={1}
          onPress={event.htmlLink ? () => Linking.openURL(event.htmlLink!) : undefined}
        >
          {event.title}
        </Text>
        {event.location ? (
          <Row gap={2}>
            <Icon source="map-marker-outline" size={12} color={colors.ink3} />
            <Text variant="labelSmall" style={{ color: colors.ink3, flex: 1 }} numberOfLines={1}>
              {event.location}
            </Text>
          </Row>
        ) : null}
      </View>
      {event.meetingUrl ? (
        <Button compact mode="outlined" onPress={() => Linking.openURL(event.meetingUrl!)}>
          Join
        </Button>
      ) : null}
    </Row>
  );
}

function dayLabel(day: string) {
  if (day === todayIso()) return 'Today';
  if (day === todayIso(new Date(Date.now() + 86_400_000))) return 'Tomorrow';
  return new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(
    new Date(`${day}T00:00:00Z`),
  );
}

const styles = StyleSheet.create({
  icon: { width: 38, height: 38, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  day: { textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: spacing.xs },
  event: { paddingVertical: spacing.sm },
  time: { width: 96, paddingTop: 2, fontVariant: ['tabular-nums'] },
});
