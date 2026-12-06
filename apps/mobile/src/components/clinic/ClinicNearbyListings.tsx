import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { DashboardErrorBanner } from '@/components/dashboard/DashboardErrorBanner';
import { dashboardSectionGap } from '@/components/dashboard/dashboardLayout';
import { EmptyState } from '@/components/ui/EmptyState';
import { ListSearchFilterRow } from '@/components/ui/ListSearchFilterRow';
import { PageLoadingList } from '@/components/ui/PageLoadingState';
import { ResponsiveGrid } from '@/components/ui/ResponsiveLayout';
import { FillInListingCard } from '@/components/worker/FillInListingCard';
import { RoleListingCard } from '@/components/worker/RoleListingCard';
import { useClinicProfile } from '@/contexts/ClinicProfileContext';
import type { ClinicNearbyKind, ClinicNearbyState } from '@/hooks/useClinicNearbyListings';
import { hasActiveListSearch } from '@/lib/clinicListSearch';
import {
  DEFAULT_CLINIC_DISCOVER_FILTERS,
  filterClinicDiscoverJobs,
  filterClinicDiscoverShifts,
  getDefaultClinicDiscoverSort,
  type ClinicDiscoverFiltersState,
} from '@/lib/clinicDiscoverFilters';
import { FILL_IN_ICON } from '@/lib/fillInIcons';
import { CLINIC_PROFILE_LOCATIONS, CLINIC_PROFILE_PRACTICE } from '@/lib/routing';
import { useThemedStyles } from '@/theme';

type ClinicNearbyListingsProps = {
  kind: ClinicNearbyKind;
  /** State from `useClinicNearbyListings`, owned by the screen so pull-to-refresh can reload it. */
  nearby: ClinicNearbyState;
};

/**
 * Live roles or fill-ins posted by other clinics in the viewer's province.
 * Read-only: no apply, save, or messaging. Ordered nearest first when the
 * clinic has coordinates, otherwise newest first.
 */
export function ClinicNearbyListings({ kind, nearby }: ClinicNearbyListingsProps) {
  const { clinicProfile, isGroup } = useClinicProfile();
  const { province, jobs, shifts, isLoading, hasLoaded, loadError, reload } = nearby;
  const [searchQuery, setSearchQuery] = useState('');

  const styles = useThemedStyles(({ spacing }) => ({
    wrap: {
      gap: dashboardSectionGap(spacing),
    },
  }));

  const filters = useMemo<ClinicDiscoverFiltersState>(
    () => ({
      ...DEFAULT_CLINIC_DISCOVER_FILTERS,
      searchQuery,
      sort: getDefaultClinicDiscoverSort(clinicProfile),
    }),
    [clinicProfile, searchQuery],
  );

  const filteredJobs = useMemo(
    () => (kind === 'roles' ? filterClinicDiscoverJobs(jobs, clinicProfile, filters) : []),
    [clinicProfile, filters, jobs, kind],
  );
  const filteredShifts = useMemo(
    () => (kind === 'fill-ins' ? filterClinicDiscoverShifts(shifts, clinicProfile, filters) : []),
    [clinicProfile, filters, kind, shifts],
  );

  const sourceCount = kind === 'roles' ? jobs.length : shifts.length;
  const resultCount = kind === 'roles' ? filteredJobs.length : filteredShifts.length;
  const hasSearch = hasActiveListSearch(searchQuery);
  const noun = kind === 'roles' ? 'roles' : 'fill-ins';
  const sourceLabel = `${noun} from other clinics`;

  if (!province) {
    return (
      <EmptyState
        embedded
        icon="location-outline"
        title="Add your clinic province"
        message={
          isGroup
            ? 'Listings from other clinics in your province appear here. Add a complete location address first.'
            : 'Listings from other clinics in your province appear here.'
        }
        ctaLabel={isGroup ? 'Update locations' : 'Update practice profile'}
        onCtaPress={() => router.push(isGroup ? CLINIC_PROFILE_LOCATIONS : CLINIC_PROFILE_PRACTICE)}
      />
    );
  }

  if (loadError && sourceCount === 0) {
    return (
      <DashboardErrorBanner
        message={`Could not load ${sourceLabel}.`}
        onRetry={() => void reload()}
      />
    );
  }

  if ((isLoading || !hasLoaded) && sourceCount === 0) {
    return <PageLoadingList message={`Loading ${sourceLabel}…`} />;
  }

  if (sourceCount === 0) {
    return (
      <EmptyState
        embedded
        icon={kind === 'roles' ? 'briefcase-outline' : FILL_IN_ICON.outline}
        title={`No ${sourceLabel} yet`}
        message="When other clinics in your province post live listings, they will appear here."
      />
    );
  }

  return (
    <View style={styles.wrap}>
      {loadError ? (
        <DashboardErrorBanner
          message={`Could not refresh ${sourceLabel}.`}
          onRetry={() => void reload()}
        />
      ) : null}
      <ListSearchFilterRow
        value={searchQuery}
        onChange={setSearchQuery}
        placeholder={kind === 'roles' ? 'Search roles or clinics' : 'Search fill-ins or clinics'}
        accessibilityLabel={`Search ${sourceLabel}`}
      />
      {resultCount === 0 ? (
        <EmptyState
          embedded
          icon="search-outline"
          title={hasSearch ? `No ${noun} match your search` : `No ${sourceLabel} here`}
          message="Try a different search term."
        />
      ) : (
        <ResponsiveGrid maxColumns={3}>
          {kind === 'roles'
            ? filteredJobs.map((job) => (
                <RoleListingCard key={job.id} job={job} distanceLabel={job.distanceLabel} />
              ))
            : filteredShifts.map((shift) => (
                <FillInListingCard
                  key={shift.id}
                  shift={shift}
                  distanceLabel={shift.distanceLabel}
                  readOnly
                />
              ))}
        </ResponsiveGrid>
      )}
    </View>
  );
}
