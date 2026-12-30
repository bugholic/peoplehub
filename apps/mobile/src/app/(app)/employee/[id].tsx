import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { ContactCard } from '@/components/employee/contact-card';
import { DetailsCard } from '@/components/employee/details-card';
import { LeaveBalancesCard } from '@/components/employee/leave-balances-card';
import { ProfileHeader } from '@/components/employee/profile-header';
import { ProfileSections } from '@/components/employee/profile-sections';
import { ErrorState, Loader, Screen, StackHeader } from '@/components/ui';
import { useLocalQuery } from '@/hooks/use-local-query';
import { useMe } from '@/hooks/use-me';
import type { EmployeeDetail, Lookups } from '@/lib/types';
import { spacing } from '@/theme';

export default function EmployeeDetailScreen() {
  const params = useLocalSearchParams<{ id: string }>();
  const id = Array.isArray(params.id) ? params.id[0] : params.id;
  const { employeeId, organization, can, has } = useMe();
  const [refreshKey, setRefreshKey] = useState(0);

  const canEdit = can('employees.edit');
  const employee = useLocalQuery<EmployeeDetail>(`/api/employees/${id}`, { enabled: Boolean(id) });
  const lookups = useLocalQuery<Lookups>('/api/lookups', { enabled: canEdit });

  if (!employee.data) {
    return (
      <Screen>
        <StackHeader title="Employee" />
        {employee.error ? (
          <ErrorState error={employee.error} onRetry={employee.reload} />
        ) : (
          <Loader label="Loading profile…" />
        )}
      </Screen>
    );
  }

  const person = employee.data;
  const isSelf = person.id === employeeId;
  const canAdjustLeave = can('leave.adjust_balances');
  // Mirrors the API's rule (web src/app/api/leave/balances/route.ts): self, org-wide leave rights, or the direct manager.
  const canViewLeave =
    has('leave') &&
    (isSelf ||
      canAdjustLeave ||
      can('leave.approve_all') ||
      (can('leave.approve_team') && Boolean(employeeId) && person.reportingManager?.id === employeeId));
  // The engine refetches /api/me, the org chart and the directory after each write; this shows the answer at once.
  const onSaved = (updated: EmployeeDetail) => employee.mutate(() => updated);

  return (
    <Screen
      scroll
      bottomInset={spacing.xxxl}
      refreshing={employee.refreshing}
      onRefresh={() => {
        employee.refresh();
        setRefreshKey((key) => key + 1);
      }}
    >
      <StackHeader title={isSelf ? 'My profile' : 'Employee'} />
      <ProfileHeader
        employee={person}
        bannerUrl={organization?.bannerUrl ?? null}
        canChangePhoto={canEdit || isSelf}
        canDeactivate={can('employees.deactivate')}
        onPhotoChanged={(photoUrl) => employee.mutate((current) => (current ? { ...current, photoUrl } : current))}
        onDeactivated={onSaved}
      />
      <DetailsCard
        employee={person}
        lookups={lookups.data}
        canEdit={canEdit}
        showContact={!canEdit && !isSelf}
        onSaved={onSaved}
      />
      {canEdit || isSelf ? (
        <ContactCard
          key={`${person.id}|${person.email}|${person.phone ?? ''}`}
          employee={person}
          canEditEmail={canEdit}
          onSaved={onSaved}
        />
      ) : null}
      <ProfileSections key={person.id} employeeId={person.id} refreshKey={refreshKey} />
      {canViewLeave ? <LeaveBalancesCard employeeId={person.id} canAdjust={canAdjustLeave && !isSelf} /> : null}
    </Screen>
  );
}
