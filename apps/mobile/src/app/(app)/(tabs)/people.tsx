import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { IconButton, Searchbar, Text, TouchableRipple } from 'react-native-paper';

import { Avatar } from '@/components/avatar';
import {
  Card,
  Divider,
  EmptyState,
  ErrorState,
  Header,
  Loader,
  MenuRow,
  Row,
  Screen,
  SelectField,
  StatusPill,
} from '@/components/ui';
import { useLocalQuery } from '@/hooks/use-local-query';
import { useMe } from '@/hooks/use-me';
import type { EmployeeList, EmployeeSummary, Lookups, Ref } from '@/lib/types';
import { radius, spacing, useAppColors } from '@/theme';

type DirectoryPerson = EmployeeSummary & {
  accessRole?: Ref | null;
  /** Profiles only open for people inside the viewer's visibility; the rest are listed without a link. */
  viewable?: boolean;
};
type Directory = Omit<EmployeeList, 'items'> & { items: DirectoryPerson[] };

const directoryUrl = (q = '', departmentId = '', accessRoleId = '') =>
  `/api/employees?scope=directory&q=${encodeURIComponent(q)}&pageSize=100${departmentId ? `&departmentId=${departmentId}` : ''}${accessRoleId ? `&accessRoleId=${accessRoleId}` : ''}`;

export default function PeopleScreen() {
  const colors = useAppColors();
  const { employeeId, can } = useMe();
  const signedIn = Boolean(employeeId);
  const [query, setQuery] = useState('');
  const [q, setQ] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [accessRoleId, setAccessRoleId] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => setQ(query.trim()), 250);
    return () => clearTimeout(timer);
  }, [query]);

  const lookups = useLocalQuery<Lookups & { accessRoles?: Ref[] }>('/api/lookups', { enabled: signedIn });
  const departments = lookups.data?.departments ?? [];
  const accessRoles = lookups.data?.accessRoles ?? [];

  // The unfiltered directory is cached on the phone; each search is its own cached request. A search that was never
  // fetched (offline) filters the cached directory instead.
  const filtered = Boolean(q || departmentId || accessRoleId);
  const all = useLocalQuery<Directory>(directoryUrl(), { enabled: signedIn });
  const search = useLocalQuery<Directory>(filtered ? directoryUrl(q, departmentId, accessRoleId) : null, {
    enabled: signedIn,
  });
  const localMatches = useMemo<Directory | null>(() => {
    if (!filtered || !all.data) return null;
    const needle = q.toLowerCase();
    const items = all.data.items.filter(
      (person) =>
        (!departmentId || person.department?.id === departmentId) &&
        (!accessRoleId || person.accessRole?.id === accessRoleId) &&
        [`${person.firstName} ${person.lastName}`, person.empCode, person.email].some((value) =>
          value.toLowerCase().includes(needle),
        ),
    );
    return { ...all.data, items, total: items.length };
  }, [filtered, q, departmentId, accessRoleId, all.data]);

  const active = filtered ? search : all;
  const data = filtered ? (search.data ?? (search.loading ? null : localMatches)) : all.data;
  const error = data ? null : active.error;

  return (
    <Screen scroll refreshing={active.refreshing} onRefresh={active.refresh} bottomInset={120}>
      <Header
        title="Employees"
        subtitle={
          data
            ? `${data.total} active ${data.total === 1 ? 'person' : 'people'} ${filtered ? 'match' : 'in the directory'}`
            : undefined
        }
        right={
          can('employees.create') ? (
            <IconButton
              icon="account-plus-outline"
              mode="contained"
              accessibilityLabel="Add employee"
              onPress={() => router.push('/employee/new')}
              style={{ borderRadius: radius.md }}
            />
          ) : undefined
        }
      />

      <Searchbar
        placeholder="Search by name, code or email"
        accessibilityLabel="Search employees"
        value={query}
        onChangeText={setQuery}
        autoCapitalize="none"
        autoCorrect={false}
        style={[styles.search, { backgroundColor: colors.surface, borderColor: colors.line }]}
        inputStyle={{ fontSize: 15 }}
        elevation={0}
      />

      {departments.length > 0 || accessRoles.length > 0 ? (
        <Row gap={spacing.sm} style={{ marginTop: spacing.sm }}>
          {departments.length > 0 ? (
            <View style={styles.flex}>
              <SelectField
                label="Department"
                value={departmentId}
                options={[
                  { value: '', label: 'All departments' },
                  ...departments.map((item) => ({ value: item.id, label: item.name })),
                ]}
                onChange={setDepartmentId}
              />
            </View>
          ) : null}
          {accessRoles.length > 0 ? (
            <View style={styles.flex}>
              <SelectField
                label="Role"
                value={accessRoleId}
                options={[
                  { value: '', label: 'All roles' },
                  ...accessRoles.map((item) => ({ value: item.id, label: item.name })),
                ]}
                onChange={setAccessRoleId}
              />
            </View>
          ) : null}
        </Row>
      ) : null}

      <Card onPress={() => router.push('/org-chart')} style={{ marginVertical: spacing.md }}>
        <MenuRow icon="sitemap-outline" title="Organization Chart" subtitle="Who reports to whom" />
      </Card>

      {error ? <ErrorState error={error} onRetry={active.reload} /> : null}
      {!data && !error ? <Loader label="Loading people…" /> : null}
      {data?.items.length === 0 ? (
        <EmptyState
          icon="account-search-outline"
          title={`No one matches${q ? ` “${q}”` : ' these filters'}`}
          message="Try a different name, code or email, or clear the filters."
        />
      ) : null}

      {data?.items.length ? (
        <Card padded={false}>
          {data.items.map((person, index) => (
            <View key={person.id}>
              {index > 0 ? <Divider inset={72} /> : null}
              <PersonRow person={person} />
            </View>
          ))}
        </Card>
      ) : null}
      {data && data.items.length > 0 && data.total > data.items.length ? (
        <Text variant="bodySmall" style={{ color: colors.ink3, textAlign: 'center', marginTop: spacing.md }}>
          Showing the first {data.items.length}. Search to find someone else.
        </Text>
      ) : null}
    </Screen>
  );
}

