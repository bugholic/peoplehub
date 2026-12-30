import { useState } from 'react';
import { Alert, Share, StyleSheet, View } from 'react-native';
import { Button, Text } from 'react-native-paper';

import { Avatar } from '@/components/avatar';
import {
  Card,
  Divider,
  EmptyState,
  ErrorState,
  Field,
  Loader,
  Notice,
  PrimaryButton,
  Row,
  Screen,
  SecondaryButton,
  SectionTitle,
  SelectField,
  StackHeader,
} from '@/components/ui';
import { useToast } from '@/components/toast';
import { useLocalQuery } from '@/hooks/use-local-query';
import { useMe } from '@/hooks/use-me';
import { useOnlineApi } from '@/hooks/use-online-api';
import { errorMessage } from '@/lib/api';
import { useAppColors, spacing } from '@/theme';

type Member = { userId: string; name: string; email: string; role: string; isOwner: boolean; isSelf: boolean };
type Candidate = { id: string; name: string; email: string };
type Invitation = { id: string; email: string; role: string; url: string | null };
type DomainState = { emailDomain: string | null; canEdit: boolean; ownDomains: string[] };

const ROLE_LABEL: Record<string, string> = { ADMIN: 'Admin', MANAGER: 'Manager', EMPLOYEE: 'Employee' };
const ROLES = Object.entries(ROLE_LABEL).map(([value, label]) => ({ value, label }));

