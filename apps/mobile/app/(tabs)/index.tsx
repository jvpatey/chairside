import {
  getWorkerDashboardCounts,
  listLiveShiftPosts,
  listWorkerShiftApplications,
  type LiveShiftPost,
  type WorkerApplication,
  type WorkerDashboardCounts,
} from '@chairside/api';
import { getMissingWorkerProfileFields, getWorkerRoleTypes } from '@chairside/api';
import { formatRoleTypesLabel, WORKER_STATUS_HUB } from '@chairside/config';
import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';

import { DashboardWelcomeCelebration } from '@/components/celebration/DashboardWelcomeCelebration';
import { CoverageCardGrid } from '@/components/dashboard/CoverageCardGrid';
import { CoverageFeedSection } from '@/components/dashboard/CoverageFeedSection';
import { DashboardBodyLayout } from '@/components/dashboard/DashboardBodyLayout';
import { DashboardEmptyState } from '@/components/dashboard/DashboardEmptyState';
import { DashboardErrorBanner } from '@/components/dashboard/DashboardErrorBanner';
import { DashboardHero } from '@/components/dashboard/DashboardHero';
import { DashboardLoadingShell } from '@/components/dashboard/DashboardLoadingShell';
import { DashboardNeedsAttention } from '@/components/dashboard/DashboardNeedsAttention';
import { DashboardQuickActionsRow } from '@/components/dashboard/DashboardQuickActionsRow';
import { DashboardScreen } from '@/components/dashboard/DashboardScreen';
import { FadeInSection } from '@/components/dashboard/FadeInSection';
import { ClinicNearbyToggle, type ClinicListingScope } from '@/components/clinic/ClinicNearbyToggle';
import { FadeSwap } from '@/components/ui/FadeSwap';
import { FillInListingCard } from '@/components/worker/FillInListingCard';
import { ProfileCompletionNudgeCard } from '@/components/dashboard/ProfileCompletionNudgeCard';
import { FillInAlertsNudgeCard } from '@/components/worker/FillInAlertsNudgeCard';
import { TextAlertsStatusBadge } from '@/components/worker/TextAlertsStatusBadge';
import { WorkerApplicationListCard } from '@/components/worker/WorkerApplicationListCard';
import { useResponsiveLayout } from '@/hooks/useResponsiveLayout';
import { useApplicationTabBadge } from '@/contexts/ApplicationTabBadgeContext';
import { useAuth } from '@/contexts/AuthContext';
import { useGetStartedBrowseProgress } from '@/contexts/GetStartedBrowseProgressContext';
import { useWorkerProfile } from '@/contexts/WorkerProfileContext';
import { useDashboardWelcomeCelebration } from '@/hooks/useDashboardWelcomeCelebration';
import { useProfilePhoto } from '@/hooks/useProfilePhoto';
import { useRefreshOnFocus } from '@/hooks/useRefreshOnFocus';
import { buildWorkerAttentionItems } from '@/lib/dashboardAttention';
import {
  getWorkerOpenListExcludedShiftIds,
  partitionWorkerShiftApplications,
} from '@/lib/fillInFilters';
import { FILL_IN_ICON } from '@/lib/fillInIcons';
import { getFillInSmsStatus } from '@/lib/fillInAvailabilitySummary';
import { getFirstName } from '@/lib/greeting';
import { getWorkerProfileNudge } from '@/lib/profileCompletionNudge';
import {
  DEFAULT_WORKER_FILLIN_BROWSE_FILTERS,
  filterAndSortLiveShifts,
} from '@/lib/workerBrowseFilters';
import {
  getWorkerFillInAvailabilityRoute,
  getWorkerShiftDetailRoute,
  WORKER_APPLICATIONS,
  WORKER_OPEN_FILLINS,
  WORKER_PENDING_FILLINS,
  WORKER_PROFILE,
} from '@/lib/routing';
import { useThemedStyles } from '@/theme';

const HOME_STATUS_PREVIEW = 6;

