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
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import {
  WorkerShiftDetailPanel,
  type WorkerShiftDetailOutcome,
} from '@/components/worker/WorkerShiftDetailPanel';
import { PageLoadingList } from '@/components/ui/PageLoadingState';
import { FileTabWell } from '@/components/dashboard/FileTabWell';
import { CoverageCardGrid } from '@/components/dashboard/CoverageCardGrid';
import { WorkerApplicationListCard } from '@/components/worker/WorkerApplicationListCard';
import { EmptyState } from '@/components/ui/EmptyState';
import { MasterDetailLayout } from '@/components/ui/MasterDetailLayout';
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
  resolveDefaultWorkerFillInsHubTab,
  type FillInsTabMode,
} from '@/lib/fillInFilters';
import { FILL_IN_ICON } from '@/lib/fillInIcons';
import { redirectEmbeddedCalendarDeepLink } from '@/lib/calendarNavigation';
import type { WorkerBrowseViewMode } from '@/lib/postingFilters';
import { toShiftCelebrationCandidates } from '@/lib/hiringCelebrationCandidates';
import {
  DEFAULT_WORKER_FILLIN_BROWSE_FILTERS,
  filterAndSortLiveShifts,
  type EnrichedLiveShiftPost,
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
  const params = useLocalSearchParams<{ mode?: string; date?: string; tab?: string; shiftId?: string }>();
  const { workerProfile, availabilityBlocks } = useWorkerProfile();
  const province = workerProfile?.province ?? 'NS';
  /** Nearby until load; then prefer Confirmed / Requested when those have upcoming items. */
  const [selectedMode, setSelectedMode] = useState<FillInsTabMode>('open');
  const hasAppliedDefaultTab = useRef(
    typeof params.tab === 'string' && isFillInsTabMode(params.tab),
  );
  const [viewMode, setViewMode] = useState<WorkerBrowseViewMode>('list');
  const [selectedShiftId, setSelectedShiftId] = useState<string | null>(
    typeof params.shiftId === 'string' ? params.shiftId : null,
  );
  /** After pane actions, keep this shift selected across the destination tab reload. */
  const pinnedShiftIdRef = useRef<string | null>(null);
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
  const useSplit = IS_WEB && isWide;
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
      hasAppliedDefaultTab.current = true;
      setSelectedMode(tab);
      return;
    }
    if (tab === 'availability') {
      router.push(WORKER_FILLIN_AVAILABILITY);
    }
  }, [params.tab]);

  useEffect(() => {
    if (typeof params.shiftId === 'string' && params.shiftId.length > 0) {
      setSelectedShiftId(params.shiftId);
    }
  }, [params.shiftId]);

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

  // Once after first load (no ?tab=): land on Confirmed, else Requested, else Nearby.
  useEffect(() => {
    if (hasAppliedDefaultTab.current || isLoading) return;
    hasAppliedDefaultTab.current = true;
    setSelectedMode(
      resolveDefaultWorkerFillInsHubTab({
        upcomingConfirmed: confirmedFillInCount,
        upcomingPending: pendingFillInCount,
      }),
    );
  }, [confirmedFillInCount, isLoading, pendingFillInCount]);

  const selectableShiftIds = useMemo(() => {
    if (selectedMode === 'open') {
      return filteredShifts.map((shift) => shift.id);
    }
    const rows =
      selectedMode === 'pending'
        ? upcomingInProgress
        : selectedMode === 'confirmed'
          ? upcomingConfirmed
          : [
              ...cancelledApplications,
              ...declinedApplications,
              ...pastConfirmed,
              ...pastInProgress,
            ];
    return rows
      .map((application) => application.shift_post_id)
      .filter((id): id is string => Boolean(id));
  }, [
    cancelledApplications,
    declinedApplications,
    filteredShifts,
    pastConfirmed,
    pastInProgress,
    selectedMode,
    upcomingConfirmed,
    upcomingInProgress,
  ]);

  const canUseMap = selectedMode === 'open';
  const useMapLayout = canUseMap && viewMode === 'map';
  const showOpenMap = useMapLayout && !isLoading && filteredShifts.length > 0;
  const useWebSplitMap =
    IS_WEB && isWide && useMapLayout && !isLoading && filteredShifts.length > 0;
  // Detail split only when not in map mode.
  const useDetailSplit = useSplit && !useMapLayout;
  const fillViewport = useDetailSplit || (showOpenMap && !useWebSplitMap);

  useEffect(() => {
    if (!canUseMap && viewMode === 'map') {
      setViewMode('list');
    }
  }, [canUseMap, viewMode]);

  useEffect(() => {
    if (!useDetailSplit) {
      return;
    }

    const pinned = pinnedShiftIdRef.current;
    if (pinned) {
      setSelectedShiftId(pinned);
      if (selectableShiftIds.includes(pinned)) {
        pinnedShiftIdRef.current = null;
      } else if (!isLoading && selectableShiftIds.length > 0) {
        // Destination tab loaded without this shift — stop pinning.
        pinnedShiftIdRef.current = null;
      }
      return;
    }

    if (selectableShiftIds.length === 0) {
      return;
    }
    setSelectedShiftId((current) => {
      if (current && selectableShiftIds.includes(current)) {
        return current;
      }
      const fromParams = typeof params.shiftId === 'string' ? params.shiftId : null;
      if (fromParams && selectableShiftIds.includes(fromParams)) {
        return fromParams;
      }
      return selectableShiftIds[0] ?? null;
    });
  }, [isLoading, params.shiftId, selectableShiftIds, useDetailSplit]);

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

  const handleSelectShift = useCallback(
    (shiftId: string) => {
      pinnedShiftIdRef.current = null;
      if (useSplit) {
        setSelectedShiftId(shiftId);
        if (viewMode === 'map') {
          setViewMode('list');
        }
        return;
      }
      router.push(getWorkerShiftDetailRoute(shiftId, 'fill-ins-tab'));
    },
    [useSplit, viewMode],
  );

  const handleApplicationSelect = useCallback(
    (applicationId: string) => {
      const application = applications.find((row) => row.id === applicationId);
      const shiftId = application?.shift_post_id;
      if (!shiftId) return;
      pinnedShiftIdRef.current = null;
      if (useSplit) {
        setSelectedShiftId(shiftId);
        return;
      }
      router.push(getWorkerShiftDetailRoute(shiftId, 'fill-ins-tab'));
    },
    [applications, useSplit],
  );

  const handleDetailOutcome = useCallback((outcome: WorkerShiftDetailOutcome) => {
    if (outcome.type === 'moved') {
      pinnedShiftIdRef.current = outcome.shiftId;
      setSelectedMode(outcome.tab);
      setSelectedShiftId(outcome.shiftId);
      return;
    }
    pinnedShiftIdRef.current = null;
    setSelectedShiftId(null);
  }, []);

  const mapElement = (
    <WorkerBrowseMap
      groups={mapGroups}
      workerCoords={workerCoords}
      province={province}
      unmappableCount={unmappableShiftCount}
      workerHasCoordinates={workerCoords != null}
      onSelectItem={(item) => {
        if (useSplit) {
          setSelectedShiftId(item.id);
          setViewMode('list');
          return;
        }
        router.push(getWorkerShiftDetailRoute(item.id, 'fill-ins-tab'));
      }}
    />
  );

  const styles = useThemedStyles(({ spacing }) => ({
    content: { gap: spacing.lg },
    contentFill: { flex: 1, minHeight: 0 },
    splitContent: {
      gap: spacing.md,
      flex: 1,
      minHeight: 0,
    },
    chrome: {
      flexShrink: 0,
      gap: spacing.md,
      paddingHorizontal: useDetailSplit ? spacing.lg : 0,
    },
    splitBody: {
      flex: 1,
      minHeight: 0,
    },
    masterPane: {
      gap: spacing.md,
      flex: 1,
      minHeight: 0,
      paddingHorizontal: spacing.lg,
      paddingTop: spacing.md,
      paddingBottom: spacing.lg,
    },
    detailEmpty: {
      flex: 1,
      minHeight: 0,
      padding: spacing.xl,
      justifyContent: 'center' as const,
    },
    panel: { gap: spacing.lg },
    panelFill: { flex: 1, minHeight: 0 },
    cardList: { gap: dashboardSectionGap(spacing) },
    browseControlsRow: {
      width: '100%' as const,
      flexShrink: 0,
      flexDirection: 'row' as const,
      alignItems: 'center' as const,
      gap: spacing.md,
    },
    controlsBlock: {
      width: '100%' as const,
      flexShrink: 0,
      flexGrow: 0,
      gap: spacing.md,
    },
    searchField: { flex: 1, minWidth: 0 },
    mapPanel: {
      width: '100%' as const,
      overflow: 'hidden' as const,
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

  const renderOpenListingCard = (shift: EnrichedLiveShiftPost) => (
    <FillInListingCard
      key={shift.id}
      shift={shift}
      distanceLabel={shift.distanceLabel}
      isSaved={savedShiftIds.has(shift.id)}
      onToggleSaved={() => void handleToggleSavedShift(shift.id, !savedShiftIds.has(shift.id))}
      onRequested={() => void load()}
      selected={useDetailSplit && selectedShiftId === shift.id}
      onSelect={useDetailSplit ? () => handleSelectShift(shift.id) : undefined}
    />
  );

  const openBrowseControls = (
    <View style={styles.controlsBlock}>
      <View style={styles.browseControlsRow}>
        <View style={styles.searchField}>
          <WorkerBrowseSearchBar
            value={searchQuery}
            onChange={setSearchQuery}
            placeholder="Search"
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
        <CoverageCardGrid columns={useDetailSplit ? 1 : undefined}>
          {featuredOpenShifts.map(renderOpenListingCard)}
        </CoverageCardGrid>
      ) : null}
      {showOpenFeaturedDivider ? (
        <FeaturedListingsSectionHeader label="More fill-ins" variant="rest" />
      ) : null}
      {standardOpenShifts.length > 0 ? (
        <CoverageCardGrid columns={useDetailSplit ? 1 : undefined}>
          {standardOpenShifts.map(renderOpenListingCard)}
        </CoverageCardGrid>
      ) : null}
    </View>
  );

  const renderApplicationCards = (rows: WorkerApplication[]) => (
    <CoverageCardGrid columns={useDetailSplit ? 1 : undefined}>
      {rows.map((application) => (
        <WorkerApplicationListCard
          key={application.id}
          application={application}
          onUpdated={() => void load()}
          returnTo="fill-ins-tab"
          selected={
            useDetailSplit &&
            Boolean(application.shift_post_id) &&
            selectedShiftId === application.shift_post_id
          }
          onSelect={useDetailSplit ? handleApplicationSelect : undefined}
        />
      ))}
    </CoverageCardGrid>
  );

  const tabListBody =
    selectedMode === 'open' ? (
      <View style={[styles.panel, showOpenMap && !useWebSplitMap ? styles.panelFill : null]}>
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
    ) : selectedMode === 'pending' ? (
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
        <View style={styles.applicationGroup}>{renderApplicationCards(upcomingInProgress)}</View>
      )
    ) : selectedMode === 'confirmed' ? (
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
          {renderApplicationCards(upcomingConfirmed)}
        </View>
      )
    ) : isLoading ? (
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
            {renderApplicationCards(cancelledApplications)}
          </View>
        ) : null}
        {declinedApplications.length > 0 ? (
          <View style={styles.applicationGroup}>
            <DashboardSectionHeader title="Declined" compact />
            {renderApplicationCards(declinedApplications)}
          </View>
        ) : null}
        {pastConfirmed.length > 0 ? (
          <View style={styles.applicationGroup}>
            <DashboardSectionHeader title="Filled in" compact />
            {renderApplicationCards(pastConfirmed)}
          </View>
        ) : null}
        {pastInProgress.length > 0 ? (
          <View style={styles.applicationGroup}>
            <DashboardSectionHeader title="Expired requests" compact />
            {renderApplicationCards(pastInProgress)}
          </View>
        ) : null}
      </>
    );

  const detailEmptyState = useMemo(() => {
    if (selectedMode === 'pending') {
      return {
        icon: 'hourglass-outline' as const,
        title: 'Select a request',
        message: 'Choose a cover request on the left to view status or withdraw.',
      };
    }
    if (selectedMode === 'confirmed') {
      return {
        icon: 'checkmark-circle-outline' as const,
        title: 'Select a confirmed fill-in',
        message: 'Choose a shift on the left to see clinic contact details.',
      };
    }
    if (selectedMode === 'history') {
      return {
        icon: 'time-outline' as const,
        title: 'Select a past fill-in',
        message: 'Choose a fill-in on the left to review its history.',
      };
    }
    return {
      icon: FILL_IN_ICON.outline,
      title: 'Select a fill-in',
      message: 'Choose a fill-in on the left to request cover or view details.',
    };
  }, [selectedMode]);

  const filtersAndList = (
    <FileTabWell
      tabs={fillInTabs}
      selected={selectedMode}
      onSelect={setSelectedMode}
      fillHeight={fillViewport}
    >
      {tabListBody}
    </FileTabWell>
  );

  return (
    <>
      <Screen
        title="Fill-ins"
        subtitle="Same-day cover by text — manage requests and confirmed shifts here."
        softHeaderDivider
        fillsContainer={fillViewport || useDetailSplit}
        scroll={!fillViewport && !useDetailSplit}
        scrollEnabled={!fillViewport && !useDetailSplit}
        refreshing={fillViewport || useDetailSplit ? undefined : refreshing}
        onRefresh={fillViewport || useDetailSplit ? undefined : onRefresh}
        refreshAccent="primary"
        constrainWidth={!useDetailSplit}
        contentContainerStyle={
          useDetailSplit
            ? { paddingHorizontal: 0, paddingBottom: 0, flex: 1, minHeight: 0 }
            : undefined
        }
      >
        <View
          style={[
            styles.content,
            fillViewport || useDetailSplit ? styles.contentFill : null,
            useDetailSplit ? styles.splitContent : null,
          ]}
        >
          {loadError ? (
            <DashboardErrorBanner
              message="Could not load fill-ins."
              onRetry={() => void load()}
            />
          ) : null}

          <View style={useDetailSplit ? styles.chrome : undefined}>
            <FillInAvailabilityStatusRow />
          </View>

          {useDetailSplit ? (
            <MasterDetailLayout
              roundedPanes
              flushTop
              equalPanes
              style={styles.splitBody}
              showDetail
              master={<View style={styles.masterPane}>{filtersAndList}</View>}
              detail={
                selectedShiftId ? (
                  <WorkerShiftDetailPanel
                    key={selectedShiftId}
                    shiftId={selectedShiftId}
                    embedded
                    returnTo="fill-ins-tab"
                    onOutcome={handleDetailOutcome}
                    onUpdated={() => void load()}
                  />
                ) : (
                  <View style={styles.detailEmpty}>
                    <EmptyState
                      embedded
                      fill
                      accent="primary"
                      icon={detailEmptyState.icon}
                      title={detailEmptyState.title}
                      message={detailEmptyState.message}
                    />
                  </View>
                )
              }
            />
          ) : (
            <View style={fillViewport ? styles.panelFill : undefined}>{filtersAndList}</View>
          )}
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
