import Constants from 'expo-constants';
import { router, type Href } from 'expo-router';
import { useState } from 'react';
import { Alert, Linking, View } from 'react-native';
import { Button, Text } from 'react-native-paper';

import { UpdateCard } from '@/components/app-update';
import { Avatar } from '@/components/avatar';
import { BugholicBadge } from '@/components/brand';
import { Card, Divider, Header, MenuRow, Row, Screen, SectionTitle, StatusPill } from '@/components/ui';
import { SyncStatus } from '@/components/sync-status';
import { clearPolicyFiles } from '@/components/policies-card';
import { useAppUpdate } from '@/hooks/use-app-update';
import { useMe } from '@/hooks/use-me';
import { usePunchSync } from '@/hooks/use-punch-sync';
import { usePush } from '@/hooks/use-push';
import { API_URL, errorMessage } from '@/lib/api';
import { canSelfUpdate } from '@/lib/app-update';
import { authClient, authErrorMessage, signOut } from '@/lib/auth-client';
import { syncEngine } from '@/lib/sync/engine';
import { useAppColors, spacing } from '@/theme';
import { useToast } from '@/components/toast';

type MenuItem = { icon: string; title: string; subtitle: string; href: Href };

const PUSH_SUBTITLE = {
  loading: 'Checking…',
  on: 'On. Change in the system settings',
  off: 'Off. Tap to turn on',
  failed: "Couldn't connect this phone. Tap to try again",
};

const visible = (items: (MenuItem | false)[]) => items.filter((item): item is MenuItem => item !== false);

function Menu({ items }: { items: MenuItem[] }) {
  return (
    <Card padded={false}>
      <View style={{ paddingHorizontal: spacing.lg }}>
        {items.map((item, index) => (
          <View key={item.title}>
            {index > 0 ? <Divider /> : null}
            <MenuRow icon={item.icon} title={item.title} subtitle={item.subtitle} onPress={() => router.push(item.href)} />
          </View>
        ))}
      </View>
    </Card>
  );
}

