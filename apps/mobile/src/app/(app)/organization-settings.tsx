import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { Button, Switch, Text } from 'react-native-paper';

import { BannerImage } from '@/components/hero';
import {
  Card,
  EmptyState,
  ErrorState,
  Field,
  InfoRow,
  Loader,
  PrimaryButton,
  Row,
  Screen,
  SectionTitle,
  SelectField,
  StackHeader,
} from '@/components/ui';
import { WeekOffEditor } from '@/components/week-off-editor';
import { useOnlineApi } from '@/hooks/use-online-api';
import { useLocalQuery } from '@/hooks/use-local-query';
import { useMe } from '@/hooks/use-me';
import { errorMessage } from '@/lib/api';
import { cycleLabel, formatDate, todayIso } from '@/lib/dates';
import { fileForm } from '@/lib/upload';
import { MONTH_NAMES, cycleName, cycleRange, cycleYearOf } from '@/lib/year-cycle';
import { useAppColors, radius, spacing } from '@/theme';
import { useToast } from '@/components/toast';

type OrgSettings = {
  name: string;
  timeZone: string;
  weekOff: string;
  calendarEnabled: boolean;
  bannerUrl: string | null;
  yearStartMonth: number;
};

type CycleChange = { rowsUpdated: number; rowsCreated: number; grantChanges: number };

