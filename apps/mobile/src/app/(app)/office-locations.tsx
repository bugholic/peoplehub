import * as ExpoLocation from 'expo-location';
import { useState } from 'react';
import { Alert, FlatList, Linking, Modal, Pressable, View } from 'react-native';
import { Button, IconButton, List, Text, TextInput } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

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
  SelectField,
  StackHeader,
  StatusPill,
} from '@/components/ui';
import { WeekOffEditor } from '@/components/week-off-editor';
import { useLocalQuery } from '@/hooks/use-local-query';
import { useMe } from '@/hooks/use-me';
import { useOnlineApi } from '@/hooks/use-online-api';
import { errorMessage } from '@/lib/api';
import type { Location } from '@/lib/types';
import { DEFAULT_WEEK_OFF, describeWeekOff, isValidWeekOff } from '@/lib/week-off';
import { spacing, useAppColors } from '@/theme';

/** `timeZone` "" and `weekOff` null = the organization's. */
type Draft = {
  id: string | null;
  name: string;
  latitude: string;
  longitude: string;
  radiusMeters: string;
  timeZone: string;
  weekOff: string | null;
};

const EMPTY: Draft = {
  id: null,
  name: '',
  latitude: '',
  longitude: '',
  radiusMeters: '200',
  timeZone: '',
  weekOff: null,
};

function toDraft(location: Location): Draft {
  return {
    id: location.id,
    name: location.name,
    latitude: location.latitude?.toString() ?? '',
    longitude: location.longitude?.toString() ?? '',
    radiusMeters: String(location.radiusMeters),
    timeZone: location.timeZone ?? '',
    weekOff: location.weekOff ?? null,
  };
}

/** Empty or malformed text is NaN (`Number('')` would be 0); accepts a decimal comma. */
const toNumber = (text: string) => (text.trim() ? Number(text.trim().replace(',', '.')) : NaN);
const zoneLabel = (zone: string) => zone.replaceAll('_', ' ');
const mapLink = (lat: number, lon: number) =>
  `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=17/${lat}/${lon}`;

/** Offered when the phone's JS engine can't list its zones; any other IANA name can still be typed. */
const COMMON_ZONES = [
  'Africa/Cairo',
  'Africa/Johannesburg',
  'Africa/Lagos',
  'Africa/Nairobi',
  'America/Chicago',
  'America/Los_Angeles',
  'America/New_York',
  'America/Sao_Paulo',
  'America/Toronto',
  'Asia/Bahrain',
  'Asia/Colombo',
  'Asia/Dhaka',
  'Asia/Dubai',
  'Asia/Hong_Kong',
  'Asia/Jakarta',
  'Asia/Karachi',
  'Asia/Kathmandu',
  'Asia/Kolkata',
  'Asia/Kuwait',
  'Asia/Manila',
  'Asia/Qatar',
  'Asia/Riyadh',
  'Asia/Singapore',
  'Asia/Tokyo',
  'Australia/Sydney',
  'Europe/Berlin',
  'Europe/London',
  'Europe/Paris',
  'Pacific/Auckland',
];

function timeZoneOptions(): string[] {
  let zones = COMMON_ZONES;
  try {
    if (typeof Intl.supportedValuesOf === 'function') zones = Intl.supportedValuesOf('timeZone');
  } catch {
    // Keep the short list.
  }
  return ['UTC', ...zones.filter((zone) => zone !== 'UTC')];
}

function isTimeZone(value: string): boolean {
  if (!value) return false;
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

/** A searchable list: SelectField's menu isn't virtualized, and there are 400+ zones. */
function TimeZoneField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const colors = useAppColors();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');

  const query = search.trim().replaceAll(' ', '_');
  const matches = open ? timeZoneOptions().filter((zone) => zone.toLowerCase().includes(query.toLowerCase())) : [];
  const typed = open && matches.length === 0 && isTimeZone(query) ? [query] : [];
  const rows = query ? [...matches, ...typed] : ['', ...matches];

  function close() {
    setOpen(false);
    setSearch('');
  }

  return (
    <View>
      <Pressable accessibilityRole="button" accessibilityLabel="Time zone" onPress={() => setOpen(true)}>
        <View pointerEvents="none">
          <Field
            label="Time zone"
            value={value ? zoneLabel(value) : 'Organization default'}
            editable={false}
            right={<TextInput.Icon icon="menu-down" />}
          />
        </View>
      </Pressable>
      <Modal visible={open} animationType="slide" onRequestClose={close}>
        <View style={{ flex: 1, backgroundColor: colors.canvas, paddingTop: insets.top }}>
          <Row style={{ paddingHorizontal: spacing.lg, paddingVertical: spacing.sm }}>
            <View style={{ flex: 1 }}>
              <Field label="Search time zones" value={search} onChangeText={setSearch} autoCorrect={false} autoFocus />
            </View>
            <IconButton icon="close" accessibilityLabel="Close" onPress={close} />
          </Row>
          <FlatList
            data={rows}
            keyExtractor={(zone) => zone || 'default'}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ paddingBottom: insets.bottom + spacing.lg }}
            ListEmptyComponent={
              <EmptyState icon="map-clock-outline" title="No match" message="Try a city, such as Dubai or Asia/Dubai." />
            }
            renderItem={({ item }) => (
              <List.Item
                title={item ? zoneLabel(item) : 'Organization default'}
                right={(props) => (item === value ? <List.Icon {...props} icon="check" /> : null)}
                onPress={() => {
                  onChange(item);
                  close();
                }}
              />
            )}
          />
        </View>
      </Modal>
    </View>
  );
}