/** Members, invitations and the company email domain (web: /organization). */
export default function MembersScreen() {
  const colors = useAppColors();
  const api = useOnlineApi();
  const toast = useToast();
  const { isAdmin, can, has } = useMe();
  const allowed = can('org.members') && has('members');
  const roles = isAdmin ? ROLES : ROLES.filter((role) => role.value !== 'ADMIN');

  const members = useLocalQuery<{ members: Member[] }>('/api/organization/members', { enabled: allowed });
  const candidates = useLocalQuery<{ emailDomain: string | null; users: Candidate[] }>(
    '/api/organization/members/candidates',
    { enabled: allowed },
  );
  const invitations = useLocalQuery<{ invitations: Invitation[] }>('/api/organization/invitations', { enabled: allowed });
  const domain = useLocalQuery<DomainState>('/api/organization/domain', { enabled: allowed });

  const [email, setEmail] = useState('');
  const [role, setRole] = useState('EMPLOYEE');
  const [candidateRoles, setCandidateRoles] = useState<Record<string, string>>({});
  const [domainDraft, setDomainDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const domainValue = domainDraft ?? domain.data?.emailDomain ?? domain.data?.ownDomains[0] ?? '';

  /** One write at a time; every change here can affect all four lists. */
  async function run(key: string, action: () => Promise<string>) {
    setBusy(key);
    try {
      toast.success(await action());
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }
  const write = <T,>(path: string, method: 'POST' | 'PATCH' | 'PUT' | 'DELETE', body?: unknown) =>
    api<T>(path, { method, body, invalidates: ['/api/organization/'] });

  function invite() {
    void run('invite', async () => {
      const sent = await write<Invitation & { emailSent: boolean }>('/api/organization/invitations', 'POST', {
        email: email.trim(),
        role,
      });
      setEmail('');
      return sent.emailSent
        ? `Invitation sent to ${sent.email}.`
        : `${sent.email} is invited, but the email didn't send. Share the link from Pending invitations.`;
    });
  }

  function confirmRemove(member: Member) {
    Alert.alert(
      `Remove ${member.name || member.email}?`,
      'They lose access to this organization. Their employee record is kept.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: () =>
            void run(member.userId, async () => {
              await write(`/api/organization/members?userId=${encodeURIComponent(member.userId)}`, 'DELETE');
              return 'Member removed';
            }),
        },
      ],
    );
  }

  function saveDomain(emailDomain: string | null) {
    void run('domain', async () => {
      const saved = await write<{ emailDomain: string | null }>('/api/organization/domain', 'PUT', { emailDomain });
      setDomainDraft(null);
      return saved.emailDomain
        ? `@${saved.emailDomain} sign-ins now join automatically.`
        : 'Automatic joining is off.';
    });
  }

  if (!allowed) {
    return (
      <Screen>
        <StackHeader title="Members" />
        <EmptyState icon="lock-outline" title="No access" message="You don't have permission to manage members." />
      </Screen>
    );
  }

  const people = candidates.data?.users ?? [];
  const pending = invitations.data?.invitations ?? [];

  return (
    <Screen scroll bottomInset={spacing.xxxl}>
      <StackHeader title="Members" />

      <SectionTitle>Invite a member</SectionTitle>
      <Card>
        <View style={{ gap: spacing.md }}>
          <Text variant="bodySmall" style={{ color: colors.ink3 }}>
            Sends an invitation link by email. Whoever opens it signs up (or signs in) and joins with the role you pick.
          </Text>
          <Field
            label="Email"
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
            placeholder="name@company.com"
          />
          <SelectField label="Role" value={role} options={roles} onChange={setRole} />
          <PrimaryButton
            onPress={invite}
            loading={busy === 'invite'}
            disabled={!email.trim() || busy !== null}
            icon="account-plus-outline"
          >
            Send invite
          </PrimaryButton>
        </View>
      </Card>

      {pending.length > 0 ? (
        <>
          <SectionTitle>Pending invitations</SectionTitle>
          <Card>
            {pending.map((invitation, index) => (
              <View key={invitation.id}>
                {index > 0 ? <Divider /> : null}
                <View style={styles.item}>
                  <Text variant="bodyMedium" style={{ color: colors.ink }}>
                    {invitation.email}
                  </Text>
                  <Text variant="labelSmall" style={{ color: colors.ink3 }}>
                    {ROLE_LABEL[invitation.role] ?? invitation.role}
                  </Text>
                  <Row gap={spacing.sm}>
                    {invitation.url ? (
                      <Button compact icon="share-variant-outline" onPress={() => void Share.share({ message: invitation.url! })}>
                        Share link
                      </Button>
                    ) : null}
                    <Button
                      compact
                      textColor={colors.bad}
                      disabled={busy !== null}
                      onPress={() =>
                        void run(invitation.id, async () => {
                          await write(`/api/organization/invitations?id=${encodeURIComponent(invitation.id)}`, 'DELETE');
                          return 'Invitation revoked';
                        })
                      }
                    >
                      Revoke
                    </Button>
                  </Row>
                </View>
              </View>
            ))}
          </Card>
        </>
      ) : null}

      {people.length > 0 ? (
        <>
          <SectionTitle>People from @{candidates.data?.emailDomain}</SectionTitle>
          <Card>
            {people.map((person, index) => (
              <View key={person.id}>
                {index > 0 ? <Divider /> : null}
                <View style={styles.item}>
                  <Person name={person.name} email={person.email} />
                  <Row gap={spacing.sm}>
                    <View style={{ flex: 1 }}>
                      <SelectField
                        label="Role"
                        value={candidateRoles[person.id] ?? 'EMPLOYEE'}
                        options={roles}
                        onChange={(value) => setCandidateRoles((current) => ({ ...current, [person.id]: value }))}
                      />
                    </View>
                    <SecondaryButton
                      icon="plus"
                      disabled={busy !== null}
                      onPress={() =>
                        void run(person.id, async () => {
                          await write('/api/organization/members', 'POST', {
                            email: person.email,
                            role: candidateRoles[person.id] ?? 'EMPLOYEE',
                          });
                          return `${person.name} was added to your organization.`;
                        })
                      }
                    >
                      Add
                    </SecondaryButton>
                  </Row>
                </View>
              </View>
            ))}
          </Card>
        </>
      ) : null}

      <SectionTitle>Members</SectionTitle>
      {members.loading && !members.data ? <Loader /> : null}
      {members.error && !members.data ? <ErrorState error={members.error} onRetry={members.reload} /> : null}
      {members.data ? (
        <Card>
          {members.data.members.map((member, index) => (
            <View key={member.userId}>
              {index > 0 ? <Divider /> : null}
              <View style={styles.item}>
                <Row gap={spacing.sm}>
                  <Person name={member.name || member.email} email={member.email} />
                  {!isAdmin || member.isOwner || member.isSelf ? (
                    <Text variant="labelMedium" style={{ color: colors.ink3 }}>
                      {member.isOwner ? 'Owner' : ROLE_LABEL[member.role]}
                    </Text>
                  ) : null}
                </Row>
                {isAdmin && !member.isOwner && !member.isSelf ? (
                  <Row gap={spacing.sm}>
                    <View style={{ flex: 1 }}>
                      <SelectField
                        label="Role"
                        value={member.role}
                        options={ROLES}
                        disabled={busy !== null}
                        onChange={(value) => {
                          if (value === member.role) return;
                          void run(member.userId, async () => {
                            await write('/api/organization/members', 'PATCH', { userId: member.userId, role: value });
                            return `${member.name || member.email} is now ${ROLE_LABEL[value]}`;
                          });
                        }}
                      />
                    </View>
                    <Button textColor={colors.bad} disabled={busy !== null} onPress={() => confirmRemove(member)}>
                      Remove
                    </Button>
                  </Row>
                ) : null}
              </View>
            </View>
          ))}
        </Card>
      ) : null}

      <SectionTitle>Company email domain</SectionTitle>
      <Card>
        <View style={{ gap: spacing.md }}>
          <Text variant="bodySmall" style={{ color: colors.ink3 }}>
            Anyone who signs in with a verified address on this domain joins as an Employee, with no invitation needed. You
            can only use a domain you have a verified email address on.
          </Text>
          {domain.error && !domain.data ? <Notice>{errorMessage(domain.error)}</Notice> : null}
          {domain.data?.canEdit ? (
            <>
              <Field label="Domain" value={domainValue} onChangeText={setDomainDraft} placeholder="acme.com" />
              <Row gap={spacing.sm}>
                <PrimaryButton
                  style={{ flex: 1 }}
                  loading={busy === 'domain'}
                  disabled={!domainValue.trim() || busy !== null}
                  onPress={() => saveDomain(domainValue.trim())}
                >
                  Save
                </PrimaryButton>
                {domain.data.emailDomain ? (
                  <SecondaryButton disabled={busy !== null} onPress={() => saveDomain(null)}>
                    Turn off
                  </SecondaryButton>
                ) : null}
              </Row>
            </>
          ) : domain.data ? (
            <Text variant="bodyMedium" style={{ color: colors.ink }}>
              {domain.data.emailDomain
                ? `Joining automatically: @${domain.data.emailDomain}`
                : 'Not set. An organization admin can set it.'}
            </Text>
          ) : null}
        </View>
      </Card>
    </Screen>
  );
}

function Person({ name, email }: { name: string; email: string }) {
  const colors = useAppColors();
  return (
    <Row gap={spacing.md} style={{ flex: 1 }}>
      <Avatar name={name} size={36} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text variant="titleSmall" numberOfLines={1} style={{ color: colors.ink }}>
          {name}
        </Text>
        <Text variant="labelSmall" numberOfLines={1} style={{ color: colors.ink3 }}>
          {email}
        </Text>
      </View>
    </Row>
  );
}

const styles = StyleSheet.create({
  item: { paddingVertical: spacing.md, gap: spacing.sm },
});
