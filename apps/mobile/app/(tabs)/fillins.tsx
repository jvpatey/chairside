import {
  listLiveShiftPosts,
  listWorkerShiftApplications,
  isPastWorkerFillInApplication,
  getWorkerSavedShiftPostIds,
  saveShiftPost,
  unsaveShiftPost,
  type LiveShiftPost,
  type WorkerApplication,
} from '@chairside/api';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, View } from 'react-native';

import { HiringCelebrationModal } from '@/components/celebration/HiringCelebrationModal';
import { WorkerFillInBrowseFilters } from '@/components/clinic/PostingFilters';
import { DashboardEmptyState } from '@/components/dashboard/DashboardEmptyState';
import { DashboardErrorBanner } from '@/components/dashboard/DashboardErrorBanner';
import { dashboardSectionGap } from '@/components/dashboard/dashboardLayout';
import { DashboardSectionHeader } from '@/components/dashboard/DashboardSectionHeader';
import { FillInAvailabilityStatusRow } from '@/components/worker/FillInAvailabilityStatusRow';
import { FillInListingCard } from '@/components/worker/FillInListingCard';
import { FeaturedListingsSectionHeader } from '@/components/worker/FeaturedListingsDivider';
import { WorkerBrowseWebLayout } from '@/components/web/browse/WorkerBrowseWebLayout';
import { WorkerBrowseMap } from '@/components/worker/WorkerBrowseMap';
import { WorkerBrowseViewToggle } from '@/components/worker/WorkerBrowseViewToggle';
import { WorkerBrowseViewTransition } from '@/components/worker/WorkerBrowseViewTransition';
import { WorkerBrowseSearchBar } from '@/components/worker/WorkerBrowseSearchBar';
import { PageLoadingList } from '@/components/ui/PageLoadingState';
import { FileTabWell } from '@/components/dashboard/FileTabWell';
import { CoverageCardGrid } from '@/components/dashboard/CoverageCardGrid';
import { StaggeredList } from '@/components/ui/StaggeredList';
import { WorkerApplicationListCard } from '@/components/worker/WorkerApplicationListCard';
import { Screen } from '@/components/ui/Screen';
import { useApplicationTabBadge } from '@/contexts/ApplicationTabBadgeContext';
import { useAuth } from '@/contexts/AuthContext';
import { useWorkerProfile } from '@/contexts/WorkerProfileContext';
import { useHiringCelebration } from '@/hooks/useHiringCelebration';
import { usePullToRefresh } from '@/hooks/usePullToRefresh';
import { useRefreshOnFocus } from '@/hooks/useRefreshOnFocus';
import { useMarkGetStartedBrowseVisit } from '@/hooks/useMarkGetStartedBrowseVisit';
import { useRefreshOnForeground } from '@/hooks/useRefreshOnForeground';
import { partitionByPriorityListing } from '@/lib/listingPriority';
import { useResponsiveLayout } from '@/hooks/useResponsiveLayout';
import { useWorkerHiringCelebration } from '@/hooks/useWorkerHiringCelebration';
import {
  getWorkerOpenListExcludedShiftIds,
  isFillInsTabMode,
  partitionWorkerShiftApplications,
  type FillInsTabMode,
} from '@/lib/fillInFilters';
import { FILL_IN_ICON } from '@/lib/fillInIcons';
import { redirectEmbeddedCalendarDeepLink } from '@/lib/calendarNavigation';
import type { WorkerBrowseViewMode } from '@/lib/postingFilters';
import { toShiftCelebrationCandidates } from '@/lib/hiringCelebrationCandidates';
import {
  DEFAULT_WORKER_FILLIN_BROWSE_FILTERS,
  filterAndSortLiveShifts,
} from '@/lib/workerBrowseFilters';
import { getWorkerShiftDetailRoute, WORKER_FILLIN_AVAILABILITY } from '@/lib/routing';
import {
  countUnmappablePosts,
  groupWorkerMapItemsByClinic,
  toWorkerMapItemsFromShifts,
} from '@/lib/workerMapItems';
import { IS_WEB } from '@/lib/webPressableStyles';
import { useThemedStyles } from '@/theme';

