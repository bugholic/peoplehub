import { useState } from 'react';
import { View } from 'react-native';
import { Button, Checkbox, Text } from 'react-native-paper';

import { useToast } from '@/components/toast';
import {
  Card,
  Divider,
  EmptyState,
  ErrorState,
  Field,
  Loader,
  PrimaryButton,
  Row,
  Screen,
  SectionTitle,
  StackHeader,
} from '@/components/ui';
import { useLocalQuery } from '@/hooks/use-local-query';
import { useMe } from '@/hooks/use-me';
import { useOnlineApi } from '@/hooks/use-online-api';
import { errorMessage } from '@/lib/api';
import { EMPTY_TYPE, draftError, toDraft, toPayload, typeSummary, type TypeDraft } from '@/lib/leave';
import type { LeaveType } from '@/lib/types';
import { useAppColors, radius, spacing } from '@/theme';

/** Leave type setup (leave.manage_types). Online only, like the other admin screens. */
export default function LeaveTypesScreen() {
  const colors = useAppColors();
  const api = useOnlineApi();
  const toast = useToast();
  const { can, loading } = useMe();
  const allowed = can('leave.manage_types');

  const types = useLocalQuery<{ items: LeaveType[] }>('/api/leave/types', { enabled: allowed });
  const [added, setAdded] = useState<TypeDraft>(EMPTY_TYPE);
  const [editing, setEditing] = useState<{ id: string; draft: TypeDraft } | null>(null);
  const [saving, setSaving] = useState<'add' | 'edit' | null>(null);

  async function save(kind: 'add' | 'edit', draft: TypeDraft, id?: string) {
    const problem = draftError(draft);
    if (problem) {
      toast.error(problem);
      return;
    }
    setSaving(kind);
    try {
      if (id) {
        const { balancesUpdated } = await api<{ balancesUpdated?: number }>(`/api/leave/types/${id}`, {
          method: 'PATCH',
          body: toPayload(draft),
        });
        setEditing(null);
        toast.success(
          balancesUpdated
            ? `Leave type saved, ${balancesUpdated} ${balancesUpdated === 1 ? 'balance' : 'balances'} updated`
            : 'Leave type saved',
        );
      } else {
        await api('/api/leave/types', { method: 'POST', body: toPayload(draft) });
        setAdded(EMPTY_TYPE);
        toast.success('Leave type added');
      }
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(null);
    }
  }

  if (!allowed) {
    return (
      <Screen>
        <StackHeader title="Leave types" />
        {loading ? (
          <Loader />
        ) : (
          <EmptyState icon="lock-outline" title="No access" message="You don’t have permission to manage leave types." />
        )}
      </Screen>
    );
  }

  return (
    <Screen scroll bottomInset={spacing.xxxl} refreshing={types.refreshing} onRefresh={types.refresh}>
      <StackHeader title="Leave types" />

      {types.loading && !types.data ? <Loader label="Loading leave types…" /> : null}
      {types.error ? <ErrorState error={types.error} onRetry={types.reload} /> : null}

      {types.data?.items.length ? (
        <Card padded={false}>
          {types.data.items.map((type, index) => (
            <View key={type.id}>
              {index > 0 ? <Divider /> : null}
              {editing?.id === type.id ? (
                <View style={{ padding: spacing.lg, gap: spacing.md, backgroundColor: colors.surface2 }}>
                  <LeaveTypeFields
                    draft={editing.draft}
                    onChange={(patch) => setEditing({ id: type.id, draft: { ...editing.draft, ...patch } })}
                  />
                  <Text variant="bodySmall" style={{ color: colors.ink3 }}>
                    A new days-per-year value also updates this year’s and next year’s existing balances by the
                    difference (logged in each employee’s adjustment history).
                  </Text>
                  <Row gap={spacing.sm}>
                    <Button
                      mode="text"
                      disabled={saving === 'edit'}
                      onPress={() => setEditing(null)}
                      style={{ flex: 1, borderRadius: radius.md }}
                    >
                      Cancel
                    </Button>
                    <Button
                      mode="contained"
                      loading={saving === 'edit'}
                      disabled={saving !== null}
                      onPress={() => save('edit', editing.draft, type.id)}
                      style={{ flex: 1, borderRadius: radius.md }}
                    >
                      Save
                    </Button>
                  </Row>
                </View>
              ) : (
                <Row gap={spacing.md} style={{ paddingHorizontal: spacing.lg, paddingVertical: spacing.md }}>
                  <View style={{ flex: 1 }}>
                    <Text variant="bodyLarge" style={{ color: colors.ink }}>
                      {type.name}{' '}
                      <Text variant="labelSmall" style={{ color: colors.ink3 }}>
                        {type.code}
                      </Text>
                    </Text>
                    <Text variant="bodySmall" style={{ color: colors.ink3, marginTop: 1 }}>
                      {typeSummary(type)}
                    </Text>
                  </View>
                  <Button
                    mode="text"
                    compact
                    disabled={saving === 'edit'}
                    accessibilityLabel={`Edit ${type.name}`}
                    onPress={() => setEditing({ id: type.id, draft: toDraft(type) })}
                  >
                    Edit
                  </Button>
                </Row>
              )}
            </View>
          ))}
        </Card>
      ) : null}

      <SectionTitle>Add a leave type</SectionTitle>
      <Card>
        <View style={{ gap: spacing.md }}>
          <LeaveTypeFields draft={added} onChange={(patch) => setAdded((draft) => ({ ...draft, ...patch }))} />
          <PrimaryButton icon="plus" loading={saving === 'add'} disabled={saving !== null} onPress={() => save('add', added)}>
            Add leave type
          </PrimaryButton>
        </View>
      </Card>
    </Screen>
  );
}

