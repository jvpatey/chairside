import {
  getShiftPostApplicationCount,
  getShiftPostListingViewCountsMap,
  getShiftPostPendingApplicationCountsMap,
  listFillInCoverRequests,
  listShiftPosts,
  listUpcomingConfirmedFillIns,
  type ConfirmedFillInSummary,
  type FillInCoverRequest,
  type ShiftPost,
} from '@chairside/api';
import type { Href } from 'expo-router';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  LayoutAnimation,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  UIManager,
  View,
  type ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';

import { ClinicLocationScopeSwitcher } from '@/components/clinic/ClinicLocationScopeSwitcher';
import {
  ClinicNearbyToggle,
  type ClinicListingScope,
} from '@/components/clinic/ClinicNearbyToggle';
import { ClinicNearbyListings } from '@/components/clinic/ClinicNearbyListings';
import { FillInApplicantCard } from '@/components/clinic/FillInApplicantCard';
import { ListSearchFilterRow } from '@/components/ui/ListSearchFilterRow';
import { FillInPostingCard } from '@/components/clinic/FillInPostingCard';
import { ConfirmedFillInCard } from '@/components/clinic/ConfirmedFillInCard';
import { FillInBalanceCard } from '@/components/clinic/FillInBalanceCard';
import { ShiftPostingFilters } from '@/components/clinic/PostingFilters';
import { HiringCelebrationModal } from '@/components/celebration/HiringCelebrationModal';
import { OnboardingButton } from '@/components/onboarding/OnboardingButton';
import { DashboardErrorBanner } from '@/components/dashboard/DashboardErrorBanner';
import { DashboardQuickActionsRow } from '@/components/dashboard/DashboardQuickActionsRow';
import { DashboardSectionHeader } from '@/components/dashboard/DashboardSectionHeader';
import { AnimateHeight } from '@/components/ui/AnimateHeight';
import { EmptyState } from '@/components/ui/EmptyState';
import { FadeSwap } from '@/components/ui/FadeSwap';
import { FormSuccessBanner } from '@/components/ui/FormSuccessBanner';
import { PageLoadingList } from '@/components/ui/PageLoadingState';
import { FileTabWell } from '@/components/dashboard/FileTabWell';
import { ResponsiveColumns } from '@/components/ui/ResponsiveLayout';
import { StaggeredList } from '@/components/ui/StaggeredList';
import { Screen } from '@/components/ui/Screen';
import { useAuth } from '@/contexts/AuthContext';
import { useClinicProfile } from '@/contexts/ClinicProfileContext';
import { useFillInPending } from '@/contexts/FillInPendingContext';
import { useClinicActingContext } from '@/hooks/useClinicActingContext';
import { useClinicNearbyListings } from '@/hooks/useClinicNearbyListings';
import { useClinicUpgradePrompt } from '@/hooks/useClinicUpgradePrompt';
import { useResponsiveLayout } from '@/hooks/useResponsiveLayout';
import { useHiringCelebration } from '@/hooks/useHiringCelebration';
import { usePullToRefresh } from '@/hooks/usePullToRefresh';
import { useRefreshOnFocus } from '@/hooks/useRefreshOnFocus';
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
import {
  hasActiveListSearch,
  matchesClinicApplicationSearch,
  matchesConfirmedFillInSearch,
  matchesShiftPostSearch,
} from '@/lib/clinicListSearch';
import { getPostShiftRoute } from '@/lib/routing';
import { useDismissedFillInBalanceAlert } from '@/hooks/useDismissedFillInBalanceAlert';
import { useFillInPostingState } from '@/hooks/useFillInPostingState';
import { fillInNeedsPurchase, resolveFillInGate } from '@/lib/fillInPostingState';
import { webOnlyStyle } from '@/lib/webPressableStyles';
import { confirmClearAllConfirmedFillIns } from '@/lib/clearConfirmedFillIns';
import { fontSemibold, useThemedStyles, useTheme } from '@/theme';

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
  const { colors } = useTheme();
  const { isWide } = useResponsiveLayout();
  // Phone/narrow layout: trim the stack above the list so live fill-ins show first.
  const compact = !isWide;
  const { user } = useAuth();
  const { clinicId, scopedLocationIds, isGroup, accessibleLocations, isOwner, locationScope } =
    useClinicActingContext();
  const params = useLocalSearchParams<{
    mode?: string;
    date?: string;
    posted?: string;
    list?: string;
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
  const [coverRequests, setCoverRequests] = useState<FillInCoverRequest[]>([]);
  const [shifts, setShifts] = useState<ShiftPost[]>([]);
  const [pendingCounts, setPendingCounts] = useState<Record<string, number>>({});
  const [applicationCounts, setApplicationCounts] = useState<Record<string, number>>({});
  const [viewCounts, setViewCounts] = useState<Record<string, number>>({});
  const [confirmedRows, setConfirmedRows] = useState<ConfirmedFillInSummary[]>([]);
  const [expandedShiftId, setExpandedShiftId] = useState<string | null>(null);
  const [expandedConfirmedId, setExpandedConfirmedId] = useState<string | null>(null);
  const [fillInsListMode, setFillInsListMode] = useState<FillInsListMode>('active');
  const [coveragePanelMode, setCoveragePanelMode] = useState<'requests' | 'confirmed'>('requests');
  const [shiftStatusFilter, setShiftStatusFilter] = useState<ShiftStatusFilter>('open');
  const [shiftRoleTypeFilter, setShiftRoleTypeFilter] = useState<RoleTypeFilter>('all');
  const [shiftDateFilter, setShiftDateFilter] = useState<ShiftDateFilter>('all');
  const [shiftSort, setShiftSort] = useState<ClinicFillInSort>(DEFAULT_CLINIC_FILL_IN_SORT);
  const [coverSearchQuery, setCoverSearchQuery] = useState('');
  const [shiftSearchQuery, setShiftSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [postedNotice, setPostedNotice] = useState(
    () => params.posted === '1' || params.posted === 'true',
  );
  const hasLoadedOnce = useRef(false);
  const { celebrationVisible, celebrationPayload, showCelebration, closeCelebration } =
    useHiringCelebration();

  const styles = useThemedStyles(({ colors, spacing, radii, elevation }) => ({
    wrap: { gap: spacing.xl },
    // Phone stacks Fill-ins and Coverage with no gap; wide row already uses lg.
    columnsGap: { gap: spacing.lg },
    list: { gap: spacing.md },
    clearAll: {
      alignSelf: 'flex-end' as const,
      paddingVertical: 4,
      paddingHorizontal: 4,
    },
    clearAllLabel: {
      fontSize: 14,
      lineHeight: 18,
      fontFamily: fontSemibold,
      fontWeight: '600' as const,
      color: colors.secondary,
    },
    section: { gap: spacing.sm },
    sectionBody: { gap: spacing.lg },
    desktopFillInsColumn: {
      gap: spacing.sm,
      flex: 1,
      minWidth: 0,
    },
    desktopFillInsColumnWide: {
      alignSelf: 'stretch' as const,
      flex: 1,
      ...webOnlyStyle({
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
      } as ViewStyle),
    },
    columnPanel: {
      backgroundColor: colors.surface,
      borderRadius: radii.lg,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.separator,
      padding: spacing.lg,
      gap: spacing.md,
      ...elevation('subtle'),
    },
    columnPanelWide: {
      flex: 1,
      minHeight: 360,
      ...webOnlyStyle({
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
      } as ViewStyle),
    },
    sectionWide: {
      flex: 1,
      ...webOnlyStyle({
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        minHeight: 0,
      } as ViewStyle),
    },
    columnPanelBody: {
      gap: spacing.md,
    },
    columnPanelBodyWide: {
      flex: 1,
      minHeight: 200,
      justifyContent: 'center' as const,
      ...webOnlyStyle({
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
      } as ViewStyle),
    },
    stackOrderNeeds: webOnlyStyle({ order: 1 } as ViewStyle),
    stackOrderFillIns: webOnlyStyle({ order: 2 } as ViewStyle),
    filterToolbar: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
    },
    modeSwitch: {
      flex: 1,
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
    },
    [
      fillInsListMode,
      pendingCounts,
      shiftDateFilter,
      shiftRoleTypeFilter,
      shiftSearchQuery,
      shiftSort,
      shiftStatusFilter,
      shifts,
    ],
  );

  const filteredCoverRequests = useMemo(
    () =>
      coverRequests.filter((request) => matchesClinicApplicationSearch(request, coverSearchQuery)),
    [coverRequests, coverSearchQuery],
  );

  const filteredConfirmedRows = useMemo(
    () => confirmedRows.filter((row) => matchesConfirmedFillInSearch(row, coverSearchQuery)),
    [confirmedRows, coverSearchQuery],
  );

  const hasCoverSearch = hasActiveListSearch(coverSearchQuery);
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
      setPostedNotice(true);
    }
  }, [params.posted]);

  useEffect(() => {
    if (params.list === 'drafts') {
      setFillInsListMode('drafts');
    }
  }, [params.list]);

  useEffect(() => {
    if (!postedNotice) return;
    const timer = setTimeout(() => setPostedNotice(false), 8000);
    return () => clearTimeout(timer);
  }, [postedNotice]);

  const coveragePanelTabs = useMemo(
    () => [
      {
        value: 'requests' as const,
        label: 'Needs response',
        count: coverRequests.length,
        accent: 'secondary' as const,
        icon: 'mail-outline' as const,
      },
      {
        value: 'confirmed' as const,
        label: 'Confirmed',
        count: confirmedRows.length,
        accent: 'secondary' as const,
        icon: 'checkmark-circle-outline' as const,
      },
    ],
    [confirmedRows.length, coverRequests.length],
  );
  const rightPanelEmpty =
    coveragePanelMode === 'requests'
      ? filteredCoverRequests.length === 0
      : filteredConfirmedRows.length === 0;
  // Equal-height panes when both lists show empty states (incl. filtered-empty);
  // once either side has list cards, each column sizes to its own content.
  const equalEmptyColumns = isWide && filteredShifts.length === 0 && rightPanelEmpty;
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

  const handleCoveragePanelModeChange = (value: 'requests' | 'confirmed') => {
    if (value === coveragePanelMode) return;
    animateFillInsColumnLayout();
    setCoveragePanelMode(value);
    setExpandedConfirmedId(null);
    setCoverSearchQuery('');
  };

  const load = useCallback(async () => {
    if (!clinicId) {
      setCoverRequests([]);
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
      const [requests, shiftPosts, counts, confirmed] = await Promise.all([
        listFillInCoverRequests(clinicId, locationOpts),
        listShiftPosts(clinicId, locationOpts),
        getShiftPostPendingApplicationCountsMap(clinicId, locationOpts),
        listUpcomingConfirmedFillIns(clinicId, locationOpts),
      ]);

      const applicationCountEntries = await Promise.all(
        shiftPosts.map(async (shift) => {
          const count = await getShiftPostApplicationCount(clinicId, shift.id);
          return [shift.id, count] as const;
        }),
      );
      const views = await getShiftPostListingViewCountsMap(shiftPosts.map((shift) => shift.id));

      setCoverRequests(requests);
      setShifts(shiftPosts);
      setPendingCounts(counts);
      setApplicationCounts(Object.fromEntries(applicationCountEntries));
      setViewCounts(views);
      setConfirmedRows(confirmed);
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
  const { dismissed: balanceAlertDismissed, dismiss: dismissBalanceAlert } =
    useDismissedFillInBalanceAlert(fillInGate.locationId ?? clinicId, fillInLimitReached);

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
      >
        <View style={styles.wrap}>
          {loadError ? (
            <DashboardErrorBanner message="Could not load fill-ins." onRetry={() => void load()} />
          ) : null}
          {postedNotice ? (
            <FormSuccessBanner message="Fill-in posted — texts are going out to matching professionals." />
          ) : null}
          {compact ? null : (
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

          <View style={styles.controlRow}>
            <ClinicNearbyToggle
              selected={listScope}
              onChange={setListScope}
              mineLabel="Your fill-ins"
              otherLabel="Other clinics"
              accent="secondary"
            />
            {compact ? (
              <OnboardingButton
                label="Post"
                accent="secondary"
                variant={fillInLimitReached ? 'secondary' : 'primary'}
                onPress={handlePostFillInPress}
                style={styles.postButton}
                buttonStyle={styles.postButtonSurface}
              />
            ) : null}
          </View>

          <FadeSwap swapKey={listScope} style={styles.wrap}>
          {listScope === 'nearby' ? (
            <ClinicNearbyListings kind="fill-ins" nearby={nearby} />
          ) : (
          <>
          {fillInState && fillInGate.enabled && (!fillInLimitReached || !balanceAlertDismissed) ? (
            <FillInBalanceCard
              state={fillInState}
              isOwner={isOwner}
              canBuy={fillInCreditPackage != null}
              buying={isPurchasingFillIn}
              onBuy={() => void handleBuyFillIn()}
              onDismiss={fillInLimitReached ? dismissBalanceAlert : undefined}
              compact={compact}
            />
          ) : null}

          <ResponsiveColumns
            breakpoint="wide"
            stretch={equalEmptyColumns}
            style={styles.columnsGap}
          >
            <View
              style={[
                styles.desktopFillInsColumn,
                equalEmptyColumns ? styles.desktopFillInsColumnWide : null,
                !isWide ? styles.stackOrderFillIns : null,
              ]}
            >
              <View style={[styles.section, equalEmptyColumns ? styles.sectionWide : null]}>
                {compact ? null : (
                  <DashboardSectionHeader
                    title={sectionTitleWithCount('Your fill-ins', activeFillInCount)}
                  />
                )}
                <AnimateHeight
                  enabled={isWide && !equalEmptyColumns}
                  style={[styles.columnPanel, equalEmptyColumns ? styles.columnPanelWide : null]}
                >
                  {shifts.length === 0 ? (
                    <View
                      style={[
                        styles.columnPanelBody,
                        equalEmptyColumns ? styles.columnPanelBodyWide : null,
                      ]}
                    >
                      <EmptyState
                        embedded
                        fill={equalEmptyColumns}
                        icon={FILL_IN_ICON.outline}
                        title="No fill-ins yet"
                        message="Post a fill-in and we’ll text matching professionals right away. Cover requests show up here — and in a text you can accept from."
                        ctaLabel={
                          isProfileComplete && !fillInLimitReached ? 'Post fill-in' : undefined
                        }
                        onCtaPress={
                          isProfileComplete && !fillInLimitReached
                            ? handlePostFillInPress
                            : undefined
                        }
                        ctaAccent="secondary"
                      />
                    </View>
                  ) : (
                    <>
                      {showShiftSearch ? (
                        <ListSearchFilterRow
                          value={shiftSearchQuery}
                          onChange={setShiftSearchQuery}
                          placeholder="Search date or role type"
                          accessibilityLabel="Search fill-ins"
                          filter={
                            <ShiftPostingFilters
                              statusOptions={
                                fillInsListMode === 'history'
                                  ? HISTORY_SHIFT_STATUS_FILTER_OPTIONS
                                  : undefined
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
                      <FileTabWell
                        tabs={fillInsListTabs}
                        selected={fillInsListMode}
                        onSelect={handleFillInsListModeChange}
                      >
                        <Animated.View
                          key={fillInsListMode}
                          entering={LIST_BODY_ENTER}
                          exiting={LIST_BODY_EXIT}
                        >
                          {filteredShifts.length === 0 ? (
                            <View
                              style={[
                                styles.columnPanelBody,
                                equalEmptyColumns ? styles.columnPanelBodyWide : null,
                              ]}
                            >
                              <EmptyState
                                embedded
                                fill={equalEmptyColumns}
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
                            </View>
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
                                    expanded={expandedShiftId === shift.id}
                                    onExpandChange={(next) =>
                                      setExpandedShiftId(next ? shift.id : null)
                                    }
                                    onShiftUpdated={(updated) => {
                                      setShifts((current) =>
                                        current.map((row) =>
                                          row.id === updated.id ? updated : row,
                                        ),
                                      );
                                      void refreshBilling();
                                    }}
                                    onShiftDeleted={() => {
                                      setShifts((current) =>
                                        current.filter((row) => row.id !== shift.id),
                                      );
                                      setExpandedShiftId((current) =>
                                        current === shift.id ? null : current,
                                      );
                                      void refreshBilling();
                                    }}
                                  />
                                ))}
                              </StaggeredList>
                            </View>
                          )}
                        </Animated.View>
                      </FileTabWell>
                    </>
                  )}
                </AnimateHeight>
              </View>
            </View>

            <View
              style={[
                styles.section,
                equalEmptyColumns ? styles.sectionWide : null,
                !isWide ? styles.stackOrderNeeds : null,
              ]}
            >
              <DashboardSectionHeader title="Coverage" />
              <AnimateHeight
                enabled={isWide && !equalEmptyColumns}
                style={[styles.columnPanel, equalEmptyColumns ? styles.columnPanelWide : null]}
              >
                <FileTabWell
                  tabs={coveragePanelTabs}
                  selected={coveragePanelMode}
                  onSelect={handleCoveragePanelModeChange}
                >
                  <Animated.View
                    key={coveragePanelMode}
                    entering={LIST_BODY_ENTER}
                    exiting={LIST_BODY_EXIT}
                  >
                    {coveragePanelMode === 'requests' ? (
                      coverRequests.length === 0 ? (
                        <View
                          style={[
                            styles.columnPanelBody,
                            equalEmptyColumns ? styles.columnPanelBodyWide : null,
                          ]}
                        >
                          <EmptyState
                            embedded
                            fill={equalEmptyColumns}
                            icon="mail-outline"
                            title="No cover requests yet"
                            message="When a professional replies YES or requests cover, they appear here. You’ll also get a text to accept or decline."
                          />
                        </View>
                      ) : (
                        <View style={styles.list}>
                          <ListSearchFilterRow
                            value={coverSearchQuery}
                            onChange={setCoverSearchQuery}
                            placeholder="Search applicant name"
                            accessibilityLabel="Search cover requests"
                          />
                          {filteredCoverRequests.length === 0 ? (
                            <View
                              style={[
                                styles.columnPanelBody,
                                equalEmptyColumns ? styles.columnPanelBodyWide : null,
                              ]}
                            >
                              <EmptyState
                                embedded
                                fill={equalEmptyColumns}
                                icon="search-outline"
                                title="No matching cover requests"
                                message="Try a different search term."
                              />
                            </View>
                          ) : (
                            <StaggeredList>
                              {filteredCoverRequests.map((request) => (
                                <FillInApplicantCard
                                  key={request.id}
                                  application={request}
                                  clinicId={clinicId ?? ''}
                                  returnTo="fill-ins-tab"
                                  onUpdated={() => void load()}
                                  onConfirmed={(payload) => showCelebration(payload)}
                                />
                              ))}
                            </StaggeredList>
                          )}
                        </View>
                      )
                    ) : confirmedRows.length === 0 ? (
                      <View
                        style={[
                          styles.columnPanelBody,
                          equalEmptyColumns ? styles.columnPanelBodyWide : null,
                        ]}
                      >
                        <EmptyState
                          embedded
                          fill={equalEmptyColumns}
                          icon="checkmark-circle-outline"
                          title="No confirmed fill-ins yet"
                          message="When you confirm a cover request, the upcoming shift will appear here."
                        />
                      </View>
                    ) : (
                      <View style={styles.list}>
                        <ListSearchFilterRow
                          value={coverSearchQuery}
                          onChange={setCoverSearchQuery}
                          placeholder="Search worker name"
                          accessibilityLabel="Search confirmed fill-ins"
                        />
                        {confirmedRows.length > 1 ? (
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel="Clear all confirmed fill-ins"
                            onPress={() =>
                              confirmClearAllConfirmedFillIns({
                                clinicId: clinicId ?? '',
                                applicationIds: confirmedRows.map((row) => row.applicationId),
                                onCleared: () => void load(),
                              })
                            }
                            style={({ pressed }) => [styles.clearAll, pressed && { opacity: 0.7 }]}>
                            <Text style={styles.clearAllLabel}>Clear all</Text>
                          </Pressable>
                        ) : null}
                        {filteredConfirmedRows.length === 0 ? (
                          <View
                            style={[
                              styles.columnPanelBody,
                              equalEmptyColumns ? styles.columnPanelBodyWide : null,
                            ]}
                          >
                            <EmptyState
                              embedded
                              fill={equalEmptyColumns}
                              icon="search-outline"
                              title={
                                hasCoverSearch
                                  ? 'No matching confirmed fill-ins'
                                  : 'No confirmed fill-ins yet'
                              }
                              message={
                                hasCoverSearch
                                  ? 'Try a different search term.'
                                  : 'When you confirm a cover request, the upcoming shift will appear here.'
                              }
                            />
                          </View>
                        ) : (
                          <StaggeredList>
                            {filteredConfirmedRows.map((row) => (
                              <ConfirmedFillInCard
                                key={row.applicationId}
                                clinicId={clinicId ?? ''}
                                workerName={row.workerName}
                                roleType={row.roleType}
                                hoursTbd={row.hoursTbd}
                                shiftDate={row.shiftDate}
                                startTime={row.startTime}
                                endTime={row.endTime}
                                applicationId={row.applicationId}
                                shiftPostId={row.shiftPostId}
                                expanded={expandedConfirmedId === row.applicationId}
                                onExpandChange={(next) =>
                                  setExpandedConfirmedId(next ? row.applicationId : null)
                                }
                                onUpdated={() => void load()}
                              />
                            ))}
                          </StaggeredList>
                        )}
                      </View>
                    )}
                  </Animated.View>
                </FileTabWell>
              </AnimateHeight>
            </View>
          </ResponsiveColumns>
          </>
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
