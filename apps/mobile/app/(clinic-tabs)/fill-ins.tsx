import {
  getShiftPostApplicationCount,
  getShiftPostListingViewCountsMap,
  getShiftPostPendingApplicationCountsMap,
  listShiftPosts,
  type ShiftPost,
} from '@chairside/api';
import type { Href } from 'expo-router';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  LayoutAnimation,
  Platform,
  ScrollView,
  UIManager,
  View,
} from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';

import { ClinicLocationScopeSwitcher } from '@/components/clinic/ClinicLocationScopeSwitcher';
import {
  ClinicNearbyToggle,
  type ClinicListingScope,
} from '@/components/clinic/ClinicNearbyToggle';
import { ClinicNearbyListings } from '@/components/clinic/ClinicNearbyListings';
import { FillInCoveragePanel } from '@/components/clinic/FillInCoveragePanel';
import { ListSearchFilterRow } from '@/components/ui/ListSearchFilterRow';
import { FillInPostingCard } from '@/components/clinic/FillInPostingCard';
import { FillInBalanceCard } from '@/components/clinic/FillInBalanceCard';
import { ShiftPostingFilters } from '@/components/clinic/PostingFilters';
import { HiringCelebrationModal } from '@/components/celebration/HiringCelebrationModal';
import { OnboardingButton } from '@/components/onboarding/OnboardingButton';
import { DashboardErrorBanner } from '@/components/dashboard/DashboardErrorBanner';
import { DashboardQuickActionsRow } from '@/components/dashboard/DashboardQuickActionsRow';
import { DashboardSectionHeader } from '@/components/dashboard/DashboardSectionHeader';
import { EmptyState } from '@/components/ui/EmptyState';
import { FadeSwap } from '@/components/ui/FadeSwap';
import { FormSuccessBanner } from '@/components/ui/FormSuccessBanner';
import { PageLoadingList } from '@/components/ui/PageLoadingState';
import { FileTabWell } from '@/components/dashboard/FileTabWell';
import { MasterDetailLayout } from '@/components/ui/MasterDetailLayout';
import { StaggeredList } from '@/components/ui/StaggeredList';
import { Screen } from '@/components/ui/Screen';
import { useClinicProfile } from '@/contexts/ClinicProfileContext';
import { useFillInPending } from '@/contexts/FillInPendingContext';
import { useClinicActingContext } from '@/hooks/useClinicActingContext';
import { useClinicApplicationRealtime } from '@/hooks/useApplicationRealtime';
import { useClinicNearbyListings } from '@/hooks/useClinicNearbyListings';
import { useClinicUpgradePrompt } from '@/hooks/useClinicUpgradePrompt';
import { useResponsiveLayout } from '@/hooks/useResponsiveLayout';
import { useHiringCelebration } from '@/hooks/useHiringCelebration';
import { usePullToRefresh } from '@/hooks/usePullToRefresh';
import { useRefreshOnFocus } from '@/hooks/useRefreshOnFocus';
import { useRefreshOnForeground } from '@/hooks/useRefreshOnForeground';
import {
  countActiveFillIns,
  filterShiftPostsForFillInsListMode,
  type FillInsListMode,
} from '@/lib/fillInFilters';
import { guardClinicPosting } from '@/lib/clinicPostingGuard';
import { FILL_IN_ICON } from '@/lib/fillInIcons';
import { redirectEmbeddedCalendarDeepLink } from '@/lib/calendarNavigation';
import {
  DEFAULT_CLINIC_FILL_IN_SORT,
  HISTORY_SHIFT_STATUS_FILTER_OPTIONS,
  sortClinicFillInPosts,
  type ClinicFillInSort,
  type RoleTypeFilter,
  type ShiftDateFilter,
  type ShiftStatusFilter,
} from '@/lib/postingFilters';
import { hasActiveListSearch, matchesShiftPostSearch } from '@/lib/clinicListSearch';
import {
  getClinicShiftApplicantsRoute,
  getPostShiftRoute,
} from '@/lib/routing';
import {
  fillInBalanceDismissKey,
  useDismissedFillInBalanceAlert,
} from '@/hooks/useDismissedFillInBalanceAlert';
import { useFillInPostingState } from '@/hooks/useFillInPostingState';
import { fillInNeedsPurchase, resolveFillInGate } from '@/lib/fillInPostingState';
import { IS_WEB } from '@/lib/webPressableStyles';
import { useThemedStyles } from '@/theme';

