import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { ActivityIndicator, Icon, Text, TouchableRipple } from 'react-native-paper';

import { AuthMessage, AuthScaffold } from '@/components/auth-scaffold';
import { SecondaryButton } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { authClient, authErrorMessage, signOut } from '@/lib/auth-client';
import { apiCall } from '@/lib/sync/transport';
import type { Role } from '@/lib/types';
import { radius, spacing, useAppColors } from '@/theme';

/** POST /api/me/organizations: also joins organizations that claimed the user's email domain. */
type Choices = {
  organizations: { id: string; name: string; role: Role }[];
  invitations: { id: string; organizationName: string }[];
  joined: string[];
};

const ROLE_LABEL: Record<Role, string> = { ADMIN: 'Admin', MANAGER: 'Manager', EMPLOYEE: 'Employee' };

/** The one organization to open without asking, by the same rule as the web's /select-org. */
function onlyChoice({ organizations, invitations, joined }: Choices): string | null {
  if (joined.length === 1) return joined[0];
  return organizations.length === 1 && invitations.length === 0 ? organizations[0].id : null;
}

export default function SelectOrgScreen() {
  const [choices, setChoices] = useState<Choices | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  /** Success updates the session, and the guards in _layout open the app. */
  const run = useCallback(async (id: string, call: () => Promise<{ error: unknown }>) => {
    setBusyId(id);
    setError(null);
    try {
      const result = await call();
      if (result.error) setError(authErrorMessage(result.error));
    } catch (err) {
      setError(authErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  }, []);

  const open = useCallback(
    (organizationId: string) => run(organizationId, () => authClient.organization.setActive({ organizationId })),
    [run],
  );

  const load = useCallback(async () => {
    try {
      const next = await apiCall<Choices>('/api/me/organizations', { method: 'POST' });
      setError(null);
      setChoices(next);
      const only = onlyChoice(next);
      if (only) await open(only);
    } catch (err) {
      setError(errorMessage(err));
    }
  }, [open]);

  useEffect(() => {
    // State is set after the awaited request, not synchronously in the effect body.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const empty = choices && choices.organizations.length === 0 && choices.invitations.length === 0;

  return (
    <AuthScaffold
      title="Choose an organization"
      subtitle={empty ? "You don't belong to an organization yet. Ask your admin to invite you." : undefined}
    >
      {!choices && !error ? <ActivityIndicator /> : null}

      {choices?.organizations.map((organization) => (
        <Choice
          key={organization.id}
          title={organization.name}
          subtitle={ROLE_LABEL[organization.role]}
          busy={busyId === organization.id}
          disabled={busyId !== null}
          onPress={() => void open(organization.id)}
        />
      ))}
      {choices?.invitations.map((invitation) => (
        <Choice
          key={invitation.id}
          title={`Join ${invitation.organizationName}`}
          subtitle="Invitation"
          busy={busyId === invitation.id}
          disabled={busyId !== null}
          // Accepting also makes the organization active on this session.
          onPress={() => void run(invitation.id, () => authClient.organization.acceptInvitation({ invitationId: invitation.id }))}
        />
      ))}

      {error ? <AuthMessage kind="error">{error}</AuthMessage> : null}
      {empty || (error && !choices) ? (
        <SecondaryButton onPress={() => void load()} icon="refresh">
          Check again
        </SecondaryButton>
      ) : null}
      <SecondaryButton onPress={() => void signOut()} icon="logout">
        Sign out
      </SecondaryButton>
    </AuthScaffold>
  );
}

function Choice({
  title,
  subtitle,
  busy,
  disabled,
  onPress,
}: {
  title: string;
  subtitle: string;
  busy: boolean;
  disabled: boolean;
  onPress: () => void;
}) {
  const colors = useAppColors();
  return (
    <TouchableRipple
      borderless
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled}
      style={[styles.choice, { borderColor: colors.line }]}
    >
      <View style={styles.row}>
        <View style={{ flex: 1 }}>
          <Text variant="titleSmall" style={{ color: colors.ink }}>
            {title}
          </Text>
          <Text variant="bodySmall" style={{ color: colors.ink3 }}>
            {subtitle}
          </Text>
        </View>
        {busy ? <ActivityIndicator size={18} /> : <Icon source="chevron-right" size={22} color={colors.ink3} />}
      </View>
    </TouchableRipple>
  );
}

const styles = StyleSheet.create({
  choice: { borderWidth: 1, borderRadius: radius.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md },
});
