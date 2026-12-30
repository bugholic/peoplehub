import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Icon, Text, TouchableRipple } from 'react-native-paper';

import { DateField } from '@/components/date-field';
import { formatPhone } from '@/components/employee/phone';
import { PhoneInput } from '@/components/employee/phone-input';
import { Card, Field, Loader, Notice, PrimaryButton, Row, SecondaryButton, SectionTitle, SelectField } from '@/components/ui';
import { useToast } from '@/components/toast';
import { useOnlineApi } from '@/hooks/use-online-api';
import { ApiError, errorMessage } from '@/lib/api';
import { formatDate } from '@/lib/dates';
import {
  maskTail,
  PROFILE_FIELDS,
  PROFILE_SECTIONS,
  SECTION_LABELS,
  type ProfileField,
  type ProfileSection,
  type SectionAccess,
} from '@/lib/profile-fields';
import { radius, spacing, useAppColors } from '@/theme';

type Value = string | number | null;
type Values = Record<string, Value>;
type Profile = { access: SectionAccess; data: Partial<Record<ProfileSection, Values>> };

const humanize = (value: string) =>
  value === value.toUpperCase() && value.length > 3
    ? value.charAt(0) + value.slice(1).toLowerCase().replaceAll('_', ' ')
    : value;

const asText = (value: Value | undefined) => (value === null || value === undefined ? '' : String(value));

function display(field: ProfileField, text: string, revealed: boolean): string {
  if (field.masked && !revealed) return maskTail(text);
  if (field.kind === 'date') return formatDate(text);
  if (field.kind === 'phone') return formatPhone(text);
  if (field.kind === 'select') return humanize(text);
  return text;
}

/**
 * Personal, emergency, employment and identity & bank details: one card per section the API says the viewer can see.
 *
 * Held in component state only. Don't move this to useLocalQuery: that would write PAN, Aadhaar and bank numbers
 * to the phone's SQLite cache.
 */
export function ProfileSections({ employeeId, refreshKey }: { employeeId: string; refreshKey: number }) {
  const api = useOnlineApi();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    api<Profile>(`/api/employees/${employeeId}/profile`)
      .then((result) => {
        if (!active) return;
        setProfile(result);
        setError(null);
      })
      .catch((err: unknown) => {
        if (active) setError(err);
      });
    return () => {
      active = false;
    };
  }, [api, employeeId, refreshKey, attempt]);

  // 403 = none of the sections are visible to this viewer (e.g. looking at your own manager).
  if (error instanceof ApiError && error.status === 403) return null;
  if (!profile) {
    if (!error) return <Loader label="Loading profile details…" />;
    return (
      <View style={{ marginTop: spacing.xl, gap: spacing.sm }}>
        <Notice>{errorMessage(error)}</Notice>
        <SecondaryButton onPress={() => setAttempt((count) => count + 1)}>Try again</SecondaryButton>
      </View>
    );
  }

  return PROFILE_SECTIONS.map((section) => {
    const values = profile.data[section];
    if (!values) return null;
    return (
      <SectionCard
        key={section}
        employeeId={employeeId}
        section={section}
        values={values}
        canEdit={profile.access.edit[section]}
        onSaved={(data) => setProfile((current) => (current ? { ...current, data: { ...current.data, ...data } } : current))}
      />
    );
  });
}