/** Same limits as the API (peoplehub/src/lib/validators.ts, locationCreateSchema). */
function problemWith(draft: Draft): string | null {
  if (!draft.name.trim()) return 'A location needs a name.';
  if (Boolean(draft.latitude.trim()) !== Boolean(draft.longitude.trim())) {
    return 'Set latitude and longitude together, or leave both empty.';
  }
  if (draft.latitude.trim()) {
    if (!(Math.abs(toNumber(draft.latitude)) <= 90)) return 'Latitude must be from -90 to 90.';
    if (!(Math.abs(toNumber(draft.longitude)) <= 180)) return 'Longitude must be from -180 to 180.';
  }
  const meters = toNumber(draft.radiusMeters);
  if (!Number.isInteger(meters) || meters < 20 || meters > 5000) {
    return 'Radius must be a whole number from 20 to 5000 metres.';
  }
  if (draft.weekOff !== null && !isValidWeekOff(draft.weekOff)) return 'At least one day must be a working day.';
  return null;
}

export default function OfficeLocationsScreen() {
  const colors = useAppColors();
  const api = useOnlineApi();
  const me = useMe();
  const allowed = me.can('attendance.manage_locations');
  const locations = useLocalQuery<{ items: Location[] }>('/api/locations', { enabled: allowed });
  const items = locations.data?.items;

  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [locating, setLocating] = useState(false);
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
      locations.reload();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function fillCurrentLocation() {
    setLocating(true);
    setError(null);
    try {
      const permission = await ExpoLocation.requestForegroundPermissionsAsync();
      if (permission.status === 'granted') {
        const { coords } = await ExpoLocation.getCurrentPositionAsync({ accuracy: ExpoLocation.Accuracy.High });
        set({ latitude: coords.latitude.toFixed(6), longitude: coords.longitude.toFixed(6) });
      } else {
        setError('Allow location access for the app, or type the coordinates in.');
      }
    } catch {
      setError("Couldn't get your location. Try again, or type the coordinates in.");
    } finally {
      setLocating(false);
    }
  }

  function save(clearGeofence = false) {
    if (!draft) return;
    const next = clearGeofence ? { ...draft, latitude: '', longitude: '' } : draft;
    const problem = problemWith(next);
    if (problem) {
      setError(problem);
      return;
    }
    const isOffice = Boolean(next.latitude.trim());
    const name = next.name.trim();
    const body = {
      name,
      radiusMeters: toNumber(next.radiusMeters),
      timeZone: next.timeZone || null,
      weekOff: next.weekOff,
      latitude: isOffice ? toNumber(next.latitude) : null,
      longitude: isOffice ? toNumber(next.longitude) : null,
    };
    run(
      () =>
        next.id
          ? api(`/api/locations/${next.id}`, { method: 'PATCH', body })
          : api('/api/locations', { method: 'POST', body }),
      isOffice
        ? `${name} saved as an office.`
        : `${name} saved. It isn't an office, so check-ins there count as remote.`,
    );
  }

  function remove(location: Location) {
    Alert.alert(
      `Delete ${location.name}?`,
      "This can't be undone. Employees based here fall back to the organization's time zone and week off, and holidays set only for this location are removed. Past attendance keeps its record.",
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete location',
          style: 'destructive',
          onPress: () =>
            run(
              () =>
                api(`/api/locations/${location.id}`, {
                  method: 'DELETE',
                  // Its own holidays go with it.
                  invalidates: ['/api/locations', '/api/holidays', '/api/lookups', '/api/me', '/api/org-chart'],
                }),
              `${location.name} deleted.`,
            ),
        },
      ],
    );
  }

  if (!allowed) {
    return (
      <Screen>
        <StackHeader title="Office locations" />
        {me.loading ? (
          <Loader />
        ) : (
          <EmptyState
            icon="lock-outline"
            title="No access"
            message="Your role doesn't include managing office locations."
          />
        )}
      </Screen>
    );
  }

  if (draft) {
    return (
      <Screen key="form" scroll bottomInset={spacing.xxxl}>
        <StackHeader title={draft.id ? 'Edit location' : 'New location'} />
        <Card>
          <View style={{ gap: spacing.md }}>
            <Field
              label="Name"
              autoCapitalize="words"
              maxLength={100}
              value={draft.name}
              onChangeText={(name) => set({ name })}
            />
            <Row gap={spacing.md}>
              <View style={{ flex: 1 }}>
                <Field
                  label="Latitude"
                  placeholder="12.971600"
                  keyboardType="numbers-and-punctuation"
                  value={draft.latitude}
                  onChangeText={(latitude) => set({ latitude })}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Field
                  label="Longitude"
                  placeholder="77.594600"
                  keyboardType="numbers-and-punctuation"
                  value={draft.longitude}
                  onChangeText={(longitude) => set({ longitude })}
                />
              </View>
            </Row>
            <SecondaryButton icon="map-marker-outline" disabled={locating || busy} onPress={fillCurrentLocation}>
              {locating ? 'Locating…' : 'Use my current location'}
            </SecondaryButton>
            <Field
              label="Radius (metres)"
              keyboardType="number-pad"
              value={draft.radiusMeters}
              onChangeText={(radiusMeters) => set({ radiusMeters })}
            />
            <TimeZoneField value={draft.timeZone} onChange={(timeZone) => set({ timeZone })} />
            <SelectField
              label="Weekly off"
              value={draft.weekOff === null ? 'default' : 'custom'}
              options={[
                { value: 'default', label: 'Organization default' },
                { value: 'custom', label: 'Different for this location' },
              ]}
              onChange={(choice) => set({ weekOff: choice === 'custom' ? (draft.weekOff ?? DEFAULT_WEEK_OFF) : null })}
            />
            {draft.weekOff !== null ? (
              <WeekOffEditor value={draft.weekOff} disabled={busy} onChange={(weekOff) => set({ weekOff })} />
            ) : null}
            {error ? <Notice>{error}</Notice> : null}
            <PrimaryButton
              onPress={() => save()}
              loading={busy}
              disabled={locating || (draft.weekOff !== null && !isValidWeekOff(draft.weekOff))}
            >
              Save
            </PrimaryButton>
            {draft.id && (draft.latitude || draft.longitude) ? (
              <Button mode="text" disabled={busy} onPress={() => save(true)}>
                Not an office
              </Button>
            ) : null}
            <Button mode="text" disabled={busy} onPress={cancel}>
              Cancel
            </Button>
          </View>
        </Card>
      </Screen>
    );
  }

  return (
    <Screen
      key="list"
      scroll
      bottomInset={spacing.xxxl}
      refreshing={locations.refreshing}
      onRefresh={locations.refresh}
    >
      <StackHeader
        title="Office locations"
        right={<IconButton icon="plus" accessibilityLabel="Add location" onPress={() => open(EMPTY)} />}
      />
      <View style={{ gap: spacing.md }}>
        <Text variant="bodySmall" style={{ color: colors.ink2 }}>
          Check-ins within an office&apos;s radius are logged as office. Anywhere else counts as remote, and checking out
          sends HR a remote work request.
        </Text>
        {error ? <Notice>{error}</Notice> : null}
        {message ? <Notice kind="success">{message}</Notice> : null}
        {locations.loading && !items ? <Loader label="Loading locations…" /> : null}
        {locations.error ? <ErrorState error={locations.error} onRetry={locations.reload} /> : null}
        {items?.length === 0 ? (
          <EmptyState
            icon="office-building-marker-outline"
            title="No locations yet"
            message="Add your office so check-ins there count as office days."
            action={
              <PrimaryButton onPress={() => open(EMPTY)} icon="plus">
                Add location
              </PrimaryButton>
            }
          />
        ) : null}
        {items?.map((location) => {
          const { latitude, longitude } = location;
          return (
            <Card key={location.id}>
              <Row style={{ justifyContent: 'space-between' }}>
                <Text variant="titleMedium" style={{ color: colors.ink, flex: 1 }}>
                  {location.name}
                </Text>
                <StatusPill
                  status={location.isOffice ? 'OFFICE' : 'REMOTE'}
                  label={location.isOffice ? 'Office' : 'Not an office'}
                />
              </Row>
              <View style={{ marginTop: spacing.sm }}>
                {latitude !== null && longitude !== null ? (
                  <>
                    <Row style={{ justifyContent: 'space-between' }}>
                      <Text variant="bodySmall" style={{ color: colors.ink3 }}>
                        Centre
                      </Text>
                      <Button
                        compact
                        mode="text"
                        icon="map-marker-outline"
                        onPress={() => Linking.openURL(mapLink(latitude, longitude)).catch(() => undefined)}
                      >
                        {`${latitude.toFixed(5)}, ${longitude.toFixed(5)}`}
                      </Button>
                    </Row>
                    <InfoRow label="Radius" value={`${location.radiusMeters} m`} />
                  </>
                ) : null}
                <InfoRow
                  label="Time zone"
                  value={location.timeZone ? zoneLabel(location.timeZone) : 'Organization default'}
                />
                <InfoRow
                  label="Weekly off"
                  value={location.weekOff == null ? 'Organization default' : describeWeekOff(location.weekOff)}
                />
              </View>
              <Row style={{ marginTop: spacing.sm }}>
                <SecondaryButton disabled={busy} onPress={() => open(toDraft(location))}>
                  {location.isOffice ? 'Edit' : 'Set geofence'}
                </SecondaryButton>
                <Button mode="text" textColor={colors.bad} disabled={busy} onPress={() => remove(location)}>
                  Delete
                </Button>
              </Row>
            </Card>
          );
        })}
      </View>
    </Screen>
  );
}