function PersonRow({ person }: { person: DirectoryPerson }) {
  const colors = useAppColors();
  const name = `${person.firstName} ${person.lastName}`.trim();
  const work = [person.designation?.name, person.department?.name, person.accessRole?.name].filter(Boolean).join(' · ');
  const content = (
    <Row gap={spacing.md} style={styles.row}>
      <Avatar name={name} photoUrl={person.photoUrl} size={44} />
      <View style={styles.flex}>
        <Text variant="titleSmall" style={{ color: colors.ink }} numberOfLines={1}>
          {name}
        </Text>
        <Text variant="bodySmall" style={{ color: colors.ink3 }} numberOfLines={1}>
          {person.email}
        </Text>
        {work ? (
          <Text variant="bodySmall" style={{ color: colors.ink2 }} numberOfLines={1}>
            {work}
          </Text>
        ) : null}
      </View>
      <View style={styles.side}>
        <Text style={[styles.code, { color: colors.ink2 }]}>{person.empCode}</Text>
        <StatusPill status={person.status} />
      </View>
    </Row>
  );

  // Older servers don't send `viewable`; the profile screen handles a 404.
  if (person.viewable === false) return content;
  return (
    <TouchableRipple accessibilityRole="link" onPress={() => router.push(`/employee/${person.id}`)}>
      {content}
    </TouchableRipple>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  search: { borderWidth: 1, borderRadius: radius.md },
  row: { paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  side: { alignItems: 'flex-end', gap: spacing.xs },
  code: { fontFamily: 'monospace', fontSize: 12 },
});