function SectionCard({
  employeeId,
  section,
  values,
  canEdit,
  onSaved,
}: {
  employeeId: string;
  section: ProfileSection;
  values: Values;
  canEdit: boolean;
  onSaved: (data: Profile['data']) => void;
}) {
  const colors = useAppColors();
  const api = useOnlineApi();
  const toast = useToast();
  const fields = PROFILE_FIELDS.filter((field) => field.section === section);
  const [draft, setDraft] = useState<Record<string, string> | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { title, description } = SECTION_LABELS[section];

  async function save() {
    if (!draft) return;
    // Send only what changed; blanks clear the field.
    const patch: Record<string, Value> = {};
    for (const field of fields) {
      const now = (draft[field.key] ?? '').trim();
      if (now === asText(values[field.key])) continue;
      patch[field.key] = now === '' ? null : field.kind === 'number' ? Number(now) : now;
    }
    if (Object.keys(patch).length === 0) {
      setDraft(null);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const result = await api<Profile>(`/api/employees/${employeeId}/profile`, {
        method: 'PATCH',
        body: patch,
        invalidates: [], // no cached resource holds these fields
      });
      onSaved(result.data);
      setDraft(null);
      toast.success(`${title} details saved.`);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <SectionTitle
        action={
          canEdit && !draft ? (
            <Button
              compact
              mode="outlined"
              accessibilityLabel={`Edit ${title}`}
              onPress={() => {
                setError(null);
                setDraft(Object.fromEntries(fields.map((field) => [field.key, asText(values[field.key])])));
              }}
            >
              Edit
            </Button>
          ) : null
        }
      >
        {title}
      </SectionTitle>
      <Card>
        <Text variant="bodySmall" style={{ color: colors.ink3, marginBottom: spacing.md }}>
          {description}
        </Text>
        {draft ? (
          <View style={{ gap: spacing.md }}>
            {fields.map((field) => (
              <ProfileInput
                key={field.key}
                field={field}
                value={draft[field.key] ?? ''}
                disabled={saving}
                onChange={(value) => setDraft((current) => (current ? { ...current, [field.key]: value } : current))}
              />
            ))}
            {error ? <Notice>{error}</Notice> : null}
            <Row gap={spacing.sm}>
              <PrimaryButton onPress={save} loading={saving} style={{ flex: 1 }}>
                {saving ? 'Saving…' : 'Save'}
              </PrimaryButton>
              <Button mode="text" disabled={saving} onPress={() => setDraft(null)}>
                Cancel
              </Button>
            </Row>
          </View>
        ) : (
          <View style={{ gap: spacing.md }}>
            {fields.map((field) => (
              <ProfileValue key={field.key} field={field} text={asText(values[field.key])} />
            ))}
          </View>
        )}
      </Card>
    </>
  );
}

function ProfileValue({ field, text }: { field: ProfileField; text: string }) {
  const colors = useAppColors();
  const [revealed, setRevealed] = useState(false);
  const mono = Boolean(field.masked) || field.key === 'bankIfsc';

  const content = (
    <View style={styles.value}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text variant="bodySmall" style={{ color: colors.ink3 }}>
          {field.label}
        </Text>
        <Text variant="bodyLarge" style={[{ color: text ? colors.ink : colors.ink3 }, mono && text ? styles.mono : null]}>
          {text ? display(field, text, revealed) : 'Not added'}
        </Text>
      </View>
      {field.masked && text ? (
        <Icon source={revealed ? 'eye-off-outline' : 'eye-outline'} size={20} color={colors.ink3} />
      ) : null}
    </View>
  );

  if (!field.masked || !text) return content;
  return (
    <TouchableRipple
      onPress={() => setRevealed((current) => !current)}
      borderless
      style={{ borderRadius: radius.md }}
      accessibilityRole="button"
      accessibilityLabel={
        revealed ? `${field.label}: ${text}. Tap to hide` : `${field.label}, ending ${text.slice(-4)}. Tap to show`
      }
    >
      {content}
    </TouchableRipple>
  );
}

function ProfileInput({
  field,
  value,
  onChange,
  disabled,
}: {
  field: ProfileField;
  value: string;
  onChange: (value: string) => void;
  disabled: boolean;
}) {
  if (field.kind === 'select') {
    return (
      <SelectField
        label={field.label}
        value={value}
        options={[{ value: '', label: 'Not set' }, ...(field.options ?? []).map((option) => ({ value: option, label: humanize(option) }))]}
        onChange={onChange}
        disabled={disabled}
      />
    );
  }
  if (field.kind === 'phone') return <PhoneInput label={field.label} value={value} onChange={onChange} disabled={disabled} />;
  if (field.kind === 'date') {
    return (
      <Row gap={spacing.xs}>
        <View style={{ flex: 1 }}>
          <DateField label={field.label} value={value || null} onChange={onChange} disabled={disabled} />
        </View>
        {value ? (
          <Button compact mode="text" disabled={disabled} accessibilityLabel={`Clear ${field.label}`} onPress={() => onChange('')}>
            Clear
          </Button>
        ) : null}
      </Row>
    );
  }

  const isCode = field.section === 'sensitive' && (field.masked || field.key === 'bankIfsc');
  return (
    <Field
      label={field.label}
      value={value}
      onChangeText={field.kind === 'number' ? (text) => onChange(text.replace(/\D/g, '')) : onChange}
      placeholder={field.placeholder}
      disabled={disabled}
      autoComplete="off"
      autoCorrect={false}
      multiline={field.kind === 'textarea'}
      maxLength={field.kind === 'textarea' ? 300 : undefined}
      keyboardType={
        field.kind === 'email'
          ? 'email-address'
          : field.kind === 'number' || field.key === 'aadhaarNumber' || field.key === 'bankAccountNumber'
            ? 'number-pad'
            : 'default'
      }
      autoCapitalize={isCode ? 'characters' : field.kind === 'text' ? 'words' : field.kind === 'textarea' ? 'sentences' : 'none'}
    />
  );
}

const styles = StyleSheet.create({
  value: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  mono: { fontFamily: 'monospace', fontSize: 15 },
});
