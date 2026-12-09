import {
  getClinicDashboardCounts,
  getShiftPostApplicationCount,
  getShiftPostListingViewCountsMap,
  getMissingClinicProfileFields,
  getShiftPostPendingApplicationCountsMap,
  isClinicGroupsEnabled,
  listClinicApplications,
  listUpcomingConfirmedFillIns,
  listShiftPosts,
  type ClinicApplication,
  type ClinicDashboardCounts,
  type ConfirmedFillInSummary,
  type ShiftPost,
} from '@chairside/api';
import type { Href } from 'expo-router';
import { router } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { DashboardWelcomeCelebration } from '@/components/celebration/DashboardWelcomeCelebration';
import { AddClinicNudge } from '@/components/clinic/AddClinicNudge';
import { ClinicLocationScopeSwitcher } from '@/components/clinic/ClinicLocationScopeSwitcher';
import { DashboardBodyLayout } from '@/components/dashboard/DashboardBodyLayout';
import { DashboardErrorBanner } from '@/components/dashboard/DashboardErrorBanner';
import { DashboardHero } from '@/components/dashboard/DashboardHero';
import { DashboardLoadingShell } from '@/components/dashboard/DashboardLoadingShell';
import { DashboardNeedsAttention } from '@/components/dashboard/DashboardNeedsAttention';
import { CoverageFeedSection } from '@/components/dashboard/CoverageFeedSection';
import { FileTabWell } from '@/components/dashboard/FileTabWell';
import { DashboardEmptyState } from '@/components/dashboard/DashboardEmptyState';
import { DashboardQuickActionsRow } from '@/components/dashboard/DashboardQuickActionsRow';
import { DashboardScreen } from '@/components/dashboard/DashboardScreen';
import { FadeInSection } from '@/components/dashboard/FadeInSection';
import { ProfileCompletionNudgeCard } from '@/components/dashboard/ProfileCompletionNudgeCard';
import { FillInBalanceCard } from '@/components/clinic/FillInBalanceCard';
import { FillInPostingCard } from '@/components/clinic/FillInPostingCard';
import {
  fillInBalanceDismissKey,
  useDismissedFillInBalanceAlert,
} from '@/hooks/useDismissedFillInBalanceAlert';
import { useFillInPostingState } from '@/hooks/useFillInPostingState';
import { fillInNeedsPurchase, resolveFillInGate } from '@/lib/fillInPostingState';
import { ConfirmedFillInCard } from '@/components/clinic/ConfirmedFillInCard';
import { CoverageCardGrid } from '@/components/dashboard/CoverageCardGrid';
import { useApplicationTabBadge } from '@/contexts/ApplicationTabBadgeContext';
import { useAuth } from '@/contexts/AuthContext';
import { useClinicProfile } from '@/contexts/ClinicProfileContext';
import { useFillInPending } from '@/contexts/FillInPendingContext';
import { useDashboardWelcomeCelebration } from '@/hooks/useDashboardWelcomeCelebration';
import { useClinicActingContext } from '@/hooks/useClinicActingContext';
import { useClinicUpgradePrompt } from '@/hooks/useClinicUpgradePrompt';
import { useRefreshOnFocus } from '@/hooks/useRefreshOnFocus';
import { useClinicLogo } from '@/hooks/useClinicLogo';
import { useClinicMemberPhoto } from '@/hooks/useClinicMemberPhoto';
import { confirmClearAllConfirmedFillIns } from '@/lib/clearConfirmedFillIns';
import { buildClinicAttentionItems } from '@/lib/dashboardAttention';
import { getClinicDashboardHeroNaming } from '@/lib/clinicDashboardHeroNaming';
import { guardClinicPosting } from '@/lib/clinicPostingGuard';
import { FILL_IN_ICON } from '@/lib/fillInIcons';
import { isTodayOrUpcomingShiftDate } from '@/lib/fillInFilters';
import { getClinicProfileNudge } from '@/lib/profileCompletionNudge';
import { fontSemibold, useThemedStyles } from '@/theme';
import {
  isClinicBillingFeatureUnlocked,
  isRolePostingLimitReached,
} from '@/lib/clinicPlanPresentation';
import {
  CLINIC_APPLICATIONS,
  CLINIC_FILL_INS,
  CLINIC_POST_JOB,
  CLINIC_PROFILE,
  getClinicApplicationRoute,
  getPostShiftRoute,
} from '@/lib/routing';

