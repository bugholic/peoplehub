import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { Text } from 'react-native-paper';

import { DateField } from '@/components/date-field';
import { placementOptions } from '@/components/employee/details-card';
import { PhoneInput } from '@/components/employee/phone-input';
import {
  Card,
  EmptyState,
  Field,
  Loader,
  Notice,
  PrimaryButton,
  Row,
  Screen,
  SectionTitle,
  SelectField,
  StackHeader,
} from '@/components/ui';
import { useToast } from '@/components/toast';
import { useLocalQuery } from '@/hooks/use-local-query';
import { useMe } from '@/hooks/use-me';
import { useOnlineApi } from '@/hooks/use-online-api';
import { todayIso } from '@/lib/dates';
import type { EmployeeSummary, Lookups } from '@/lib/types';
import { spacing, useAppColors } from '@/theme';
import { errorMessage } from '@/lib/api';

export default function NewEmployeeScreen() {
  const colors = useAppColors();
  const api = useOnlineApi();
  const toast = useToast();
  const { can, session } = useMe();
  const canCreate = can('employees.create');
  const lookups = useLocalQuery<Lookups>('/api/lookups', { enabled: canCreate });

  const [form, setForm] = useState(() => ({
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    joinDate: todayIso(),
    departmentId: '',
    designationId: '',
    locationId: '',
    shiftId: '',
    reportingManagerId: '',
  }));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = (key: keyof typeof form) => (value: string) => setForm((current) => ({ ...current, [key]: value }));

  async function submit() {
    if (!form.email.trim() || !form.firstName.trim() || !form.lastName.trim()) {
      setError('Email, first name and last name are required.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const employee = await api<EmployeeSummary>('/api/employees', {
        method: 'POST',
        body: {
          firstName: form.firstName.trim(),
          lastName: form.lastName.trim(),
          email: form.email.trim(),
          phone: form.phone || null,
          joinDate: form.joinDate,
          departmentId: form.departmentId || null,
          designationId: form.designationId || null,
          locationId: form.locationId || null,
          shiftId: form.shiftId || null,
          reportingManagerId: form.reportingManagerId || null,
        },
      });
      toast.success(`${employee.firstName} was added.`);
      router.replace(`/employee/${employee.id}`);
    } catch (err) {
      setError(errorMessage(err));
      setSaving(false);
    }
  }

  if (!canCreate) {
    return (
      <Screen>
        <StackHeader title="Add employee" />
        {session ? (
          <EmptyState icon="lock-outline" title="No access" message="Your role doesn't include adding employees." />
        ) : (
          <Loader />
        )}
      </Screen>
    );
  }

  const options = placementOptions(lookups.data);

  return (
    <Screen scroll bottomInset={spacing.xxxl}>
      <StackHeader title="Add employee" />
      <Text variant="bodyMedium" style={{ color: colors.ink2 }}>
        Create a directory profile. When they join your organization with this email, they are linked to it automatically.
      </Text>

      <SectionTitle>Personal details</SectionTitle>
      <Card>
        <View style={{ gap: spacing.md }}>
          <Field label="Email" value={form.email} onChangeText={set('email')} keyboardType="email-address" autoCorrect={false} />
          <Row gap={spacing.md}>
            <View style={{ flex: 1 }}>
              <Field label="First name" value={form.firstName} onChangeText={set('firstName')} autoCapitalize="words" />
            </View>
            <View style={{ flex: 1 }}>
              <Field label="Last name" value={form.lastName} onChangeText={set('lastName')} autoCapitalize="words" />
            </View>
          </Row>
          <PhoneInput value={form.phone} onChange={set('phone')} />
          <DateField label="Join date" value={form.joinDate} onChange={set('joinDate')} />
        </View>
      </Card>

      <SectionTitle>Role and access</SectionTitle>
      <Card>
        <View style={{ gap: spacing.md }}>
          {lookups.error ? <Notice>{errorMessage(lookups.error)}</Notice> : null}
          <SelectField label="Department" value={form.departmentId} options={options.departments} onChange={set('departmentId')} />
          <SelectField label="Designation" value={form.designationId} options={options.designations} onChange={set('designationId')} />
          <SelectField label="Location" value={form.locationId} options={options.locations} onChange={set('locationId')} />
          {options.hasShifts ? (
            <SelectField label="Shift" value={form.shiftId} options={options.shifts} onChange={set('shiftId')} />
          ) : null}
          <SelectField
            label="Reporting manager"
            value={form.reportingManagerId}
            options={options.managers}
            onChange={set('reportingManagerId')}
          />
        </View>
      </Card>

      <View style={{ marginTop: spacing.xl, gap: spacing.md }}>
        {error ? <Notice>{error}</Notice> : null}
        <PrimaryButton onPress={submit} loading={saving} icon="account-plus-outline">
          {saving ? 'Creating…' : 'Create employee'}
        </PrimaryButton>
      </View>
    </Screen>
  );
}