function sectionTitleWithCount(title: string, count: number) {
  return count > 0 ? `${title} (${count})` : title;
}

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

function animateFillInsColumnLayout() {
  LayoutAnimation.configureNext({
    duration: 300,
    create: {
      type: LayoutAnimation.Types.easeInEaseOut,
      property: LayoutAnimation.Properties.opacity,
    },
    update: { type: LayoutAnimation.Types.easeInEaseOut },
    delete: {
      type: LayoutAnimation.Types.easeInEaseOut,
      property: LayoutAnimation.Properties.opacity,
    },
  });
}

const LIST_BODY_ENTER = FadeIn.duration(220);
const LIST_BODY_EXIT = FadeOut.duration(140);

const SCREEN_SUBTITLE =
  'Dental professionals are texted when you post — you’ll get a text when someone requests.';
/** Phone layout hides the search/filter row until the list is long enough to need it. */
const MIN_FILL_INS_FOR_SEARCH = 5;

export default function ClinicFillInsScreen() {
  const { isWide } = useResponsiveLayout();
  // Phone/narrow layout: trim the stack above the list so live fill-ins show first.
  const compact = !isWide;
  // List+detail split is web-only — matches Applications (iPad sidebar is too cramped).
  const useSplit = IS_WEB && isWide;
  const { clinicId, scopedLocationIds, isGroup, accessibleLocations, isOwner, locationScope } =
    useClinicActingContext();
  const params = useLocalSearchParams<{
    mode?: string;
    date?: string;
    posted?: string;
    list?: string;
    shiftId?: string;
  }>();
  const { clinicProfile, isProfileComplete, locations } = useClinicProfile();
  const { refreshPending } = useFillInPending();
  const {
    refreshBilling,
    upgradePrompt,
    buyFillInCredit,
    fillInCreditPackage,
    isPurchasingFillIn,
  } = useClinicUpgradePrompt();
  // Per-post pricing: group accounts gate on the selected location; "all locations" is gated on post.
  const fillInGate = resolveFillInGate(isGroup, locationScope, accessibleLocations);
  const { state: fillInState, refresh: refreshFillInState } = useFillInPostingState(
    fillInGate.locationId,
    fillInGate.enabled,
  );
  const [listScope, setListScope] = useState<ClinicListingScope>('mine');
  const nearby = useClinicNearbyListings('fill-ins', listScope === 'nearby');
  const reloadNearby = nearby.reload;
  const [shifts, setShifts] = useState<ShiftPost[]>([]);
  const [pendingCounts, setPendingCounts] = useState<Record<string, number>>({});
  const [applicationCounts, setApplicationCounts] = useState<Record<string, number>>({});
  const [viewCounts, setViewCounts] = useState<Record<string, number>>({});
  const [expandedShiftId, setExpandedShiftId] = useState<string | null>(null);
  const [selectedShiftId, setSelectedShiftId] = useState<string | null>(
    typeof params.shiftId === 'string' ? params.shiftId : null,
  );
  const [fillInsListMode, setFillInsListMode] = useState<FillInsListMode>('active');
  const [shiftStatusFilter, setShiftStatusFilter] = useState<ShiftStatusFilter>('open');
  const [shiftRoleTypeFilter, setShiftRoleTypeFilter] = useState<RoleTypeFilter>('all');
  const [shiftDateFilter, setShiftDateFilter] = useState<ShiftDateFilter>('all');
  const [shiftSort, setShiftSort] = useState<ClinicFillInSort>(DEFAULT_CLINIC_FILL_IN_SORT);
  const [shiftSearchQuery, setShiftSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [postedNotice, setPostedNotice] = useState(
    () => params.posted === '1' || params.posted === 'true',
  );
  const hasLoadedOnce = useRef(false);
  const { celebrationVisible, celebrationPayload, showCelebration, closeCelebration } =
    useHiringCelebration();

  const styles = useThemedStyles(({ spacing }) => ({
    wrap: { gap: spacing.xl },
    list: { gap: spacing.md },
    content: {
      gap: spacing.md,
      flex: useSplit ? 1 : undefined,
      minHeight: useSplit ? 0 : undefined,
    },
    splitContent: {
      // Match chrome gap so the credits banner has equal space above and below.
      gap: spacing.md,
      flex: 1,
      minHeight: 0,
    },
    // Toggle + credits stay above the list/split; never shrink into the panes.
    chrome: {
      flexShrink: 0,
      gap: spacing.md,
    },
    splitChromePad: {
      paddingHorizontal: spacing.lg,
    },
    splitBody: {
      flex: 1,
      minHeight: 0,
    },
    // Matches MasterDetailLayout rounded-pane horizontal inset so nearby doesn't reflow chrome.
    nearbySplitPane: {
      flex: 1,
      minHeight: 0,
      paddingHorizontal: spacing.lg,
      paddingBottom: spacing.md,
    },
    nearbySplitScroll: {
      flexGrow: 1,
      paddingBottom: spacing.lg,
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
    // Flex chain so FileTabWell can fill + scroll inside the split master pane.
    section: {
      gap: spacing.sm,
      flex: useSplit ? 1 : undefined,
      minHeight: useSplit ? 0 : undefined,
    },
    // Scope toggle + compact Post button; wraps below the toggle on very narrow screens.
    controlRow: {
      flexDirection: 'row' as const,
      alignItems: 'center' as const,
      justifyContent: 'space-between' as const,
      flexWrap: 'wrap' as const,
      gap: spacing.sm,
    },
    postButton: {
      alignSelf: 'center' as const,
    },
    // Matches the scope toggle's height so the two controls line up.
    postButtonSurface: {
      minHeight: 52,
      paddingHorizontal: spacing.lg,
    },
  }));

  const filteredShifts = useMemo(() => {
    const filtered = filterShiftPostsForFillInsListMode(
      shifts,
      fillInsListMode,
      shiftStatusFilter,
      shiftRoleTypeFilter,
      shiftDateFilter,
    ).filter((shift) => matchesShiftPostSearch(shift, shiftSearchQuery));
    // Drafts are already ordered by last edited in the filter.
    return fillInsListMode === 'drafts'
      ? filtered
      : sortClinicFillInPosts(filtered, shiftSort, pendingCounts);
  }, [
    fillInsListMode,
    pendingCounts,
    shiftDateFilter,
    shiftRoleTypeFilter,
    shiftSearchQuery,
    shiftSort,
    shiftStatusFilter,
    shifts,
  ]);

  const hasShiftSearch = hasActiveListSearch(shiftSearchQuery);
  const activeFillInCount = useMemo(() => countActiveFillIns(shifts), [shifts]);
  const historyFillInCount = useMemo(
    () => filterShiftPostsForFillInsListMode(shifts, 'history', 'all', 'all', 'all').length,
    [shifts],
  );
  const draftFillInCount = useMemo(
    () => filterShiftPostsForFillInsListMode(shifts, 'drafts', 'all', 'all', 'all').length,
    [shifts],
  );
  const fillInsListTabs = useMemo(() => {
    // Phone keeps the strip short: the Drafts tab appears once a draft exists
    // (or while it's selected). Wider layouts always show it.
    const showDraftsTab = draftFillInCount > 0 || fillInsListMode === 'drafts' || !compact;
    return [
      {
        value: 'active' as const,
        label: 'Open',
        count: activeFillInCount,
        accent: 'secondary' as const,
        icon: FILL_IN_ICON.outline,
      },
      ...(showDraftsTab
        ? [
            {
              value: 'drafts' as const,
              label: 'Drafts',
              count: draftFillInCount,
              accent: 'secondary' as const,
              icon: 'create-outline' as const,
            },
          ]
        : []),
      {
        value: 'history' as const,
        label: 'History',
        count: historyFillInCount,
        accent: 'secondary' as const,
        icon: 'time-outline' as const,
      },
    ];
  }, [activeFillInCount, draftFillInCount, fillInsListMode, historyFillInCount, compact]);

  useEffect(() => {
    if (params.posted === '1' || params.posted === 'true') {
      // Publish often happens after editing a draft (Drafts tab) or browsing nearby.
      // Force the pane that can show the new live post; otherwise the success banner
      // appears over an empty Drafts / Other clinics view.
      setPostedNotice(true);
      setListScope('mine');
      setFillInsListMode('active');
      setShiftStatusFilter('open');
      setShiftDateFilter('all');
      setShiftRoleTypeFilter('all');
      setShiftSearchQuery('');
      setExpandedShiftId(null);
    }
  }, [params.posted]);

  useEffect(() => {
    if (params.list === 'drafts') {
      setFillInsListMode('drafts');
    }
    if (params.list === 'active' || params.list === 'open') {
      setFillInsListMode('active');
      setListScope('mine');
    }
  }, [params.list]);

  useEffect(() => {
    if (typeof params.shiftId === 'string' && params.shiftId.length > 0) {
      setSelectedShiftId(params.shiftId);
      setListScope('mine');
    }
  }, [params.shiftId]);

  useEffect(() => {
    if (!useSplit) {
      setSelectedShiftId(null);
      return;
    }
    if (filteredShifts.length === 0) {
      return;
    }
    setSelectedShiftId((current) => {
      if (current && filteredShifts.some((row) => row.id === current)) {
        return current;
      }
      const fromParams = typeof params.shiftId === 'string' ? params.shiftId : null;
      if (fromParams && filteredShifts.some((row) => row.id === fromParams)) {
        return fromParams;
      }
      return filteredShifts[0]?.id ?? null;
    });
  }, [filteredShifts, params.shiftId, useSplit]);

  useEffect(() => {
    if (!postedNotice) return;
    const timer = setTimeout(() => setPostedNotice(false), 8000);
    return () => clearTimeout(timer);
  }, [postedNotice]);

  const hasShiftFilters =
    shiftSort !== DEFAULT_CLINIC_FILL_IN_SORT ||
    (fillInsListMode === 'history' &&
      (shiftStatusFilter !== 'all' ||
        shiftRoleTypeFilter !== 'all' ||
        shiftDateFilter !== 'all')) ||
    (fillInsListMode === 'active' &&
      (shiftStatusFilter !== 'open' || shiftRoleTypeFilter !== 'all' || shiftDateFilter !== 'all'));

  // Phone: a one-or-two item list doesn't need search/filters. Keep the row whenever the clinic
  // has an active search/filter so it can always be cleared.
  const showShiftSearch =
    !compact || shifts.length >= MIN_FILL_INS_FOR_SEARCH || hasShiftSearch || hasShiftFilters;

  const handleFillInsListModeChange = (value: FillInsListMode) => {
    if (value === fillInsListMode) return;
    animateFillInsColumnLayout();
    setFillInsListMode(value);
    setExpandedShiftId(null);
    if (value === 'active') {
      setShiftStatusFilter('open');
      setShiftDateFilter('all');
      return;
    }
    setShiftStatusFilter('all');
    setShiftDateFilter('all');
  };

  const load = useCallback(async () => {
    if (!clinicId) {
      setShifts([]);
      setLoadError(false);
      setIsLoading(false);
      return;
    }

    if (!hasLoadedOnce.current) {
      setIsLoading(true);
    }
    setLoadError(false);

    try {
      const locationOpts = { locationIds: scopedLocationIds } as const;
      const [shiftPosts, counts] = await Promise.all([
        listShiftPosts(clinicId, locationOpts),
        getShiftPostPendingApplicationCountsMap(clinicId, locationOpts),
      ]);

      const applicationCountEntries = await Promise.all(
        shiftPosts.map(async (shift) => {
          const count = await getShiftPostApplicationCount(clinicId, shift.id);
          return [shift.id, count] as const;
        }),
      );
      const views = await getShiftPostListingViewCountsMap(shiftPosts.map((shift) => shift.id));

      setShifts(shiftPosts);
      setPendingCounts(counts);
      setApplicationCounts(Object.fromEntries(applicationCountEntries));
      setViewCounts(views);
      await refreshPending();
      await refreshBilling();
      await refreshFillInState();
      hasLoadedOnce.current = true;
    } catch {
      setLoadError(true);
    } finally {
      setIsLoading(false);
    }
  }, [clinicId, refreshBilling, refreshFillInState, refreshPending, scopedLocationIds]);

  useEffect(() => {
    const redirect = redirectEmbeddedCalendarDeepLink(
      params.mode,
      typeof params.date === 'string' ? params.date : undefined,
      'clinic',
    );
    if (redirect) {
      router.replace(redirect);
    }
  }, [params.date, params.mode]);

  useRefreshOnFocus(load);
  useRefreshOnForeground(load);

  // Live cover-request / confirm updates while this screen stays open (SMS can land first).
  const realtimeReloadTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scheduleRealtimeReload = useCallback(() => {
    if (realtimeReloadTimerRef.current) clearTimeout(realtimeReloadTimerRef.current);
    realtimeReloadTimerRef.current = setTimeout(() => {
      realtimeReloadTimerRef.current = null;
      void load();
    }, 400);
  }, [load]);
  useEffect(
    () => () => {
      if (realtimeReloadTimerRef.current) clearTimeout(realtimeReloadTimerRef.current);
    },
    [],
  );
  useClinicApplicationRealtime(clinicId ?? undefined, scheduleRealtimeReload);

  // Pull-to-refresh reloads whichever list is showing.
  const refreshActiveList = useCallback(
    () => (listScope === 'nearby' ? reloadNearby() : load()),
    [listScope, load, reloadNearby],
  );
  const { refreshing, onRefresh } = usePullToRefresh(refreshActiveList);

  const guardPosting = (target: Href) => {
    guardClinicPosting({
      isProfileComplete,
      clinicProfile,
      locations,
      isGroup,
      target,
      onAllowed: (href) => router.push(href),
    });
  };

  const fillInLimitReached = fillInState != null && fillInNeedsPurchase(fillInState);
  const balanceDismissKey = fillInBalanceDismissKey(fillInState);
  const { dismissed: balanceAlertDismissed, dismiss: dismissBalanceAlert } =
    useDismissedFillInBalanceAlert(fillInGate.locationId ?? clinicId, balanceDismissKey);

  // The post form handles the buy-then-post flow, so this always opens it.
  const handlePostFillInPress = () => {
    guardPosting(getPostShiftRoute('fill-ins-tab'));
  };

  const handleBuyFillIn = async () => {
    try {
      await buyFillInCredit();
    } catch {
      // Cancelled or failed. Errors surface through billingError.
    }
    await refreshFillInState();
  };

  const handleShiftPress = (shiftId: string) => {
    if (useSplit) {
      setSelectedShiftId(shiftId);
      return;
    }
    router.push(getClinicShiftApplicantsRoute(shiftId, 'fill-ins-tab'));
  };

  const detailEmptyState = useMemo(() => {
    if (hasShiftSearch && filteredShifts.length === 0) {
      return {
        icon: 'search-outline' as const,
        title: 'No fill-ins match your search',
        message: 'Try a different search or filter.',
      };
    }
    if (fillInsListMode === 'drafts') {
      return {
        icon: 'create-outline' as const,
        title: 'Select a draft',
        message: 'Choose a draft on the left. Publish it to start receiving cover requests.',
      };
    }
    if (fillInsListMode === 'history') {
      return {
        icon: 'time-outline' as const,
        title: 'Select a past fill-in',
        message: 'Choose a fill-in on the left to review its coverage history.',
      };
    }
    return {
      icon: FILL_IN_ICON.outline,
      title: 'Select a fill-in',
      message: 'Choose a fill-in on the left to review cover requests.',
    };
  }, [fillInsListMode, filteredShifts.length, hasShiftSearch]);

  const listBody =
    shifts.length === 0 ? (
      <EmptyState
        embedded
        fill={useSplit}
        icon={FILL_IN_ICON.outline}
        title="No fill-ins yet"
        message="Post a fill-in and we’ll text matching professionals right away. Cover requests show up when you select the fill-in — and in a text you can accept from."
        ctaLabel={isProfileComplete && !fillInLimitReached ? 'Post fill-in' : undefined}
        onCtaPress={
          isProfileComplete && !fillInLimitReached ? handlePostFillInPress : undefined
        }
        ctaAccent="secondary"
      />
    ) : filteredShifts.length === 0 ? (
      <EmptyState
        embedded
        fill={useSplit}
        icon="filter-outline"
        title={
          hasShiftSearch || hasShiftFilters
            ? 'No fill-ins match your search'
            : fillInsListMode === 'history'
              ? 'No past fill-ins'
              : fillInsListMode === 'drafts'
                ? 'No drafts'
                : 'No active fill-ins'
        }
        message={
          hasShiftSearch || hasShiftFilters
            ? 'Try a different search or filter, or post a new fill-in shift.'
            : fillInsListMode === 'history'
              ? 'Past, filled, and closed fill-ins will appear here.'
              : fillInsListMode === 'drafts'
                ? 'Fill-ins you save as drafts will appear here so you can finish and publish them later.'
                : 'Try a different filter or post a new fill-in shift.'
        }
      />
    ) : (
      <View style={styles.list}>
        <StaggeredList>
          {filteredShifts.map((shift) => (
            <FillInPostingCard
              key={shift.id}
              shift={shift}
              pendingRequestCount={pendingCounts[shift.id] ?? 0}
              applicationCount={applicationCounts[shift.id] ?? 0}
              viewCount={viewCounts[shift.id] ?? 0}
              clinicId={clinicId ?? undefined}
              returnTo="fill-ins-tab"
              selected={useSplit && selectedShiftId === shift.id}
              onSelect={useSplit ? () => handleShiftPress(shift.id) : undefined}
              onReviewApplicants={() => handleShiftPress(shift.id)}
              expanded={expandedShiftId === shift.id}
              onExpandChange={(next) => setExpandedShiftId(next ? shift.id : null)}
              onShiftUpdated={(updated) => {
                setShifts((current) =>
                  current.map((row) => (row.id === updated.id ? updated : row)),
                );
                void refreshBilling();
              }}
              onShiftDeleted={() => {
                setShifts((current) => current.filter((row) => row.id !== shift.id));
                setExpandedShiftId((current) => (current === shift.id ? null : current));
                setSelectedShiftId((current) => (current === shift.id ? null : current));
                void refreshBilling();
              }}
            />
          ))}
        </StaggeredList>
      </View>
    );

  const filtersAndList = (
    <View style={styles.section}>
      {compact || useSplit ? null : (
        <DashboardSectionHeader
          title={sectionTitleWithCount('Your fill-ins', activeFillInCount)}
        />
      )}
      {shifts.length > 0 && showShiftSearch ? (
        <ListSearchFilterRow
          value={shiftSearchQuery}
          onChange={setShiftSearchQuery}
          placeholder="Search date or role type"
          accessibilityLabel="Search fill-ins"
          filter={
            <ShiftPostingFilters
              statusOptions={
                fillInsListMode === 'history' ? HISTORY_SHIFT_STATUS_FILTER_OPTIONS : undefined
              }
              includeStatusInSheet={fillInsListMode === 'history'}
              includeDateInSheet={fillInsListMode === 'history'}
              defaults={
                fillInsListMode === 'history'
                  ? {
                      statusFilter: 'all',
                      roleTypeFilter: 'all',
                      shiftDateFilter: 'all',
                      sort: DEFAULT_CLINIC_FILL_IN_SORT,
                    }
                  : {
                      statusFilter: 'open',
                      roleTypeFilter: 'all',
                      shiftDateFilter: 'all',
                      sort: DEFAULT_CLINIC_FILL_IN_SORT,
                    }
              }
              statusFilter={shiftStatusFilter}
              roleTypeFilter={shiftRoleTypeFilter}
              shiftDateFilter={shiftDateFilter}
              sort={shiftSort}
              onStatusChange={setShiftStatusFilter}
              onRoleTypeChange={setShiftRoleTypeFilter}
              onShiftDateChange={setShiftDateFilter}
              onSortChange={setShiftSort}
            />
          }
        />
      ) : null}
      {shifts.length === 0 ? (
        listBody
      ) : (
        <FileTabWell
          tabs={fillInsListTabs}
          selected={fillInsListMode}
          onSelect={handleFillInsListModeChange}
          fillHeight={useSplit}
        >
          <Animated.View
            key={fillInsListMode}
            entering={LIST_BODY_ENTER}
            exiting={LIST_BODY_EXIT}
          >
            {listBody}
          </Animated.View>
        </FileTabWell>
      )}
    </View>
  );

  // Keep page chrome (toggle + Post) on the same layout whether viewing yours or others.
  const splitChrome = useSplit;

  if (isLoading && !hasLoadedOnce.current) {
    return (
      <Screen
        title="Fill-ins"
        subtitle={compact ? undefined : SCREEN_SUBTITLE}
        refreshing={refreshing}
        onRefresh={onRefresh}
        refreshAccent="secondary"
        scopeAccessory={<ClinicLocationScopeSwitcher />}
      >
        <PageLoadingList message="Loading fill-ins…" />
      </Screen>
    );
  }

  return (
    <>
      {upgradePrompt}
      <Screen
        title="Fill-ins"
        subtitle={compact ? undefined : SCREEN_SUBTITLE}
        refreshing={refreshing}
        onRefresh={onRefresh}
        refreshAccent="secondary"
        scopeAccessory={<ClinicLocationScopeSwitcher />}
        scroll={!splitChrome}
        fillsContainer={splitChrome}
        constrainWidth={!splitChrome}
        contentContainerStyle={
          splitChrome
            ? { paddingHorizontal: 0, paddingBottom: 0, flex: 1, minHeight: 0 }
            : undefined
        }
      >
        <View style={[styles.content, splitChrome ? styles.splitContent : null]}>
          {loadError ? (
            <DashboardErrorBanner message="Could not load fill-ins." onRetry={() => void load()} />
          ) : null}
          {postedNotice ? (
            <FormSuccessBanner message="Fill-in posted — texts are going out to matching professionals." />
          ) : null}
          {compact || splitChrome ? null : (
            <DashboardQuickActionsRow
              actions={[
                {
                  label: 'Post fill-in',
                  description: 'We’ll text matching professionals',
                  icon: FILL_IN_ICON.outline,
                  variant: 'secondary',
                  solid: true,
                  dimmed: fillInLimitReached,
                  onPress: handlePostFillInPress,
                },
              ]}
            />
          )}

          <View style={[styles.chrome, splitChrome ? styles.splitChromePad : null]}>
            <View style={styles.controlRow}>
              <ClinicNearbyToggle
                selected={listScope}
                onChange={setListScope}
                mineLabel="Your fill-ins"
                otherLabel="Other clinics"
                accent="secondary"
              />
              {compact || splitChrome ? (
                <OnboardingButton
                  label={compact ? 'Post' : 'Post fill-in'}
                  accent="secondary"
                  variant={fillInLimitReached ? 'secondary' : 'primary'}
                  onPress={handlePostFillInPress}
                  style={styles.postButton}
                  buttonStyle={styles.postButtonSurface}
                />
              ) : null}
            </View>
            {listScope === 'mine' &&
            fillInState &&
            fillInGate.enabled &&
            !balanceAlertDismissed ? (
              <FillInBalanceCard
                state={fillInState}
                isOwner={isOwner}
                canBuy={fillInCreditPackage != null}
                buying={isPurchasingFillIn}
                onBuy={() => void handleBuyFillIn()}
                onDismiss={dismissBalanceAlert}
                compact={compact}
              />
            ) : null}
          </View>

          <FadeSwap
            swapKey={listScope}
            style={splitChrome ? styles.splitBody : styles.wrap}
          >
            {listScope === 'nearby' ? (
              splitChrome ? (
                <View style={styles.nearbySplitPane}>
                  <ScrollView
                    style={{ flex: 1, minHeight: 0 }}
                    contentContainerStyle={styles.nearbySplitScroll}
                    keyboardShouldPersistTaps="handled"
                  >
                    <ClinicNearbyListings kind="fill-ins" nearby={nearby} />
                  </ScrollView>
                </View>
              ) : (
                <ClinicNearbyListings kind="fill-ins" nearby={nearby} />
              )
            ) : splitChrome ? (
              <MasterDetailLayout
                roundedPanes
                flushTop
                style={{ flex: 1, minHeight: 0 }}
                showDetail
                master={<View style={styles.masterPane}>{filtersAndList}</View>}
                detail={
                  selectedShiftId ? (
                    <FillInCoveragePanel
                      key={selectedShiftId}
                      listMode={fillInsListMode}
                      shiftId={selectedShiftId}
                      returnTo="fill-ins-tab"
                      embedded
                      onUpdated={() => void load()}
                      onConfirmed={(payload) => showCelebration(payload)}
                    />
                  ) : (
                    <View style={styles.detailEmpty}>
                      <EmptyState
                        embedded
                        fill
                        accent="secondary"
                        icon={detailEmptyState.icon}
                        title={detailEmptyState.title}
                        message={detailEmptyState.message}
                      />
                    </View>
                  )
                }
              />
            ) : (
              filtersAndList
            )}
          </FadeSwap>
        </View>
      </Screen>
      <HiringCelebrationModal
        visible={celebrationVisible}
        payload={celebrationPayload}
        onClose={() => {
          void closeCelebration();
          void load();
        }}
      />
    </>
  );
}
