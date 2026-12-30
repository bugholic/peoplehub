import { useState } from 'react';
import { View } from 'react-native';

import { DetailRow } from '@/components/employee/detail-row';
import { PhoneInput } from '@/components/employee/phone-input';
import { Card, Field, Notice, PrimaryButton, SectionTitle } from '@/components/ui';
import { useToast } from '@/components/toast';
import { useOnlineApi } from '@/hooks/use-online-api';
import type { EmployeeDetail } from '@/lib/types';
import { spacing } from '@/theme';
import { errorMessage } from '@/lib/api';

/** Own phone for everyone; email too with `employees.edit`. Key it by the saved values so it re-seeds after a save. */
export function ContactCard({
  employee,
  canEditEmail,
  onSaved,
}: {
  employee: EmployeeDetail;
  canEditEmail: boolean;
  onSaved: (employee: EmployeeDetail) => void;
}) {
  const api = useOnlineApi();
  const toast = useToast();
  const [email, setEmail] = useState(employee.email);
  const [phone, setPhone] = useState(employee.phone ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const dirty = phone !== (employee.phone ?? '') || (canEditEmail && email.trim() !== employee.email);

  async function save() {
    setSaving(true);
    setError(null);
    try {
      const body: Record<string, string | null> = { phone: phone || null };
      if (canEditEmail) body.email = email.trim();
      const updated = await api<EmployeeDetail>(`/api/employees/${employee.id}`, { method: 'PATCH', body });
      toast.success('Contact details saved.');
      onSaved(updated);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <SectionTitle>Contact</SectionTitle>
      <Card>
        <View style={{ gap: spacing.md }}>
          {canEditEmail ? (
            <Field
              label="Email"
              value={email}
              onChangeText={setEmail}
              keyboardType="email-address"
              autoCorrect={false}
              disabled={saving}
            />
          ) : (
            <DetailRow icon="email-outline" label="Email" value={employee.email} />
          )}
          <PhoneInput value={phone} onChange={setPhone} disabled={saving} />
          {error ? <Notice>{error}</Notice> : null}
          <PrimaryButton onPress={save} loading={saving} disabled={!dirty}>
            {saving ? 'Saving…' : 'Save changes'}
          </PrimaryButton>
        </View>
      </Card>
    </>
  );
}
