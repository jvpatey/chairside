import {
  FILL_IN_PENDING_STATUSES,
  getApplicantDisplayName,
  getShiftPost,
  listClinicApplicationsForShift,
  type ClinicApplication,
  type ShiftPost,
} from '@chairside/api';
import { formatFillInPostTitle, getRoleTypeLabel } from '@chairside/config';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';

import { ConfirmedFillInCard } from '@/components/clinic/ConfirmedFillInCard';
import { FillInApplicantCard } from '@/components/clinic/FillInApplicantCard';
import { AuthScreenHeader } from '@/components/onboarding/AuthScreenHeader';
import { FileTabWell } from '@/components/dashboard/FileTabWell';
import { FormScreen } from '@/components/ui/FormScreen';
import { EmptyState } from '@/components/ui/EmptyState';
import { ListSearchFilterRow } from '@/components/ui/ListSearchFilterRow';
import { PageLoadingList } from '@/components/ui/PageLoadingState';
import { StaggeredList } from '@/components/ui/StaggeredList';
import { useAuth } from '@/contexts/AuthContext';
import { useClinicProfile } from '@/contexts/ClinicProfileContext';
import { useRefreshOnFocus } from '@/hooks/useRefreshOnFocus';
import { hasActiveListSearch, matchesClinicApplicationSearch } from '@/lib/clinicListSearch';
import type { FillInsListMode } from '@/lib/fillInFilters';
import type { HiringCelebrationPayload } from '@/lib/hiringCelebrationCopy';
import { confirmClearAllConfirmedFillIns } from '@/lib/clearConfirmedFillIns';
import type { FillInReturnTarget } from '@/lib/routing';
import { formatShiftPostDateLabel } from '@/lib/shiftPostDisplay';
import { webScrollbarStyles } from '@/lib/webScrollbarStyles';
import { fontSemibold, useThemedStyles } from '@/theme';

const LIST_BODY_ENTER = FadeIn.duration(220);
const LIST_BODY_EXIT = FadeOut.duration(140);

type CoveragePanelMode = 'requests' | 'confirmed';

type FillInCoveragePanelProps = {
  shiftId: string;
  listMode: FillInsListMode;
  returnTo?: FillInReturnTarget;
  /** Embed in master/detail without full-page chrome. */
  embedded?: boolean;
  onBack?: () => void;
  onUpdated?: () => void;
  onConfirmed?: (payload: HiringCelebrationPayload) => void;
  onLoadError?: () => void;
};

function isPendingCoverRequest(application: ClinicApplication): boolean {
  return FILL_IN_PENDING_STATUSES.includes(
    application.status as (typeof FILL_IN_PENDING_STATUSES)[number],
  );
}

function isConfirmedCover(application: ClinicApplication): boolean {
  return application.status === 'hired';
}