export default function ClinicDashboardScreen() {
  const { user } = useAuth();
  const { visible: welcomeVisible, dismiss: dismissWelcome } = useDashboardWelcomeCelebration({
    role: 'clinic',
    userId: user?.id,
  });
  const { pendingCount: fillInUpdateCount } = useFillInPending();
  const { pendingCount: applicationUpdateCount } = useApplicationTabBadge();
  const {
    clinicProfile,
    isClinicProfileReady,
    isProfileComplete,
    locations,
    organization,
  } = useClinicProfile();
  const {
    clinicId,
    scopedLocationIds,
    isGroup,
    isOwner,
    groupDisplayName,
    locationScope,
    accessibleLocations,
  } = useClinicActingContext();
  const {
    billing,
    isBillingReady,
    isHealingSubscription,
    revenueCatPlan,
    refreshBilling,
    upgradePrompt,
    buyFillInCredit,
    fillInCreditPackage,
    isPurchasingFillIn,
  } = useClinicUpgradePrompt();
  const { logoUri } = useClinicLogo();
  const { photoUri: memberPhotoUri } = useClinicMemberPhoto();
  const [counts, setCounts] = useState<ClinicDashboardCounts>({
    openRoles: 0,
    fillInsPosted: 0,
    totalApplications: 0,
    newApplications: 0,
    openRolesWeekDelta: 0,
    fillInsWeekDelta: 0,
    applicationsWeekDelta: 0,
  });
  const [confirmedFillIns, setConfirmedFillIns] = useState<ConfirmedFillInSummary[]>([]);
  const [expandedHomeShiftId, setExpandedHomeShiftId] = useState<string | null>(null);
  const [expandedConfirmedId, setExpandedConfirmedId] = useState<string | null>(null);
  // Null until the clinic picks a segment; then we default to whichever list needs attention.
  const [homeFillInsMode, setHomeFillInsMode] = useState<'open' | 'confirmed' | null>(null);
  const feedStyles = useThemedStyles(({ colors, spacing }) => ({
    feedStack: {
      gap: spacing.xl,
      width: '100%',
    },
    fillInPanel: {
      gap: spacing.sm,
    },
    fillInTabsRow: {
      flexDirection: 'row' as const,
      alignItems: 'center' as const,
      justifyContent: 'space-between' as const,
      gap: spacing.sm,
    },
    fillInTabsWrap: {
      flex: 1,
      minWidth: 0,
    },
    clearAll: {
      flexShrink: 0,
      paddingVertical: 6,
      paddingHorizontal: 4,
    },
    clearAllLabel: {
      fontSize: 14,
      lineHeight: 18,
      fontFamily: fontSemibold,
      fontWeight: '600' as const,
      color: colors.labelSecondary,
    },
    // Keeps the credits banner from touching the Post buttons above it.
    quickActionsStack: {
      gap: spacing.md,
    },
  }));
  const [shifts, setShifts] = useState<ShiftPost[]>([]);
  const [shiftPendingCounts, setShiftPendingCounts] = useState<Record<string, number>>({});
  const [shiftApplicationCounts, setShiftApplicationCounts] = useState<Record<string, number>>({});
  const [shiftViewCounts, setShiftViewCounts] = useState<Record<string, number>>({});
  const [applications, setApplications] = useState<ClinicApplication[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [addClinicNudgePresent, setAddClinicNudgePresent] = useState(false);
  const hasLoadedOnce = useRef(false);
  const loadDashboard = useCallback(async () => {
    if (!clinicId) {
      if (!isClinicProfileReady) return;
      setCounts({
        openRoles: 0,
        fillInsPosted: 0,
        totalApplications: 0,
        newApplications: 0,
        openRolesWeekDelta: 0,
        fillInsWeekDelta: 0,
        applicationsWeekDelta: 0,
      });
      setConfirmedFillIns([]);
      setShifts([]);
      setShiftPendingCounts({});
      setShiftApplicationCounts({});
      setShiftViewCounts({});
      setApplications([]);
      setLoadError(false);
      setIsLoading(false);
      return;
    }

    if (!hasLoadedOnce.current) {
      setIsLoading(true);
    }
    setLoadError(false);

    try {
      const [
        nextCounts,
        shiftPosts,
        pendingShiftCounts,
        clinicApplications,
        confirmed,
      ] = await Promise.all([
        getClinicDashboardCounts(clinicId, { locationIds: scopedLocationIds }),
        listShiftPosts(clinicId, { locationIds: scopedLocationIds }),
        getShiftPostPendingApplicationCountsMap(clinicId, {
          locationIds: scopedLocationIds,
        }),
        listClinicApplications(clinicId, 'active', { locationIds: scopedLocationIds }),
        listUpcomingConfirmedFillIns(clinicId, { locationIds: scopedLocationIds }),
      ]);

      const shiftApplicationCountEntries = await Promise.all(
        shiftPosts.map(async (shift) => {
          const count = await getShiftPostApplicationCount(clinicId, shift.id);
          return [shift.id, count] as const;
        }),
      );
      const shiftViews = await getShiftPostListingViewCountsMap(
        shiftPosts.map((shift) => shift.id),
      );

      setCounts(nextCounts);
      setConfirmedFillIns(confirmed);
      setShifts(shiftPosts);
      setShiftPendingCounts(pendingShiftCounts);
      setShiftApplicationCounts(Object.fromEntries(shiftApplicationCountEntries));
      setShiftViewCounts(shiftViews);
      setApplications(clinicApplications);


      await refreshBilling();
      hasLoadedOnce.current = true;
    } catch {
      setLoadError(true);
      if (!hasLoadedOnce.current) {
        setCounts({
          openRoles: 0,
          fillInsPosted: 0,
          totalApplications: 0,
          newApplications: 0,
          openRolesWeekDelta: 0,
          fillInsWeekDelta: 0,
          applicationsWeekDelta: 0,
        });
        setConfirmedFillIns([]);
        setShifts([]);
        setShiftPendingCounts({});
        setShiftApplicationCounts({});
      }
    } finally {
      setIsLoading(false);
    }
  }, [
    clinicId,
    isClinicProfileReady,
    isGroup,
    isOwner,
    refreshBilling,
    scopedLocationIds,
  ]);

  useRefreshOnFocus(loadDashboard);

  const handleShiftUpdated = useCallback(
    (updated: ShiftPost) => {
      setShifts((prev) => prev.map((shift) => (shift.id === updated.id ? updated : shift)));
      void refreshBilling();
    },
    [refreshBilling],
  );

  const handleShiftDeleted = useCallback(
    (shiftId: string) => {
      setShifts((prev) => prev.filter((shift) => shift.id !== shiftId));
      void refreshBilling();
    },
    [refreshBilling],
  );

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

  const clinicName = clinicProfile?.clinic_name?.trim() || null;
  const activeLocationCount = useMemo(
    () => locations.filter((location) => location.is_active).length,
    [locations],
  );
  // Single-clinic owners with a finished profile get a gentle prompt to add their other sites.
  const showAddClinicNudge =
    isOwner && isProfileComplete && isClinicGroupsEnabled() && activeLocationCount < 2;
  // Owners with an unfinished profile get a prompt (phone first — SMS is the core feature).
  const profileNudge =
    isClinicProfileReady && isOwner && !isProfileComplete
      ? getClinicProfileNudge(getMissingClinicProfileFields(clinicProfile, { locations }), {
          isGroup,
        })
      : null;
  const showDashboardAlert = Boolean(profileNudge) || (showAddClinicNudge && addClinicNudgePresent);
  const groupName =
    groupDisplayName || organization?.name?.trim() || clinicName || 'Dental group';
  const {
    greetingName: heroGreetingName,
    displayName: heroDisplayName,
    namePlaceholder: heroNamePlaceholder,
    subtitle: heroSubtitle,
  } = getClinicDashboardHeroNaming({
    isGroup,
    isProfileComplete,
    clinicName,
    groupName,
    contactName: clinicProfile?.contact_name,
    locationScope,
    accessibleLocations,
    clinicCity: clinicProfile?.city,
    clinicProvince: clinicProfile?.province,
  });
  const roleLimitReached = isBillingReady && isRolePostingLimitReached(billing);
  // Per-post pricing: group accounts gate on the selected location; "all locations" is gated on post.
  const fillInGate = resolveFillInGate(isGroup, locationScope, accessibleLocations);
  const { state: fillInState, refresh: refreshFillInState } = useFillInPostingState(
    fillInGate.locationId,
    fillInGate.enabled,
  );
  const fillInLimitReached = fillInState != null && fillInNeedsPurchase(fillInState);
  const balanceDismissKey = fillInBalanceDismissKey(fillInState);
  const { dismissed: balanceAlertDismissed, dismiss: dismissBalanceAlert } =
    useDismissedFillInBalanceAlert(fillInGate.locationId ?? clinicId, balanceDismissKey);
  const handleBuyFillIn = async () => {
    try {
      await buyFillInCredit();
    } catch {
      // Cancelled or failed. Errors surface through billingError.
    }
    await refreshFillInState();
  };

  const attentionItems = useMemo(
    () =>
      buildClinicAttentionItems({
        newApplications: counts.newApplications,
        applicationUpdateCount,
        fillInUpdateCount,
        applications,
        canUseCrmFollowups: isClinicBillingFeatureUnlocked(
          billing,
          isBillingReady,
          'canUseCrmFollowups',
        ),
        onOpenApplications: () => router.push(CLINIC_APPLICATIONS),
        onOpenFillIns: () => router.push(CLINIC_FILL_INS),
        onOpenFollowUp: (application) => {
          router.push(getClinicApplicationRoute(application.id, 'dashboard-applications'));
        },
      }),
    [
      applicationUpdateCount,
      applications,
      billing,
      isBillingReady,
      counts.newApplications,
      fillInUpdateCount,
    ],
  );

  // Every open fill-in counts toward the section total; only the first five are rendered.
  const openHomeShifts = useMemo(
    () =>
      shifts.filter(
        (shift) => shift.status === 'live' && isTodayOrUpcomingShiftDate(shift.shift_date),
      ),
    [shifts],
  );
  const liveHomeShifts = useMemo(() => openHomeShifts.slice(0, 5), [openHomeShifts]);
  const homeConfirmedFillIns = useMemo(() => confirmedFillIns.slice(0, 5), [confirmedFillIns]);
  // Default to Open unless it's empty and there are confirmed fill-ins to look at.
  const effectiveHomeFillInsMode =
    homeFillInsMode ??
    (openHomeShifts.length === 0 && confirmedFillIns.length > 0 ? 'confirmed' : 'open');

  const dashboardBody = (
    <DashboardBodyLayout
      hero={
        <FadeInSection delayMs={0}>
          <DashboardHero
            flush
            profileHref={CLINIC_PROFILE}
            avatarKind={isGroup ? 'worker' : 'clinic'}
            displayName={heroDisplayName}
            photoUri={
              isProfileComplete
                ? isGroup
                  ? memberPhotoUri
                  : logoUri
                : null
            }
            namePlaceholder={heroNamePlaceholder}
            subtitle={heroSubtitle}
            greetingName={heroGreetingName}
            statusLine={
              isProfileComplete
                ? openHomeShifts.length === 1
                  ? '1 open fill-in needs coverage'
                  : `${openHomeShifts.length} open fill-ins · Post when you need cover`
                : null
            }
            onStatusPress={() => router.push(CLINIC_FILL_INS)}
            hideProfileOnWebTablet
            contextSlot={
              isGroup ? (
                <ClinicLocationScopeSwitcher />
              ) : undefined
            }
          />
        </FadeInSection>
      }
      error={
        loadError ? (
          <FadeInSection>
            <DashboardErrorBanner onRetry={() => void loadDashboard()} />
          </FadeInSection>
        ) : null
      }
      needsAttention={
        attentionItems.length > 0 ? (
          <DashboardNeedsAttention items={attentionItems} />
        ) : null
      }
      alerts={
        showDashboardAlert ? (
          <FadeInSection delayMs={40}>
            <View style={{ gap: 12 }}>
              {profileNudge ? (
                <ProfileCompletionNudgeCard nudge={profileNudge} role="clinic" />
              ) : null}
              <AddClinicNudge
                visible={showAddClinicNudge}
                onPresenceChange={setAddClinicNudgePresent}
              />
            </View>
          </FadeInSection>
        ) : showAddClinicNudge ? (
          // Mounted off-layout until we know the banner is still showing, so a
          // dismissed nudge doesn't leave an empty gap under the post buttons.
          <AddClinicNudge visible onPresenceChange={setAddClinicNudgePresent} />
        ) : null
      }
      quickActions={
        <FadeInSection delayMs={100}>
          <View style={feedStyles.quickActionsStack}>
          <DashboardQuickActionsRow
            dense
            actions={[
              {
                label: 'Post fill-in',
                description: 'We’ll text matching professionals',
                icon: FILL_IN_ICON.outline,
                variant: 'secondary',
                solid: true,
                dimmed: fillInLimitReached,
                onPress: () => guardPosting(getPostShiftRoute('fill-ins-tab')),
              },
              {
                label: 'Post a role',
                description: 'Alert matched candidates',
                icon: 'briefcase-outline',
                variant: 'primary',
                disabled: roleLimitReached,
                onPress: () => guardPosting(CLINIC_POST_JOB),
              },
            ]}
          />
          {fillInState && fillInGate.enabled && fillInLimitReached && !balanceAlertDismissed ? (
            <FillInBalanceCard
              state={fillInState}
              isOwner={isOwner}
              canBuy={fillInCreditPackage != null}
              buying={isPurchasingFillIn}
              onBuy={() => void handleBuyFillIn()}
              onDismiss={dismissBalanceAlert}
            />
          ) : null}
          </View>
        </FadeInSection>
      }
      workspace={
        <FadeInSection delayMs={120}>
          <View style={feedStyles.feedStack}>
            <CoverageFeedSection
              compact
              title="Fill-ins"
              accent="secondary"
              icon={FILL_IN_ICON.outline}
              onViewAll={() => router.push(CLINIC_FILL_INS)}>
              <View style={feedStyles.fillInPanel}>
                <View style={feedStyles.fillInTabsRow}>
                  <View style={feedStyles.fillInTabsWrap}>
                    <FileTabWell
                      variant="inline"
                      tabsOnly
                      selectedTone="soft"
                      selected={effectiveHomeFillInsMode}
                      onSelect={setHomeFillInsMode}
                      tabs={[
                        {
                          value: 'open',
                          label: 'Open',
                          count: openHomeShifts.length,
                          accent: 'secondary',
                          icon: FILL_IN_ICON.outline,
                        },
                        {
                          value: 'confirmed',
                          label: 'Confirmed',
                          count: confirmedFillIns.length,
                          accent: 'secondary',
                          icon: 'checkmark-circle-outline',
                        },
                      ]}
                    />
                  </View>
                  {effectiveHomeFillInsMode === 'confirmed' && confirmedFillIns.length > 1 ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Clear all confirmed fill-ins"
                      onPress={() =>
                        confirmClearAllConfirmedFillIns({
                          clinicId: clinicId ?? '',
                          applicationIds: confirmedFillIns.map((row) => row.applicationId),
                          onCleared: () => void loadDashboard(),
                        })
                      }
                      style={({ pressed }) => [feedStyles.clearAll, pressed && { opacity: 0.7 }]}>
                      <Text style={feedStyles.clearAllLabel}>Clear all</Text>
                    </Pressable>
                  ) : null}
                </View>

                {effectiveHomeFillInsMode === 'open' ? (
                  liveHomeShifts.length === 0 ? (
                    <DashboardEmptyState
                      icon={FILL_IN_ICON.outline}
                      title="No open fill-ins"
                      message="Post a fill-in and we’ll text matching professionals. Cover requests show up here and by text."
                      accent="secondary"
                    />
                  ) : (
                    <CoverageCardGrid>
                      {liveHomeShifts.map((shift) => (
                        <FillInPostingCard
                          key={shift.id}
                          shift={shift}
                          pendingRequestCount={shiftPendingCounts[shift.id] ?? 0}
                          applicationCount={shiftApplicationCounts[shift.id] ?? 0}
                          viewCount={shiftViewCounts[shift.id] ?? 0}
                          clinicId={clinicId ?? undefined}
                          returnTo="dashboard-fill-ins"
                          accent="secondary"
                          expanded={expandedHomeShiftId === shift.id}
                          onExpandChange={(next) =>
                            setExpandedHomeShiftId(next ? shift.id : null)
                          }
                          onShiftUpdated={handleShiftUpdated}
                          onShiftDeleted={() => handleShiftDeleted(shift.id)}
                        />
                      ))}
                    </CoverageCardGrid>
                  )
                ) : confirmedFillIns.length === 0 ? (
                  <DashboardEmptyState
                    icon="checkmark-circle-outline"
                    title="No confirmed fill-ins yet"
                    message="When you accept a cover request, the upcoming shift will show up here."
                    accent="secondary"
                  />
                ) : (
                  <CoverageCardGrid>
                    {homeConfirmedFillIns.map((row) => (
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
                        onUpdated={() => void loadDashboard()}
                      />
                    ))}
                  </CoverageCardGrid>
                )}
              </View>
            </CoverageFeedSection>
          </View>
        </FadeInSection>
      }
    />
  );

  return (
    <DashboardScreen>
      <DashboardWelcomeCelebration
        visible={welcomeVisible}
        role="clinic"
        isGroup={isGroup}
        onDismiss={() => void dismissWelcome()}
      />
      {upgradePrompt}
      {isLoading && !hasLoadedOnce.current ? <DashboardLoadingShell /> : dashboardBody}
    </DashboardScreen>
  );
}