export default function FillInsScreen() {
  useMarkGetStartedBrowseVisit('fillIns');
  const { user } = useAuth();
  const params = useLocalSearchParams<{ mode?: string; date?: string; tab?: string }>();
  const { workerProfile, availabilityBlocks } = useWorkerProfile();
  const province = workerProfile?.province ?? 'NS';
  /** Nearby (open) fill-ins lead; requests, confirmed and history follow. */
  const [selectedMode, setSelectedMode] = useState<FillInsTabMode>('open');
  const [viewMode, setViewMode] = useState<WorkerBrowseViewMode>('list');
  const [searchQuery, setSearchQuery] = useState(DEFAULT_WORKER_FILLIN_BROWSE_FILTERS.searchQuery);
  const [roleTypeFilter, setRoleTypeFilter] = useState(
    DEFAULT_WORKER_FILLIN_BROWSE_FILTERS.roleTypeFilter,
  );
  const [sort, setSort] = useState(DEFAULT_WORKER_FILLIN_BROWSE_FILTERS.sort);
  const [distanceFilter, setDistanceFilter] = useState(
    DEFAULT_WORKER_FILLIN_BROWSE_FILTERS.distanceFilter,
  );
  const [softwareFilter, setSoftwareFilter] = useState(
    DEFAULT_WORKER_FILLIN_BROWSE_FILTERS.softwareFilter,
  );
  const [payListedFilter, setPayListedFilter] = useState(
    DEFAULT_WORKER_FILLIN_BROWSE_FILTERS.payListedFilter,
  );
  const [availabilityFilter, setAvailabilityFilter] = useState(
    DEFAULT_WORKER_FILLIN_BROWSE_FILTERS.availabilityFilter,
  );
  const [savedOnlyFilter, setSavedOnlyFilter] = useState(
    DEFAULT_WORKER_FILLIN_BROWSE_FILTERS.savedOnlyFilter,
  );
  const [savedShiftIds, setSavedShiftIds] = useState<Set<string>>(new Set());
  const [shifts, setShifts] = useState<LiveShiftPost[]>([]);
  const [applications, setApplications] = useState<WorkerApplication[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const { isWide } = useResponsiveLayout();
  const { celebrationVisible, celebrationPayload, showCelebration, closeCelebration } =
    useHiringCelebration();
  const { checkApplications } = useWorkerHiringCelebration(showCelebration);
  const { markShiftPostsSeen, markApplicationsSeen } = useApplicationTabBadge();

  const load = useCallback(async () => {
    setIsLoading(true);
    setLoadError(false);
    try {
      const [shiftRows, applicationRows, savedIds] = await Promise.all([
        listLiveShiftPosts(province),
        user?.id ? listWorkerShiftApplications(user.id) : Promise.resolve([]),
        user?.id ? getWorkerSavedShiftPostIds(user.id) : Promise.resolve(new Set<string>()),
      ]);
      setShifts(shiftRows);
      setApplications(applicationRows);
      setSavedShiftIds(savedIds);
      await markShiftPostsSeen(shiftRows.map((shift) => shift.id));

      const pastShiftApplications = applicationRows.filter(isPastWorkerFillInApplication);
      if (pastShiftApplications.length > 0) {
        await markApplicationsSeen(pastShiftApplications.map((application) => application.id));
      }

      await checkApplications(toShiftCelebrationCandidates(applicationRows));
    } catch {
      setShifts([]);
      setApplications([]);
      setSavedShiftIds(new Set());
      setLoadError(true);
    } finally {
      setIsLoading(false);
    }
  }, [checkApplications, markApplicationsSeen, markShiftPostsSeen, province, user?.id]);

  useRefreshOnFocus(load);
  const { refreshing, onRefresh } = usePullToRefresh(load);
  useRefreshOnForeground(load);

  useEffect(() => {
    const redirect = redirectEmbeddedCalendarDeepLink(
      params.mode,
      typeof params.date === 'string' ? params.date : undefined,
      'worker',
    );
    if (redirect) {
      router.replace(redirect);
    }
  }, [params.date, params.mode]);

  useEffect(() => {
    const tab = params.tab;
    if (isFillInsTabMode(tab)) {
      setSelectedMode(tab);
      return;
    }
    if (tab === 'availability') {
      router.push(WORKER_FILLIN_AVAILABILITY);
    }
  }, [params.tab]);

  const filteredShifts = useMemo(() => {
    const excludedShiftIds = getWorkerOpenListExcludedShiftIds(applications);
    return filterAndSortLiveShifts(shifts, workerProfile, availabilityBlocks, {
      searchQuery,
      roleTypeFilter,
      sort,
      distanceFilter,
      softwareFilter,
      payListedFilter,
      availabilityFilter,
      savedOnlyFilter,
    }).filter(
      (shift) =>
        !excludedShiftIds.has(shift.id) &&
        (savedOnlyFilter !== 'saved_only' || savedShiftIds.has(shift.id)),
    );
  }, [
    applications,
    availabilityBlocks,
    availabilityFilter,
    distanceFilter,
    payListedFilter,
    roleTypeFilter,
    savedOnlyFilter,
    savedShiftIds,
    searchQuery,
    shifts,
    softwareFilter,
    sort,
    workerProfile,
  ]);

  const handleToggleSavedShift = useCallback(
    async (shiftId: string, nextSaved: boolean) => {
      if (!user?.id) return;
      const previous = new Set(savedShiftIds);
      setSavedShiftIds((current) => {
        const next = new Set(current);
        if (nextSaved) next.add(shiftId);
        else next.delete(shiftId);
        return next;
      });
      try {
        if (nextSaved) await saveShiftPost(shiftId);
        else await unsaveShiftPost(shiftId);
      } catch (error) {
        setSavedShiftIds(previous);
        Alert.alert(
          'Could not update saved fill-in',
          error instanceof Error ? error.message : 'Please try again.',
        );
      }
    },
    [savedShiftIds, user?.id],
  );

  const hasActiveFillInFilters =
    searchQuery.trim().length > 0 ||
    roleTypeFilter !== DEFAULT_WORKER_FILLIN_BROWSE_FILTERS.roleTypeFilter ||
    sort !== DEFAULT_WORKER_FILLIN_BROWSE_FILTERS.sort ||
    distanceFilter !== DEFAULT_WORKER_FILLIN_BROWSE_FILTERS.distanceFilter ||
    softwareFilter !== DEFAULT_WORKER_FILLIN_BROWSE_FILTERS.softwareFilter ||
    payListedFilter !== DEFAULT_WORKER_FILLIN_BROWSE_FILTERS.payListedFilter ||
    availabilityFilter !== DEFAULT_WORKER_FILLIN_BROWSE_FILTERS.availabilityFilter ||
    savedOnlyFilter !== DEFAULT_WORKER_FILLIN_BROWSE_FILTERS.savedOnlyFilter;

  const {
    upcomingConfirmed,
    pastConfirmed,
    pastInProgress,
    upcomingInProgress,
    cancelledApplications,
    declinedApplications,
  } = useMemo(() => partitionWorkerShiftApplications(applications), [applications]);
  const pendingFillInCount = upcomingInProgress.length;
  const confirmedFillInCount = upcomingConfirmed.length;
  const historyFillInCount =
    cancelledApplications.length +
    declinedApplications.length +
    pastConfirmed.length +
    pastInProgress.length;
  const mapGroups = useMemo(
    () => groupWorkerMapItemsByClinic(toWorkerMapItemsFromShifts(filteredShifts, savedShiftIds)),
    [filteredShifts, savedShiftIds],
  );
  const unmappableShiftCount = useMemo(
    () => countUnmappablePosts(filteredShifts),
    [filteredShifts],
  );
  const workerCoords =
    workerProfile?.latitude != null && workerProfile?.longitude != null
      ? { latitude: workerProfile.latitude, longitude: workerProfile.longitude }
      : null;
  const canUseMap = selectedMode === 'open';
  const useMapLayout = canUseMap && viewMode === 'map';
  const showOpenMap = useMapLayout && !isLoading && filteredShifts.length > 0;
  const useWebSplitMap =
    IS_WEB && isWide && useMapLayout && !isLoading && filteredShifts.length > 0;
  const fillMapViewport = showOpenMap && !useWebSplitMap;

  useEffect(() => {
    if (!canUseMap && viewMode === 'map') {
      setViewMode('list');
    }
  }, [canUseMap, viewMode]);

  const mapElement = (
    <WorkerBrowseMap
      groups={mapGroups}
      workerCoords={workerCoords}
      province={province}
      unmappableCount={unmappableShiftCount}
      workerHasCoordinates={workerCoords != null}
      onSelectItem={(item) => router.push(getWorkerShiftDetailRoute(item.id, 'fill-ins-tab'))}
    />
  );

  const styles = useThemedStyles(({ spacing }) => ({
    content: { gap: spacing.lg },
    contentFill: { flex: 1, minHeight: 0 },
    panel: { gap: spacing.lg },
    panelFill: { flex: 1, minHeight: 0 },
    cardList: { gap: dashboardSectionGap(spacing) },
    browseControlsRow: {
      width: '100%',
      flexShrink: 0,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
    },
    controlsBlock: {
      width: '100%',
      flexShrink: 0,
      flexGrow: 0,
      gap: spacing.md,
    },
    controlRow: {
      width: '100%',
      flexShrink: 0,
    },
    searchField: { flex: 1, minWidth: 0 },
    mapPanel: {
      width: '100%',
      overflow: 'hidden',
      flex: 1,
      minHeight: 0,
    },
    applicationGroup: { gap: spacing.sm },
  }));

  const fillInTabs = useMemo(
    () => [
      {
        value: 'open' as const,
        label: 'Nearby',
        count: filteredShifts.length,
        accent: 'primary' as const,
        icon: FILL_IN_ICON.outline,
      },
      {
        value: 'pending' as const,
        label: 'Requested',
        count: pendingFillInCount,
        accent: 'primary' as const,
        icon: 'hourglass-outline' as const,
      },
      {
        value: 'confirmed' as const,
        label: 'Confirmed',
        count: confirmedFillInCount,
        accent: 'primary' as const,
        icon: 'checkmark-circle-outline' as const,
      },
      {
        value: 'history' as const,
        label: 'History',
        count: historyFillInCount,
        accent: 'primary' as const,
        icon: 'time-outline' as const,
      },
    ],
    [confirmedFillInCount, filteredShifts.length, historyFillInCount, pendingFillInCount],
  );

  const { featured: featuredOpenShifts, standard: standardOpenShifts } = useMemo(
    () => partitionByPriorityListing(filteredShifts),
    [filteredShifts],
  );
  const showOpenFeaturedDivider =
    featuredOpenShifts.length > 0 && standardOpenShifts.length > 0;

  const openBrowseControls = (
    <View style={styles.controlsBlock}>
      <View style={styles.browseControlsRow}>
        <View style={styles.searchField}>
          <WorkerBrowseSearchBar
            value={searchQuery}
            onChange={setSearchQuery}
            placeholder="Search by clinic, city, or date"
            accessibilityLabel="Search open fill-ins"
          />
        </View>
        <WorkerBrowseViewToggle selected={viewMode} onChange={setViewMode} />
        <WorkerFillInBrowseFilters
          roleTypeFilter={roleTypeFilter}
          sort={sort}
          distanceFilter={distanceFilter}
          softwareFilter={softwareFilter}
          payListedFilter={payListedFilter}
          availabilityFilter={availabilityFilter}
          savedOnlyFilter={savedOnlyFilter}
          onRoleTypeChange={setRoleTypeFilter}
          onSortChange={setSort}
          onDistanceFilterChange={setDistanceFilter}
          onSoftwareFilterChange={setSoftwareFilter}
          onPayListedFilterChange={setPayListedFilter}
          onAvailabilityFilterChange={setAvailabilityFilter}
          onSavedOnlyFilterChange={setSavedOnlyFilter}
        />
      </View>
    </View>
  );

  const openListContent = isLoading ? (
    <PageLoadingList rowCount={4} />
  ) : filteredShifts.length === 0 ? (
    <DashboardEmptyState
      embedded
      accent="primary"
      icon={FILL_IN_ICON.outline}
      title={hasActiveFillInFilters ? 'No fill-ins match your filters' : 'No open fill-ins nearby yet'}
      message={
        hasActiveFillInFilters
          ? 'Try another city, role, or date — texts still arrive for matching cover.'
          : 'We’ll text you when same-day cover opens near you.'
      }
    />
  ) : (
    <View style={styles.cardList}>
      {featuredOpenShifts.length > 0 ? (
        <FeaturedListingsSectionHeader
          label="Featured"
          variant="featured"
          accent="primary"
        />
      ) : null}
      {featuredOpenShifts.length > 0 ? (
        <CoverageCardGrid>
          {featuredOpenShifts.map((shift) => (
            <FillInListingCard
              key={shift.id}
              shift={shift}
              distanceLabel={shift.distanceLabel}
              isSaved={savedShiftIds.has(shift.id)}
              onToggleSaved={() =>
                void handleToggleSavedShift(shift.id, !savedShiftIds.has(shift.id))
              }
              onPress={() => router.push(getWorkerShiftDetailRoute(shift.id, 'fill-ins-tab'))}
            />
          ))}
        </CoverageCardGrid>
      ) : null}
      {showOpenFeaturedDivider ? (
        <FeaturedListingsSectionHeader label="More fill-ins" variant="rest" />
      ) : null}
      {standardOpenShifts.length > 0 ? (
        <CoverageCardGrid>
          {standardOpenShifts.map((shift) => (
            <FillInListingCard
              key={shift.id}
              shift={shift}
              distanceLabel={shift.distanceLabel}
              isSaved={savedShiftIds.has(shift.id)}
              onToggleSaved={() =>
                void handleToggleSavedShift(shift.id, !savedShiftIds.has(shift.id))
              }
              onPress={() => router.push(getWorkerShiftDetailRoute(shift.id, 'fill-ins-tab'))}
            />
          ))}
        </CoverageCardGrid>
      ) : null}
    </View>
  );

  const openPanelBody = (
    <View style={[styles.panel, fillMapViewport ? styles.panelFill : null]}>
      {openBrowseControls}
      {useWebSplitMap ? (
        <WorkerBrowseWebLayout showMap list={openListContent} map={mapElement} />
      ) : (
        <WorkerBrowseViewTransition
          mode={showOpenMap ? 'map' : 'list'}
          style={showOpenMap ? styles.mapPanel : undefined}>
          {showOpenMap ? mapElement : openListContent}
        </WorkerBrowseViewTransition>
      )}
    </View>
  );

  return (
    <>
      <Screen
        title="Fill-ins"
        subtitle="Same-day cover by text — manage requests and confirmed shifts here."
        softHeaderDivider
        fillsContainer={fillMapViewport}
        scroll={!fillMapViewport}
        scrollEnabled={!fillMapViewport}
        refreshing={fillMapViewport ? undefined : refreshing}
        onRefresh={fillMapViewport ? undefined : onRefresh}
        refreshAccent="primary"
      >
        <View style={[styles.content, fillMapViewport ? styles.contentFill : null]}>
          {loadError ? (
            <DashboardErrorBanner
              message="Could not load fill-ins."
              onRetry={() => void load()}
            />
          ) : null}
          <FillInAvailabilityStatusRow />

          <View style={fillMapViewport ? styles.panelFill : undefined}>
            <FileTabWell
              tabs={fillInTabs}
              selected={selectedMode}
              onSelect={setSelectedMode}
              fillHeight={fillMapViewport}
            >
            {selectedMode === 'open' ? openPanelBody : null}

            {selectedMode === 'pending' ? (
              isLoading ? (
                <PageLoadingList rowCount={3} />
              ) : pendingFillInCount === 0 ? (
                <DashboardEmptyState
                  embedded
                  accent="primary"
                  icon="hourglass-outline"
                  title="No requested cover yet"
                  message="Request an open fill-in and it stays here until the clinic responds."
                />
              ) : (
                <View style={styles.applicationGroup}>
                  <StaggeredList>
                    {upcomingInProgress.map((application) => (
                      <WorkerApplicationListCard
                        key={application.id}
                        application={application}
                        onUpdated={() => void load()}
                        returnTo="fill-ins-tab"
                      />
                    ))}
                  </StaggeredList>
                </View>
              )
            ) : null}

            {selectedMode === 'confirmed' ? (
              isLoading ? (
                <PageLoadingList rowCount={3} />
              ) : confirmedFillInCount === 0 ? (
                <DashboardEmptyState
                  embedded
                  accent="primary"
                  icon="checkmark-circle-outline"
                  title="No confirmed fill-ins yet"
                  message="Confirmed cover shows up here with the shift details."
                />
              ) : (
                <View style={styles.applicationGroup}>
                  <DashboardSectionHeader title="Upcoming confirmed" compact />
                  <StaggeredList>
                    {upcomingConfirmed.map((application) => (
                      <WorkerApplicationListCard
                        key={application.id}
                        application={application}
                        onUpdated={() => void load()}
                        returnTo="fill-ins-tab"
                      />
                    ))}
                  </StaggeredList>
                </View>
              )
            ) : null}

            {selectedMode === 'history' ? (
              isLoading ? (
                <PageLoadingList rowCount={3} />
              ) : historyFillInCount === 0 ? (
                <DashboardEmptyState
                  embedded
                  accent="primary"
                  icon="time-outline"
                  title="No fill-in history yet"
                  message="Past cover — filled, declined, or cancelled — lands here."
                />
              ) : (
                <>
                  {cancelledApplications.length > 0 ? (
                    <View style={styles.applicationGroup}>
                      <DashboardSectionHeader title="Cancelled" compact />
                      <StaggeredList>
                        {cancelledApplications.map((application) => (
                          <WorkerApplicationListCard
                            key={application.id}
                            application={application}
                            onUpdated={() => void load()}
                            returnTo="fill-ins-tab"
                          />
                        ))}
                      </StaggeredList>
                    </View>
                  ) : null}
                  {declinedApplications.length > 0 ? (
                    <View style={styles.applicationGroup}>
                      <DashboardSectionHeader title="Declined" compact />
                      <StaggeredList>
                        {declinedApplications.map((application) => (
                          <WorkerApplicationListCard
                            key={application.id}
                            application={application}
                            onUpdated={() => void load()}
                            returnTo="fill-ins-tab"
                          />
                        ))}
                      </StaggeredList>
                    </View>
                  ) : null}
                  {pastConfirmed.length > 0 ? (
                    <View style={styles.applicationGroup}>
                      <DashboardSectionHeader title="Filled in" compact />
                      <StaggeredList>
                        {pastConfirmed.map((application) => (
                          <WorkerApplicationListCard
                            key={application.id}
                            application={application}
                            onUpdated={() => void load()}
                            returnTo="fill-ins-tab"
                          />
                        ))}
                      </StaggeredList>
                    </View>
                  ) : null}
                  {pastInProgress.length > 0 ? (
                    <View style={styles.applicationGroup}>
                      <DashboardSectionHeader title="Expired requests" compact />
                      <StaggeredList>
                        {pastInProgress.map((application) => (
                          <WorkerApplicationListCard
                            key={application.id}
                            application={application}
                            onUpdated={() => void load()}
                            returnTo="fill-ins-tab"
                          />
                        ))}
                      </StaggeredList>
                    </View>
                  ) : null}
                </>
              )
            ) : null}
          </FileTabWell>
          </View>
        </View>
      </Screen>
      <HiringCelebrationModal
        visible={celebrationVisible}
        payload={celebrationPayload}
        onClose={() => void closeCelebration()}
      />
    </>
  );
}