export default function WorkerDashboardScreen() {
  const { user, profile } = useAuth();
  const { visible: welcomeVisible, dismiss: dismissWelcome } = useDashboardWelcomeCelebration({
    role: 'worker',
    userId: user?.id,
  });
  const { pendingCount: applicationUpdateCount, fillInPendingCount } = useApplicationTabBadge();
  const { workerProfile, availabilityBlocks, isProfileComplete, isWorkerProfileReady } =
    useWorkerProfile();
  const { photoUri } = useProfilePhoto();
  const { isTablet } = useResponsiveLayout();
  const province = workerProfile?.province ?? 'NS';
  const [counts, setCounts] = useState<WorkerDashboardCounts>({
    openRolesInProvince: 0,
    openFillInsInProvince: 0,
    pendingApplications: 0,
  });
  const [shiftApplications, setShiftApplications] = useState<WorkerApplication[]>([]);
  const [liveShifts, setLiveShifts] = useState<LiveShiftPost[]>([]);
  // null = automatic: Nearby when there are no active fill-ins, My fill-ins otherwise.
  const [pickedScope, setPickedScope] = useState<ClinicListingScope | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const hasLoadedOnce = useRef(false);
  const { markVisited: markGetStartedBrowseVisited } = useGetStartedBrowseProgress();

  const feedStyles = useThemedStyles(({ spacing }) => ({
    feedStack: {
      gap: spacing.xl,
      width: '100%',
    },
    statusList: {
      gap: spacing.sm,
      width: '100%',
    },
  }));

  const loadDashboard = useCallback(async () => {
    if (!user?.id) return;

    if (!hasLoadedOnce.current) {
      setIsLoading(true);
    }
    setLoadError(false);

    try {
      const [nextCounts, shiftApplicationRows, liveShiftRows] = await Promise.all([
        getWorkerDashboardCounts(user.id, province),
        listWorkerShiftApplications(user.id),
        // The nearby preview is secondary; never let it fail the whole dashboard.
        listLiveShiftPosts(province).catch(() => [] as LiveShiftPost[]),
      ]);

      setCounts(nextCounts);
      setShiftApplications(shiftApplicationRows);
      setLiveShifts(liveShiftRows);
      hasLoadedOnce.current = true;
    } catch {
      setLoadError(true);
      if (!hasLoadedOnce.current) {
        setCounts({ openRolesInProvince: 0, openFillInsInProvince: 0, pendingApplications: 0 });
        setShiftApplications([]);
      }
    } finally {
      setIsLoading(false);
    }
  }, [province, user?.id]);

  useRefreshOnFocus(loadDashboard);

  useEffect(() => {
    void markGetStartedBrowseVisited('fillIns');
  }, [markGetStartedBrowseVisited]);

  const { upcomingConfirmed, upcomingInProgress } = useMemo(
    () => partitionWorkerShiftApplications(shiftApplications),
    [shiftApplications],
  );

  const myFillIns = useMemo(() => {
    const merged = [...upcomingConfirmed, ...upcomingInProgress];
    return merged.slice(0, HOME_STATUS_PREVIEW);
  }, [upcomingConfirmed, upcomingInProgress]);

  const nearbyShifts = useMemo(() => {
    const excludedShiftIds = getWorkerOpenListExcludedShiftIds(shiftApplications);
    return filterAndSortLiveShifts(
      liveShifts,
      workerProfile,
      availabilityBlocks,
      DEFAULT_WORKER_FILLIN_BROWSE_FILTERS,
    ).filter((shift) => !excludedShiftIds.has(shift.id));
  }, [availabilityBlocks, liveShifts, shiftApplications, workerProfile]);
  const nearbyPreview = nearbyShifts.slice(0, HOME_STATUS_PREVIEW);

  const attentionItems = useMemo(
    () =>
      buildWorkerAttentionItems({
        applicationUpdateCount,
        fillInPendingCount,
        onOpenApplications: () => router.push(WORKER_APPLICATIONS),
        onOpenFillIns: () => router.push(WORKER_PENDING_FILLINS),
      }),
    [applicationUpdateCount, fillInPendingCount],
  );

  const workerSubtitle =
    (workerProfile && formatRoleTypesLabel(getWorkerRoleTypes(workerProfile))) ||
    'Dental professional';

  const locationLine = [workerProfile?.city, workerProfile?.province]
    .filter(Boolean)
    .join(', ');

  const heroSubtitle =
    [workerSubtitle, locationLine || null].filter(Boolean).join(' · ') || 'Dental professional';

  // Incomplete profiles get a prompt instead of the fill-in alerts card (phone first — fill-ins
  // are sent by text).
  const profileNudge =
    isWorkerProfileReady && !isProfileComplete
      ? getWorkerProfileNudge(getMissingWorkerProfileFields(workerProfile))
      : null;

  const smsStatus = getFillInSmsStatus(workerProfile);
  const pendingLabel =
    upcomingInProgress.length === 1
      ? '1 request pending'
      : upcomingInProgress.length > 0
        ? `${upcomingInProgress.length} requests pending`
        : null;
  const confirmedLabel =
    upcomingConfirmed.length === 1
      ? '1 confirmed fill-in'
      : upcomingConfirmed.length > 0
        ? `${upcomingConfirmed.length} confirmed fill-ins`
        : null;
  const homeStatusLine =
    [confirmedLabel, pendingLabel].filter(Boolean).join(' · ') ||
    (smsStatus.fillInsOn ? null : 'We’ll text you when a fill-in opens nearby');

  const statusHub = WORKER_STATUS_HUB;
  const hasActiveFillIns = myFillIns.length > 0;
  const listScope: ClinicListingScope =
    pickedScope ?? (hasActiveFillIns ? 'mine' : 'nearby');

  const myFillInsSection = (
    <CoverageFeedSection
      title="My fill-ins"
      count={hasActiveFillIns ? myFillIns.length : undefined}
      accent="primary"
      icon={FILL_IN_ICON.outline}
      onViewAll={hasActiveFillIns ? () => router.push(WORKER_PENDING_FILLINS) : undefined}>
      {hasActiveFillIns ? (
        <View style={feedStyles.statusList}>
          {myFillIns.map((application) => (
            <WorkerApplicationListCard
              key={application.id}
              application={application}
              onUpdated={() => void loadDashboard()}
              returnTo="dashboard-fill-ins"
              compact
            />
          ))}
        </View>
      ) : (
        <DashboardEmptyState
          icon={FILL_IN_ICON.outline}
          title="No active fill-ins"
          message="We’ll text you when a clinic needs cover."
          accent="primary"
        />
      )}
    </CoverageFeedSection>
  );

  const nearbySection = (
    <CoverageFeedSection
      title="Nearby fill-ins"
      count={nearbyShifts.length > 0 ? nearbyShifts.length : undefined}
      accent="primary"
      icon={FILL_IN_ICON.outline}
      onViewAll={nearbyShifts.length > 0 ? () => router.push(WORKER_OPEN_FILLINS) : undefined}>
      {nearbyPreview.length > 0 ? (
        <CoverageCardGrid>
          {nearbyPreview.map((shift) => (
            <FillInListingCard
              key={shift.id}
              shift={shift}
              distanceLabel={shift.distanceLabel}
              onPress={() => router.push(getWorkerShiftDetailRoute(shift.id, 'dashboard-fill-ins'))}
            />
          ))}
        </CoverageCardGrid>
      ) : (
        <DashboardEmptyState
          icon={FILL_IN_ICON.outline}
          title="No open fill-ins nearby yet"
          message="We’ll text you when same-day cover opens near you."
          accent="primary"
        />
      )}
    </CoverageFeedSection>
  );

  const dashboardBody = (
    <DashboardBodyLayout
      hero={
        <FadeInSection delayMs={0}>
          <DashboardHero
            flush
            profileHref={WORKER_PROFILE}
            avatarKind="worker"
            displayName={profile?.display_name}
            photoUri={photoUri}
            namePlaceholder="Your profile"
            subtitle={heroSubtitle}
            greetingName={getFirstName(profile?.display_name)}
            statusBadge={<TextAlertsStatusBadge />}
            statusLine={homeStatusLine}
            onStatusPress={
              confirmedLabel || pendingLabel
                ? () => router.push(WORKER_PENDING_FILLINS)
                : undefined
            }
            hideProfileOnWebTablet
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
        isProfileComplete ? (
          <FillInAlertsNudgeCard openFillInCount={counts.openFillInsInProvince} />
        ) : profileNudge ? (
          <FadeInSection delayMs={30}>
            <ProfileCompletionNudgeCard nudge={profileNudge} role="worker" />
          </FadeInSection>
        ) : null
      }
      quickActions={
        isTablet ? null : (
          <FadeInSection delayMs={100}>
            <DashboardQuickActionsRow
              actions={[
                {
                  label: 'My fill-ins',
                  description: 'Requests & confirmed',
                  icon: FILL_IN_ICON.outline,
                  variant: 'primary',
                  onPress: () => router.push(WORKER_PENDING_FILLINS),
                },
                {
                  label: 'Text alerts',
                  description: smsStatus.smsActive ? 'On' : 'Set up',
                  icon: 'chatbubble-ellipses-outline',
                  variant: 'primary',
                  onPress: () =>
                    router.push(getWorkerFillInAvailabilityRoute('profile')),
                },
              ]}
            />
          </FadeInSection>
        )
      }
      workspace={
        <FadeInSection delayMs={120}>
          <View style={feedStyles.feedStack}>
            {statusHub ? (
              <>
                <ClinicNearbyToggle
                  selected={listScope}
                  onChange={setPickedScope}
                  mineLabel="My fill-ins"
                  otherLabel="Nearby"
                  accent="primary"
                />
                <FadeSwap swapKey={listScope}>
                  {listScope === 'nearby' ? nearbySection : myFillInsSection}
                </FadeSwap>
              </>
            ) : (
              nearbySection
            )}
          </View>
        </FadeInSection>
      }
    />
  );

  return (
    <DashboardScreen>
      <DashboardWelcomeCelebration
        visible={welcomeVisible}
        role="worker"
        onDismiss={() => void dismissWelcome()}
      />
      {isLoading && !hasLoadedOnce.current ? <DashboardLoadingShell /> : dashboardBody}
    </DashboardScreen>
  );
}
