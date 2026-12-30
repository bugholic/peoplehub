import { router } from 'expo-router';
import { useState } from 'react';
import { Linking, View } from 'react-native';
import { Button } from 'react-native-paper';

import { DetailRow } from '@/components/employee/detail-row';
import { formatPhone } from '@/components/employee/phone';
import { Card, Notice, PrimaryButton, Row, SectionTitle, SelectField, type Option } from '@/components/ui';
import { useToast } from '@/components/toast';
import { useOnlineApi } from '@/hooks/use-online-api';
import { formatDate } from '@/lib/dates';
import type { EmployeeDetail, Lookups } from '@/lib/types';
import { spacing } from '@/theme';
import { errorMessage } from '@/lib/api';

type Draft = {
  shiftId: string;
  departmentId: string;
  designationId: string;
  locationId: string;
  reportingManagerId: string;
};

const draftOf = (employee: EmployeeDetail): Draft => ({
  shiftId: employee.shift?.id ?? '',
  departmentId: employee.department?.id ?? '',
  designationId: employee.designation?.id ?? '',
  locationId: employee.location?.id ?? '',
  reportingManagerId: employee.reportingManager?.id ?? '',
});

const NONE: Option = { value: '', label: '—' };

/** Option lists for the employee pickers; "" clears the field (sent as null). */
export function placementOptions(lookups: Lookups | null, excludeId?: string) {
  const refs = (items: { id: string; name: string }[] | undefined): Option[] => [
    NONE,
    ...(items ?? []).map((item) => ({ value: item.id, label: item.name })),
  ];
  // An older server may not send shifts.
  const shifts = lookups?.shifts ?? [];
  const defaultShift = shifts.find((shift) => shift.isDefault);
  return {
    departments: refs(lookups?.departments),
    designations: refs(lookups?.designations),
    locations: refs(lookups?.locations),
    managers: [
      NONE,
      ...(lookups?.managers ?? [])
        .filter((manager) => manager.id !== excludeId)
        .map((manager) => ({ value: manager.id, label: manager.name, hint: manager.empCode })),
    ],
    hasShifts: shifts.length > 0,
    shifts: [
      { value: '', label: defaultShift ? `Default (${defaultShift.name})` : 'No shift' },
      ...shifts.map((shift) => ({ value: shift.id, label: shift.name, hint: `${shift.startTime}–${shift.endTime}` })),
    ],
  };
}

/** Read-only until "Edit"; the pickers change a local draft and "Save" sends one PATCH with only what changed. */
export function DetailsCard({
  employee,
  lookups,
  canEdit,
  showContact,
  onSaved,
}: {
  employee: EmployeeDetail;
  lookups: Lookups | null;
  canEdit: boolean;
  /** Email and phone read-only here, for viewers who don't get the Contact card. */
  showContact: boolean;
  onSaved: (employee: EmployeeDetail) => void;
}) {
  const api = useOnlineApi();
  const toast = useToast();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = (key: keyof Draft) => (value: string) =>
    setDraft((current) => (current ? { ...current, [key]: value } : current));

  async function save() {
    if (!draft) return;
    const before = draftOf(employee);
    const body: Record<string, string | null> = {};
    for (const key of Object.keys(draft) as (keyof Draft)[]) {
      if (draft[key] !== before[key]) body[key] = draft[key] || null;
    }
    if (Object.keys(body).length === 0) {
      setDraft(null);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      onSaved(await api<EmployeeDetail>(`/api/employees/${employee.id}`, { method: 'PATCH', body }));
      setDraft(null);
      toast.success('shiftId' in body ? 'Details saved. New shift starts from the next check-in.' : 'Details saved.');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  const options = placementOptions(lookups, employee.id);
  const manager = employee.reportingManager;

  return (
    <>
      <SectionTitle
        action={
          canEdit && lookups && !draft ? (
            <Button
              compact
              mode="outlined"
              onPress={() => {
                setError(null);
                setDraft(draftOf(employee));
              }}
            >
              Edit
            </Button>
          ) : null
        }
      >
        Details
      </SectionTitle>
      <Card>
        {draft ? (
          <View style={{ gap: spacing.md }}>
            <SelectField label="Shift" value={draft.shiftId} options={options.shifts} onChange={set('shiftId')} disabled={saving} />
            <SelectField label="Department" value={draft.departmentId} options={options.departments} onChange={set('departmentId')} disabled={saving} />
            <SelectField label="Designation" value={draft.designationId} options={options.designations} onChange={set('designationId')} disabled={saving} />
            <SelectField label="Location" value={draft.locationId} options={options.locations} onChange={set('locationId')} disabled={saving} />
            <SelectField
              label="Reports to"
              value={draft.reportingManagerId}
              options={options.managers}
              onChange={set('reportingManagerId')}
              disabled={saving}
            />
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
          <>
            <DetailRow icon="briefcase-outline" label="Employee code" value={employee.empCode} mono />
            {showContact ? (
              <>
                <DetailRow
                  icon="email-outline"
                  label="Email"
                  value={employee.email}
                  onPress={() => {
                    Linking.openURL(`mailto:${employee.email}`).catch(() => toast.error('No email app is set up on this phone.'));
                  }}
                />
                <DetailRow
                  icon="phone-outline"
                  label="Phone"
                  value={employee.phone ? formatPhone(employee.phone) : 'Not added'}
                  onPress={
                    employee.phone
                      ? () => {
                          Linking.openURL(`tel:${employee.phone}`).catch(() => toast.error("This device can't make calls."));
                        }
                      : undefined
                  }
                />
              </>
            ) : null}
            <DetailRow
              icon="clock-outline"
              label="Shift"
              value={employee.shift ? `${employee.shift.name} · ${employee.shift.startTime}–${employee.shift.endTime}` : 'Default'}
            />
            <DetailRow icon="office-building-outline" label="Department" value={employee.department?.name ?? '—'} />
            <DetailRow icon="briefcase-outline" label="Designation" value={employee.designation?.name ?? 'No designation'} />
            <DetailRow icon="map-marker-outline" label="Location" value={employee.location?.name ?? '—'} />
            <DetailRow
              icon="account-group-outline"
              label="Reports to"
              value={manager ? `${manager.firstName} ${manager.lastName}`.trim() : '—'}
              onPress={manager ? () => router.push(`/employee/${manager.id}`) : undefined}
            />
            <DetailRow icon="calendar-outline" label="Joined" value={formatDate(employee.joinDate)} />
            <DetailRow icon="account-check-outline" label="Account" value={employee.hasLogin ? 'Joined' : 'Not joined yet'} />
          </>
        )}
      </Card>
    </>
  );
}