export default function MoreScreen() {
  const colors = useAppColors();
  const { employee, session, role, organization, timeZone, can, has } = useMe();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const punches = usePunchSync();
  const push = usePush();
  const { release, check } = useAppUpdate();
  const [checking, setChecking] = useState(false);

  async function checkForUpdate() {
    setChecking(true);
    try {
      if (!(await check())) toast.info('You have the latest version.');
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setChecking(false);
    }
  }

  const name = employee ? `${employee.firstName} ${employee.lastName}`.trim() : (session?.name ?? 'You');

  // Last push before leaving; cached HR data for this account is wiped from the phone on sign-out, while
  // unsynced changes stay (owner-scoped) and sync the next time this account signs in.
  async function handleSignOut() {
    const owner = syncEngine.getOwner();
    await syncEngine.syncAll({ refreshRecent: false }).catch(() => undefined);
    const waiting =
      syncEngine.getOutbox().filter((item) => item.status === 'pending').length + punches.pending.length;
    const proceed = async () => {
      await signOut();
      if (owner) await syncEngine.clearOwnerData(owner).catch(() => undefined);
      await syncEngine.clearIdentity().catch(() => undefined);
      try {
        clearPolicyFiles();
      } catch {
        // The OS clears the cache folder too; a locked file must not block signing out.
      }
    };
    if (waiting === 0) {
      await proceed();
      return;
    }
    Alert.alert(
      'Changes not synced yet',
      `${waiting} change${waiting === 1 ? ' has' : 's have'} not reached the server. They stay on this phone and sync the next time you sign in with this account.`,
      [
        { text: 'Stay signed in', style: 'cancel' },
        { text: 'Sign out', style: 'destructive', onPress: () => void proceed() },
      ],
    );
  }

  async function switchOrganization() {
    setBusy(true);
    try {
      const { error } = await authClient.organization.setActive({ organizationId: null });
      if (error) toast.error(authErrorMessage(error));
    } catch (error) {
      toast.error(authErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  // Same permission and plan checks as the web sidebar (peoplehub/src/components/nav-sidebar.tsx).
  const workspace = visible([
    { icon: 'bell-outline', title: 'Notifications', subtitle: 'Requests, decisions and reminders', href: '/notifications' },
    has('org_chart') && {
      icon: 'sitemap-outline',
      title: 'Organization Chart',
      subtitle: 'Reporting lines across the company',
      href: '/org-chart',
    },
    { icon: 'party-popper', title: 'Holidays', subtitle: 'Public and company holidays', href: '/holidays' },
  ]);
  const admin = visible([
    can('org.structure') &&
      has('settings') && {
        icon: 'cog-outline',
        title: 'Organization settings',
        subtitle: 'Banner, time zone, weekly off and year cycle',
        href: '/organization-settings',
      },
    can('org.structure') &&
      has('settings') && {
        icon: 'shape-outline',
        title: 'Departments & designations',
        subtitle: 'What employees are assigned to',
        href: '/structure',
      },
    can('org.members') &&
      has('members') && {
        icon: 'account-multiple-plus-outline',
        title: 'Members',
        subtitle: 'Invitations, roles and email domain',
        href: '/organization',
      },
    can('leave.manage_types') &&
      has('leave') && {
        icon: 'calendar-text-outline',
        title: 'Leave types',
        subtitle: 'Quotas and carry-forward',
        href: '/leave/types',
      },
    can('attendance.manage_locations') &&
      has('attendance') && {
        icon: 'office-building-marker-outline',
        title: 'Office locations',
        subtitle: 'Check-in geofence, time zone and weekly off',
        href: '/office-locations',
      },
    can('attendance.manage_shifts') &&
      has('attendance') && {
        icon: 'clock-time-eight-outline',
        title: 'Shifts',
        subtitle: 'Timings, grace and half/full-day hours',
        href: '/shifts',
      },
  ]);

  return (
    <Screen scroll bottomInset={120}>
      <Header title="More" subtitle="Workspace settings and your account" />

      <Card>
        <Row gap={spacing.md}>
          <Avatar name={name} photoUrl={employee?.photoUrl} size={56} />
          <View style={{ flex: 1 }}>
            <Text variant="titleMedium" style={{ color: colors.ink }}>
              {name}
            </Text>
            <Text variant="bodySmall" style={{ color: colors.ink3, marginTop: 1 }}>
              {[employee?.designation?.name, employee?.empCode].filter(Boolean).join(' · ') || organization?.name}
            </Text>
            <Row gap={spacing.sm} style={{ marginTop: spacing.sm }}>
              <StatusPill status="ACTIVE" label={session?.accessRole?.name ?? role.charAt(0) + role.slice(1).toLowerCase()} />
            </Row>
          </View>
        </Row>
        {employee ? (
          <>
            <Divider />
            <Text variant="bodySmall" style={{ color: colors.ink2, marginTop: spacing.md }}>
              {employee.email}
            </Text>
            <Text variant="bodySmall" style={{ color: colors.ink2, marginTop: 2 }}>
              {[employee.department?.name, employee.designation?.name].filter(Boolean).join(' · ')}
            </Text>
          </>
        ) : null}
        {employee ? (
          <Button
            mode="outlined"
            onPress={() => router.push(`/employee/${employee.id}`)}
            style={{ marginTop: spacing.md, alignSelf: 'flex-start' }}
            icon="account-outline"
          >
            Open my profile
          </Button>
        ) : null}
      </Card>

      <SectionTitle>Workspace</SectionTitle>
      <Menu items={workspace} />

      {admin.length > 0 ? (
        <>
          <SectionTitle>Administration</SectionTitle>
          <Menu items={admin} />
        </>
      ) : null}

      <SectionTitle>Sync</SectionTitle>
      <SyncStatus detailed />

      <SectionTitle>Account</SectionTitle>
      <Card padded={false}>
        <View style={{ paddingHorizontal: spacing.lg }}>
          <MenuRow
            icon="shield-key-outline"
            title="Account"
            subtitle="Password and other devices"
            onPress={() => router.push('/account')}
          />
          <Divider />
          {push.status !== 'unsupported' ? (
            <>
              <MenuRow
                icon={push.status === 'on' ? 'bell-ring-outline' : 'bell-off-outline'}
                title="Phone notifications"
                subtitle={PUSH_SUBTITLE[push.status]}
                onPress={() => void (push.status === 'on' ? Linking.openSettings() : push.enable()).catch(() => undefined)}
              />
              <Divider />
            </>
          ) : null}
          <MenuRow
            icon="swap-horizontal"
            title="Switch organization"
            subtitle="Pick a different team"
            onPress={busy ? undefined : () => void switchOrganization()}
          />
          <Divider />
          <MenuRow
            icon="logout"
            title="Sign out"
            subtitle="End the session on this device"
            onPress={() => void handleSignOut()}
            right={<View />}
          />
        </View>
      </Card>

      <SectionTitle>About</SectionTitle>
      {release ? <UpdateCard style={{ marginBottom: spacing.md }} /> : null}
      <Card>
        <BugholicBadge width={120} style={{ marginBottom: spacing.md, borderWidth: 1, borderColor: colors.line }} />
        <Text variant="bodySmall" style={{ color: colors.ink2, textAlign: 'center' }}>
          PeoplesHub · v{Constants.expoConfig?.version ?? '—'}
        </Text>
        <Text variant="labelSmall" style={{ color: colors.ink3, marginTop: 4 }}>
          API: {API_URL}
        </Text>
        <Text variant="labelSmall" style={{ color: colors.ink3, marginTop: 2 }}>
          Time zone: {timeZone ?? '—'}
        </Text>
        {canSelfUpdate && !release ? (
          <Button compact icon="refresh" loading={checking} disabled={checking} onPress={() => void checkForUpdate()} style={{ marginTop: spacing.sm }}>
            Check for updates
          </Button>
        ) : null}
      </Card>

    </Screen>
  );
}