export function FillInCoveragePanel({
  shiftId,
  listMode,
  returnTo = 'fill-ins-tab',
  embedded = false,
  onBack,
  onUpdated,
  onConfirmed,
  onLoadError,
}: FillInCoveragePanelProps) {
  const { user } = useAuth();
  const { clinicId } = useClinicProfile();
  const [shift, setShift] = useState<ShiftPost | null>(null);
  const [applications, setApplications] = useState<ClinicApplication[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [panelMode, setPanelMode] = useState<CoveragePanelMode>('requests');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedConfirmedId, setExpandedConfirmedId] = useState<string | null>(null);

  const styles = useThemedStyles(({ colors, spacing }) => ({
    embeddedShell: {
      flex: 1,
      minHeight: 0,
      alignSelf: 'stretch' as const,
      backgroundColor: colors.background,
    },
    embeddedHeader: {
      flexShrink: 0,
      paddingHorizontal: spacing.lg,
      paddingTop: Platform.OS === 'web' ? spacing.lg : spacing.md,
      paddingBottom: spacing.sm,
    },
    embeddedScroll: {
      flex: 1,
      minHeight: 0,
      ...webScrollbarStyles(),
    },
    content: {
      gap: spacing.md,
      paddingTop: spacing.xs,
      paddingBottom: spacing.xl + spacing.md,
    },
    contentFill: {
      flexGrow: 1,
    },
    embeddedPad: { paddingHorizontal: spacing.lg },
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
    filterEmpty: {
      flex: 1,
      minHeight: 220,
      justifyContent: 'center' as const,
    },
  }));

  const load = useCallback(async () => {
    if (!user?.id || !clinicId || !shiftId || listMode === 'drafts') {
      setShift(null);
      setApplications([]);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    try {
      const [nextShift, rows] = await Promise.all([
        getShiftPost(clinicId, shiftId),
        listClinicApplicationsForShift(clinicId, shiftId),
      ]);
      setShift(nextShift);
      setApplications(rows);
    } catch (error) {
      setShift(null);
      setApplications([]);
      Alert.alert(
        'Could not load coverage',
        error instanceof Error ? error.message : 'Please try again.',
      );
      onLoadError?.();
      onBack?.();
    } finally {
      setIsLoading(false);
    }
  }, [clinicId, listMode, onBack, onLoadError, shiftId, user?.id]);

  useRefreshOnFocus(load);

  useEffect(() => {
    setPanelMode('requests');
    setSearchQuery('');
    setExpandedConfirmedId(null);
  }, [shiftId, listMode]);

  const pendingRequests = useMemo(
    () => applications.filter(isPendingCoverRequest),
    [applications],
  );
  const confirmedApplications = useMemo(
    () => applications.filter(isConfirmedCover),
    [applications],
  );

  const filteredPending = useMemo(
    () => pendingRequests.filter((row) => matchesClinicApplicationSearch(row, searchQuery)),
    [pendingRequests, searchQuery],
  );
  const filteredConfirmed = useMemo(
    () =>
      confirmedApplications.filter((row) => matchesClinicApplicationSearch(row, searchQuery)),
    [confirmedApplications, searchQuery],
  );

  // History: non-hired applicants (declined, closed, etc.) still belong under "requests".
  const historyOtherRequests = useMemo(() => {
    if (listMode !== 'history') return [];
    return applications.filter((row) => !isConfirmedCover(row) && !isPendingCoverRequest(row));
  }, [applications, listMode]);

  const filteredHistoryOther = useMemo(
    () =>
      historyOtherRequests.filter((row) => matchesClinicApplicationSearch(row, searchQuery)),
    [historyOtherRequests, searchQuery],
  );

  const requestRows =
    listMode === 'history' ? [...filteredPending, ...filteredHistoryOther] : filteredPending;
  const requestCount =
    listMode === 'history'
      ? pendingRequests.length + historyOtherRequests.length
      : pendingRequests.length;

  const hasSearch = hasActiveListSearch(searchQuery);

  const postTitle = shift
    ? formatFillInPostTitle(shift.shift_date)
    : 'Fill-in coverage';
  const postSubtitle = shift
    ? [getRoleTypeLabel(shift.role_type), formatShiftPostDateLabel(shift.shift_date)]
        .filter(Boolean)
        .join(' · ')
    : undefined;

  const coverageTabs = useMemo(
    () => [
      {
        value: 'requests' as const,
        label: listMode === 'history' ? 'Requests' : 'Needs response',
        count: requestCount,
        accent: 'secondary' as const,
        icon: 'mail-outline' as const,
      },
      {
        value: 'confirmed' as const,
        label: 'Confirmed',
        count: confirmedApplications.length,
        accent: 'secondary' as const,
        icon: 'checkmark-circle-outline' as const,
      },
    ],
    [confirmedApplications.length, listMode, requestCount],
  );

  const handleUpdated = () => {
    void load();
    onUpdated?.();
  };

  if (listMode === 'drafts') {
    const draftEmpty = (
      <EmptyState
        embedded={embedded}
        fill={embedded}
        accent="secondary"
        icon="create-outline"
        title="Draft not published"
        message="Publish this draft to start receiving cover requests."
      />
    );
    if (embedded) {
      return (
        <View style={styles.embeddedShell}>
          <View style={styles.filterEmpty}>{draftEmpty}</View>
        </View>
      );
    }
    return (
      <FormScreen title="Draft fill-in" accent="secondary" onBack={onBack}>
        {draftEmpty}
      </FormScreen>
    );
  }

  const body = (
    <View style={styles.list}>
      {isLoading ? (
        <PageLoadingList message="Loading coverage…" />
      ) : (
        <FileTabWell tabs={coverageTabs} selected={panelMode} onSelect={setPanelMode}>
          <Animated.View
            key={panelMode}
            entering={LIST_BODY_ENTER}
            exiting={LIST_BODY_EXIT}
            style={styles.list}
          >
            {panelMode === 'requests' ? (
              requestCount === 0 ? (
                <View style={embedded ? styles.filterEmpty : undefined}>
                  <EmptyState
                    embedded={embedded}
                    fill={embedded}
                    accent="secondary"
                    icon="mail-outline"
                    title={
                      listMode === 'history' ? 'No past cover requests' : 'No cover requests yet'
                    }
                    message={
                      listMode === 'history'
                        ? 'Cover requests for this fill-in will appear here.'
                        : 'When a professional requests cover, they appear here. You’ll also get a text to accept or decline.'
                    }
                  />
                </View>
              ) : (
                <>
                  <ListSearchFilterRow
                    value={searchQuery}
                    onChange={setSearchQuery}
                    placeholder="Search applicant name"
                    accessibilityLabel="Search cover requests"
                  />
                  {requestRows.length === 0 ? (
                    <View style={embedded ? styles.filterEmpty : undefined}>
                      <EmptyState
                        embedded={embedded}
                        fill={embedded}
                        accent="secondary"
                        icon="search-outline"
                        title={hasSearch ? 'No matching cover requests' : 'No cover requests yet'}
                        message={
                          hasSearch
                            ? 'Try a different search term.'
                            : 'No cover requests for this fill-in yet.'
                        }
                      />
                    </View>
                  ) : (
                    <StaggeredList>
                      {requestRows.map((application) => (
                        <FillInApplicantCard
                          key={application.id}
                          application={application}
                          clinicId={clinicId ?? ''}
                          returnTo={returnTo}
                          shiftScoped
                          onUpdated={handleUpdated}
                          onConfirmed={onConfirmed}
                        />
                      ))}
                    </StaggeredList>
                  )}
                </>
              )
            ) : confirmedApplications.length === 0 ? (
              <View style={embedded ? styles.filterEmpty : undefined}>
                <EmptyState
                  embedded={embedded}
                  fill={embedded}
                  accent="secondary"
                  icon="checkmark-circle-outline"
                  title={
                    listMode === 'history' ? 'No confirmed cover' : 'No confirmed fill-in yet'
                  }
                  message={
                    listMode === 'history'
                      ? 'If someone was confirmed for this fill-in, they’ll appear here.'
                      : 'When you accept a cover request, the confirmed professional appears here.'
                  }
                />
              </View>
            ) : (
              <>
                <ListSearchFilterRow
                  value={searchQuery}
                  onChange={setSearchQuery}
                  placeholder="Search worker name"
                  accessibilityLabel="Search confirmed fill-ins"
                />
                {confirmedApplications.length > 1 && listMode !== 'history' ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Clear all confirmed fill-ins"
                    onPress={() =>
                      confirmClearAllConfirmedFillIns({
                        clinicId: clinicId ?? '',
                        applicationIds: confirmedApplications.map((row) => row.id),
                        onCleared: handleUpdated,
                      })
                    }
                    style={({ pressed }) => [styles.clearAll, pressed && { opacity: 0.7 }]}
                  >
                    <Text style={styles.clearAllLabel}>Clear all</Text>
                  </Pressable>
                ) : null}
                {filteredConfirmed.length === 0 ? (
                  <View style={embedded ? styles.filterEmpty : undefined}>
                    <EmptyState
                      embedded={embedded}
                      fill={embedded}
                      accent="secondary"
                      icon="search-outline"
                      title={
                        hasSearch ? 'No matching confirmed fill-ins' : 'No confirmed fill-in yet'
                      }
                      message={
                        hasSearch
                          ? 'Try a different search term.'
                          : 'When you accept a cover request, the confirmed professional appears here.'
                      }
                    />
                  </View>
                ) : (
                  <StaggeredList>
                    {filteredConfirmed.map((application) => (
                      <ConfirmedFillInCard
                        key={application.id}
                        clinicId={clinicId ?? ''}
                        workerName={getApplicantDisplayName(application)}
                        roleType={application.post_role_type}
                        hoursTbd={Boolean(shift?.hours_tbd)}
                        shiftDate={application.shift_date ?? shift?.shift_date ?? ''}
                        startTime={application.shift_start_time ?? shift?.start_time ?? null}
                        endTime={application.shift_end_time ?? shift?.end_time ?? null}
                        applicationId={application.id}
                        shiftPostId={application.shift_post_id ?? shiftId}
                        expanded={expandedConfirmedId === application.id}
                        onExpandChange={(next) =>
                          setExpandedConfirmedId(next ? application.id : null)
                        }
                        onUpdated={handleUpdated}
                        embedded={embedded}
                      />
                    ))}
                  </StaggeredList>
                )}
              </>
            )}
          </Animated.View>
        </FileTabWell>
      )}
    </View>
  );

  if (embedded) {
    return (
      <View style={styles.embeddedShell}>
        <View style={styles.embeddedHeader}>
          <AuthScreenHeader
            eyebrow="Coverage for"
            title={postTitle}
            subtitle={postSubtitle}
            accent="secondary"
            compact
          />
        </View>
        <ScrollView
          style={styles.embeddedScroll}
          contentContainerStyle={[styles.content, styles.contentFill]}
          nestedScrollEnabled
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.embeddedPad}>{body}</View>
        </ScrollView>
      </View>
    );
  }

  const subtitle = isLoading
    ? undefined
    : applications.length === 1
      ? '1 cover request'
      : `${applications.length} cover requests`;

  return (
    <FormScreen
      eyebrow="Coverage for"
      title={postTitle}
      subtitle={subtitle}
      accent="secondary"
      onBack={onBack}
    >
      {body}
    </FormScreen>
  );
}