export default function OrganizationSettingsScreen() {
  const colors = useAppColors();
  const api = useOnlineApi();
  const { isAdmin, can, has, session, refresh: refreshMe } = useMe();
  const allowed = can('org.structure') && has('settings');
  const settings = useLocalQuery<OrgSettings>('/api/organization', { enabled: allowed });

  // Edits are layered over the fetched settings, so the form has no setState-in-effect sync.
  const [draft, setDraft] = useState<Partial<OrgSettings>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const toast = useToast();

  const data = settings.data;
  const name = draft.name ?? data?.name ?? '';
  const timeZone = draft.timeZone ?? data?.timeZone ?? '';
  const weekOff = draft.weekOff ?? data?.weekOff ?? '';
  const calendarEnabled = draft.calendarEnabled ?? data?.calendarEnabled ?? false;
  const savedStartMonth = data?.yearStartMonth ?? 1;
  const startMonth = draft.yearStartMonth ?? savedStartMonth;
  const cycleYear = cycleYearOf(todayIso(), startMonth);
  const cycle = cycleRange(cycleYear, startMonth);
  const bannerUrl = draft.bannerUrl !== undefined ? draft.bannerUrl : (data?.bannerUrl ?? null);

  async function pickBanner() {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      toast.info('Photo library permission is needed to change the banner.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [5, 1],
      quality: 0.85,
    });
    if (result.canceled || !result.assets[0]) return;
    const asset = result.assets[0];

    setBusy('banner');
    try {
      const res = await api<{ bannerUrl: string }>('/api/organization/banner', { method: 'PUT', form: fileForm(asset.uri) });
      setDraft((current) => ({ ...current, bannerUrl: res.bannerUrl }));
      refreshMe();
      toast.success('Banner updated');
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  async function removeBanner() {
    setBusy('banner');
    try {
      await api('/api/organization/banner', { method: 'DELETE' });
      setDraft((current) => ({ ...current, bannerUrl: null }));
      refreshMe();
      toast.success('Banner removed');
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  async function saveName() {
    if (name.trim().length < 2) {
      toast.info('Enter at least 2 characters.');
      return;
    }
    setBusy('name');
    try {
      const res = await api<{ name: string }>('/api/organization/profile', {
        method: 'PATCH',
        body: { name: name.trim() },
        invalidates: ['/api/organization', '/api/me'],
      });
      setDraft((current) => ({ ...current, name: res.name }));
      toast.success('Company name updated');
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  async function patch(body: Partial<OrgSettings>, key: string, message: string) {
    setBusy(key);
    try {
      const { cycleChange, ...saved } = await api<OrgSettings & { cycleChange?: CycleChange }>('/api/organization', {
        method: 'PATCH',
        body,
        // The zone, week-off and year cycle change what most screens show.
        invalidates: ['/api/organization', '/api/me', '/api/leave/', '/api/holidays', '/api/attendance', '/api/calendar'],
      });
      // Only the field just saved: other fields may hold edits that aren't saved yet.
      const keys = Object.keys(body) as (keyof OrgSettings)[];
      setDraft((current) => ({ ...current, ...Object.fromEntries(keys.map((field) => [field, saved[field]])) }));
      toast.success(
        cycleChange
          ? `${message}. ${cycleChange.rowsUpdated} balance(s) updated, ${cycleChange.rowsCreated} created, ${cycleChange.grantChanges} joining-year grant(s) recalculated.`
          : message,
      );
      return true;
    } catch (err) {
      toast.error(errorMessage(err));
      return false;
    } finally {
      setBusy(null);
    }
  }

  async function setCalendarEnabled(value: boolean) {
    setDraft((current) => ({ ...current, calendarEnabled: value }));
    const ok = await patch({ calendarEnabled: value }, 'calendar', value ? 'Calendar enabled' : 'Calendar disabled');
    if (!ok) setDraft((current) => ({ ...current, calendarEnabled: !value }));
  }

  // The server re-keys every leave balance to the new cycle, so spell that out first (same text as the web).
  function confirmCycle() {
    Alert.alert(
      `Switch the year cycle to ${cycleName(startMonth)}?`,
      `Every leave balance is moved onto the new cycle: used days are recounted from approved leave, and the prorated grant in each employee's joining year is recalculated. Holiday lists, leave years and carry-forward follow it from now on. The current year becomes ${cycleLabel(cycleYear, startMonth)} (${formatDate(cycle.from)} – ${formatDate(cycle.to)}).`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Switch cycle',
          onPress: () => void patch({ yearStartMonth: startMonth }, 'cycle', `Year cycle set to ${cycleName(startMonth)}`),
        },
      ],
    );
  }

  if (!allowed) {
    return (
      <Screen>
        <StackHeader title="Organization settings" />
        <EmptyState icon="lock-outline" title="No access" message="You don't have permission to change organization settings." />
      </Screen>
    );
  }

  return (
    <Screen scroll bottomInset={spacing.xxxl}>
      <StackHeader title="Organization settings" />

      {settings.loading && !settings.data ? <Loader label="Loading settings…" /> : null}
      {settings.error ? <ErrorState error={settings.error} onRetry={settings.reload} /> : null}

      {settings.data ? (
        <>
          <Text variant="bodySmall" style={{ color: colors.ink2 }}>
            The company banner fills the top of everyone&apos;s home screen in the mobile app and the headers on the web.
          </Text>

          <SectionTitle>Company banner</SectionTitle>
          <Card padded={false}>
            <View style={[styles.banner, { backgroundColor: colors.night, borderColor: colors.line }]}>
              <BannerImage url={bannerUrl} />
            </View>
            <Row gap={spacing.sm} style={{ padding: spacing.lg }}>
              <PrimaryButton onPress={pickBanner} loading={busy === 'banner'} icon="image-edit-outline" style={{ flex: 1 }}>
                {bannerUrl ? 'Change banner' : 'Upload banner'}
              </PrimaryButton>
              {bannerUrl ? (
                <Button
                  mode="outlined"
                  onPress={removeBanner}
                  disabled={busy === 'banner'}
                  style={{ borderRadius: radius.md }}
                  contentStyle={{ height: 52 }}
                >
                  Remove
                </Button>
              ) : null}
            </Row>
          </Card>

          {/* Renaming is admin-only on the server; other org.structure holders don't get the form. */}
          {isAdmin ? (
            <>
              <SectionTitle>Company name</SectionTitle>
              <Card>
                <Field label="Name" value={name} onChangeText={(value) => setDraft((current) => ({ ...current, name: value }))} />
                <PrimaryButton onPress={saveName} loading={busy === 'name'} style={{ marginTop: spacing.md }} icon="content-save-outline">
                  Save name
                </PrimaryButton>
              </Card>
            </>
          ) : null}

          <SectionTitle>Time zone</SectionTitle>
          <Card>
            <Field
              label="IANA time zone"
              value={timeZone}
              onChangeText={(value) => setDraft((current) => ({ ...current, timeZone: value }))}
              autoCapitalize="none"
              placeholder="Asia/Kolkata"
            />
            <Text variant="labelSmall" style={{ color: colors.ink3, marginTop: spacing.sm }}>
              Drives when a day starts for check-ins, shifts and leave.
            </Text>
            <PrimaryButton
              onPress={() => patch({ timeZone }, 'tz', 'Time zone saved')}
              loading={busy === 'tz'}
              style={{ marginTop: spacing.md }}
              icon="clock-outline"
            >
              Save time zone
            </PrimaryButton>
          </Card>

          <SectionTitle>Weekly off</SectionTitle>
          <Card>
            <WeekOffEditor value={weekOff} onChange={(value) => setDraft((current) => ({ ...current, weekOff: value }))} />
            <Text variant="labelSmall" style={{ color: colors.ink3, marginTop: spacing.sm }}>
              Days nobody works. Offices can override it under Office locations. Time worked on these days counts as overtime.
            </Text>
            <PrimaryButton
              onPress={() => patch({ weekOff }, 'weekoff', 'Weekly off saved')}
              loading={busy === 'weekoff'}
              style={{ marginTop: spacing.md }}
              icon="calendar-week-outline"
            >
              Save weekly off
            </PrimaryButton>
          </Card>

          <SectionTitle>Year cycle</SectionTitle>
          <Card>
            <SelectField
              label="Year starts in"
              value={String(startMonth)}
              options={MONTH_NAMES.map((month, index) => ({ value: String(index + 1), label: month, hint: cycleName(index + 1) }))}
              onChange={(value) => setDraft((current) => ({ ...current, yearStartMonth: Number(value) }))}
            />
            <Text variant="labelSmall" style={{ color: colors.ink3, marginTop: spacing.sm }}>
              Current year: {cycleLabel(cycleYear, startMonth)} ({formatDate(cycle.from)} – {formatDate(cycle.to)}). Leave
              balances, carry-forward and holiday lists follow it.
            </Text>
            <PrimaryButton
              onPress={confirmCycle}
              loading={busy === 'cycle'}
              disabled={startMonth === savedStartMonth}
              style={{ marginTop: spacing.md }}
              icon="calendar-sync-outline"
            >
              Save year cycle
            </PrimaryButton>
          </Card>

          <SectionTitle>Google Calendar</SectionTitle>
          <Card>
            <Row style={{ justifyContent: 'space-between', gap: spacing.md }}>
              <View style={{ flex: 1 }}>
                <Text variant="bodyLarge" style={{ color: colors.ink }}>
                  Let employees show their calendar
                </Text>
                <Text variant="bodySmall" style={{ color: colors.ink2, marginTop: 2 }}>
                  Adds an optional &quot;Upcoming events&quot; card to the home screen.
                </Text>
              </View>
              <Switch value={calendarEnabled} onValueChange={setCalendarEnabled} disabled={busy === 'calendar'} />
            </Row>
          </Card>
          <SectionTitle>Plan</SectionTitle>
          <Card>
            <InfoRow label="Plan" value={session?.plan?.planName ?? '—'} />
          </Card>
        </>
      ) : null}

    </Screen>
  );
}

const styles = StyleSheet.create({
  banner: { height: 132, overflow: 'hidden', borderBottomWidth: StyleSheet.hairlineWidth },
});