/** Shared by the add form and the inline editor. */
function LeaveTypeFields({ draft, onChange }: { draft: TypeDraft; onChange: (patch: Partial<TypeDraft>) => void }) {
  return (
    <>
      <Field
        label="Name"
        placeholder="e.g. Sick leave"
        value={draft.name}
        onChangeText={(name) => onChange({ name })}
        autoCapitalize="sentences"
        maxLength={60}
      />
      <Row gap={spacing.md}>
        <Field
          label="Code"
          placeholder="e.g. SL"
          value={draft.code}
          onChangeText={(code) => onChange({ code })}
          autoCapitalize="characters"
          maxLength={10}
          style={{ flex: 1 }}
        />
        <Field
          label="Days per year"
          value={draft.annualQuota}
          onChangeText={(annualQuota) => onChange({ annualQuota })}
          keyboardType="decimal-pad"
          style={{ flex: 1 }}
        />
      </Row>
      <View>
        <Check label="Paid" checked={draft.paid} onChange={(paid) => onChange({ paid })} />
        <Check label="Allow half days" checked={draft.allowHalfDay} onChange={(allowHalfDay) => onChange({ allowHalfDay })} />
        <Check
          label="Carry forward unused days"
          checked={draft.carryForward}
          onChange={(carryForward) => onChange({ carryForward })}
        />
      </View>
      {draft.carryForward ? (
        <Field
          label="Max days carried into next year"
          placeholder="No limit"
          value={draft.maxCarryForward}
          onChangeText={(maxCarryForward) => onChange({ maxCarryForward })}
          keyboardType="decimal-pad"
        />
      ) : null}
    </>
  );
}

function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: (value: boolean) => void }) {
  return (
    <Checkbox.Item
      label={label}
      status={checked ? 'checked' : 'unchecked'}
      onPress={() => onChange(!checked)}
      position="leading"
      mode="android"
      labelVariant="bodyMedium"
      labelStyle={{ textAlign: 'left' }}
      style={{ paddingHorizontal: 0, paddingVertical: 0 }}
    />
  );
}
