import {
  getJobPostApplicationCountsMap,
  getJobPostListingViewCountsMap,
  listClinicApplications,
  listJobPosts,
  type ClinicApplication,
  type JobPost,
} from '@chairside/api';
import { router } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Alert, Text, View } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';

import { ClinicListingViewToggle } from '@/components/clinic/ClinicListingViewToggle';
import { ClinicPostingTable } from '@/components/clinic/ClinicPostingTable';
import { ClinicRoleListRow } from '@/components/clinic/ClinicRoleListRow';
import { RolePostingFilters } from '@/components/clinic/PostingFilters';
import { RolePostingCard } from '@/components/clinic/RolePostingCard';
import { dashboardSectionGap } from '@/components/dashboard/dashboardLayout';
import { FormScreen } from '@/components/ui/FormScreen';
import { EmptyState } from '@/components/ui/EmptyState';
import { PageLoadingList } from '@/components/ui/PageLoadingState';
import { CoverageCardGrid } from '@/components/dashboard/CoverageCardGrid';
import { useClinicProfile } from '@/contexts/ClinicProfileContext';
import { useClinicListingViewMode } from '@/hooks/useClinicListingViewMode';
import { useRefreshOnFocus } from '@/hooks/useRefreshOnFocus';
import { getClinicRoleTableColumns } from '@/lib/clinicPostingListDisplay';
import type { ClinicListingViewMode } from '@/lib/clinicListingViewStorage';
import {
  DEFAULT_CLINIC_ROLE_SORT,
  filterArchivedJobPosts,
  filterFilledJobPosts,
  isArchivedJob,
  isFilledJob,
  sortClinicRolePosts,
  type ClinicRoleSort,
  type RoleTypeFilter,
} from '@/lib/postingFilters';
import { getClinicRoleApplicationsRoute, getClinicApplicationRoute, getJobDetailRoute } from '@/lib/routing';
import { summarizeJobApplicantPreviews } from '@/lib/dashboardAttention';
import { useThemedStyles } from '@/theme';

const LIST_BODY_ENTER = FadeIn.duration(220);
const LIST_BODY_EXIT = FadeOut.duration(140);

function HistorySection({
  title,
  helper,
  jobs,
  applicantCounts,
  viewCounts,
  applicantPreviewByJobId,
  emptyTitle,
  emptyBody,
  clinicId,
  viewMode,
  tableMode,
  columns,
  onJobUpdated,
  onJobDeleted,
}: {
  title: string;
  helper?: string;
  jobs: JobPost[];
  applicantCounts: Record<string, number>;
  viewCounts: Record<string, number>;
  applicantPreviewByJobId: ReturnType<typeof summarizeJobApplicantPreviews>;
  emptyTitle: string;
  emptyBody: string;
  clinicId?: string;
  viewMode: ClinicListingViewMode;
  tableMode: boolean;
  columns: ReturnType<typeof getClinicRoleTableColumns>;
  onJobUpdated?: (job: JobPost) => void;
  onJobDeleted?: (jobId: string) => void;
}) {
  const styles = useThemedStyles(({ colors, spacing, typography }) => ({
    section: {
      gap: spacing.sm,
    },
    header: {
      gap: spacing.xs,
    },
    title: {
      ...typography.body,
      fontSize: 13,
      fontWeight: '600',
      letterSpacing: 0.4,
      textTransform: 'uppercase',
      color: typography.subtitle.color,
    },
    helper: {
      ...typography.subtitle,
      fontSize: 14,
      lineHeight: 20,
    },
    emptyWrap: {
      width: '100%',
    },
    cardList: {
      gap: dashboardSectionGap(spacing),
    },
  }));

  return (
    <View style={styles.section}>
      <View style={styles.header}>
        <Text style={styles.title}>{title}</Text>
        {helper ? <Text style={styles.helper}>{helper}</Text> : null}
      </View>
      {jobs.length === 0 ? (
        <View style={styles.emptyWrap}>
          <EmptyState icon="archive-outline" title={emptyTitle} message={emptyBody} />
        </View>
      ) : (
        <Animated.View
          key={viewMode}
          entering={LIST_BODY_ENTER}
          exiting={LIST_BODY_EXIT}>
          {viewMode === 'cards' ? (
            <View style={styles.cardList}>
              <CoverageCardGrid>
                {jobs.map((job) => (
                  <RolePostingCard
                    key={job.id}
                    job={job}
                    applicantCount={applicantCounts[job.id] ?? 0}
                    viewCount={viewCounts[job.id] ?? 0}
                    applicants={applicantPreviewByJobId[job.id]}
                    onPress={() => router.push(getJobDetailRoute(job.id))}
                    onApplicantsPress={() =>
                      router.push(getClinicRoleApplicationsRoute(job.id, 'role-history'))
                    }
                    onApplicantPress={(applicationId) =>
                      router.push(getClinicApplicationRoute(applicationId, 'role-history', job.id))
                    }
                    manage={
                      clinicId && onJobUpdated && onJobDeleted
                        ? {
                            clinicId,
                            onUpdated: onJobUpdated,
                            onDeleted: () => onJobDeleted(job.id),
                          }
                        : undefined
                    }
                  />
                ))}
              </CoverageCardGrid>
            </View>
          ) : (
            <ClinicPostingTable columns={columns} showHeader={tableMode}>
              {jobs.map((job) => (
                <ClinicRoleListRow
                  key={job.id}
                  job={job}
                  tableMode={tableMode}
                  columns={columns}
                  applicantCount={applicantCounts[job.id] ?? 0}
                  viewCount={viewCounts[job.id] ?? 0}
                  applicants={applicantPreviewByJobId[job.id]}
                  onPress={() => router.push(getJobDetailRoute(job.id))}
                  onApplicantsPress={() =>
                    router.push(getClinicRoleApplicationsRoute(job.id, 'role-history'))
                  }
                  manage={
                    clinicId && onJobUpdated && onJobDeleted
                      ? {
                          clinicId,
                          onUpdated: onJobUpdated,
                          onDeleted: () => onJobDeleted(job.id),
                        }
                      : undefined
                  }
                />
              ))}
            </ClinicPostingTable>
          )}
        </Animated.View>
      )}
    </View>
  );
}

export default function RoleHistoryScreen() {
  const { clinicId, isGroup } = useClinicProfile();
  const { mode, setMode, isWide, supportsListView } = useClinicListingViewMode('role-history');
  const tableMode = isWide && supportsListView;
  const roleTableColumns = useMemo(() => getClinicRoleTableColumns(isGroup), [isGroup]);
  const [jobs, setJobs] = useState<JobPost[]>([]);
  const [applications, setApplications] = useState<ClinicApplication[]>([]);
  const [applicantCounts, setApplicantCounts] = useState<Record<string, number>>({});
  const [viewCounts, setViewCounts] = useState<Record<string, number>>({});
  const [roleTypeFilter, setRoleTypeFilter] = useState<RoleTypeFilter>('all');
  const [roleSort, setRoleSort] = useState<ClinicRoleSort>(DEFAULT_CLINIC_ROLE_SORT);
  const [isLoading, setIsLoading] = useState(true);

  const archivedJobs = useMemo(
    () =>
      sortClinicRolePosts(
        filterArchivedJobPosts(jobs, roleTypeFilter),
        roleSort,
        applicantCounts,
      ),
    [applicantCounts, jobs, roleSort, roleTypeFilter],
  );

  const filledJobs = useMemo(
    () =>
      sortClinicRolePosts(filterFilledJobPosts(jobs, roleTypeFilter), roleSort, applicantCounts),
    [applicantCounts, jobs, roleSort, roleTypeFilter],
  );

  const hasHistory = useMemo(
    () => jobs.some((job) => isArchivedJob(job) || isFilledJob(job)),
    [jobs],
  );

  const showRoleFilter = !isLoading && hasHistory;

  const styles = useThemedStyles(({ spacing, typography }) => ({
    content: {
      gap: spacing.lg,
      paddingBottom: spacing.xl,
    },
    toolbar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'flex-end',
      gap: spacing.sm,
    },
    loading: typography.subtitle,
  }));

  const applicantPreviewByJobId = useMemo(
    () =>
      summarizeJobApplicantPreviews(
        applications.map((application) => ({
          id: application.id,
          job_post_id: application.job_post_id,
          worker_display_name: application.worker_display_name,
          worker_photo_storage_path: application.worker_photo_storage_path,
        })),
      ),
    [applications],
  );

  const load = useCallback(async () => {
    if (!clinicId) {
      setJobs([]);
      setApplications([]);
      setApplicantCounts({});
      setViewCounts({});
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    try {
      const [jobPosts, counts, applicationRows] = await Promise.all([
        listJobPosts(clinicId),
        getJobPostApplicationCountsMap(clinicId),
        listClinicApplications(clinicId, 'active'),
      ]);
      const views = await getJobPostListingViewCountsMap(jobPosts.map((job) => job.id));
      setJobs(jobPosts);
      setApplicantCounts(counts);
      setViewCounts(views);
      setApplications(applicationRows);
    } catch (error) {
      setJobs([]);
      setApplicantCounts({});
      setViewCounts({});
      setApplications([]);
      Alert.alert(
        'Could not load role history',
        error instanceof Error ? error.message : 'Please try again.',
      );
    } finally {
      setIsLoading(false);
    }
  }, [clinicId]);

  useRefreshOnFocus(load);

  const handleJobUpdated = useCallback((updated: JobPost) => {
    setJobs((prev) => prev.map((job) => (job.id === updated.id ? updated : job)));
  }, []);

  const handleJobDeleted = useCallback((jobId: string) => {
    setJobs((prev) => prev.filter((job) => job.id !== jobId));
    setApplicantCounts((prev) => {
      const next = { ...prev };
      delete next[jobId];
      return next;
    });
  }, []);

  return (
    <FormScreen
      title="Role history"
      subtitle="Archived and filled roles"
      onBack={() => router.back()}
      headerAccessory={
        showRoleFilter ? (
          <View style={styles.toolbar}>
            <RolePostingFilters
              roleTypeFilter={roleTypeFilter}
              sort={roleSort}
              onRoleTypeChange={setRoleTypeFilter}
              onSortChange={setRoleSort}
              accessibilityLabel="Filter role history"
              sheetTitle="Filter role history"
            />
            {supportsListView ? (
              <ClinicListingViewToggle selected={mode} onChange={setMode} />
            ) : null}
          </View>
        ) : undefined
      }>
      <View style={styles.content}>
        {isLoading ? (
          <PageLoadingList message="Loading role history…" />
        ) : (
          <>
            <HistorySection
              title="Archived"
              helper="Roles you archived. Post again when the same position opens up."
              jobs={archivedJobs}
              applicantCounts={applicantCounts}
              viewCounts={viewCounts}
              applicantPreviewByJobId={applicantPreviewByJobId}
              emptyTitle="No archived roles"
              emptyBody="Archived roles appear here when you remove them from your active list."
              clinicId={clinicId ?? undefined}
              viewMode={mode}
              tableMode={tableMode}
              columns={roleTableColumns}
              onJobUpdated={handleJobUpdated}
              onJobDeleted={handleJobDeleted}
            />

            <HistorySection
              title="Filled"
              helper="Roles you marked as filled. Delete when you no longer need the record."
              jobs={filledJobs}
              applicantCounts={applicantCounts}
              viewCounts={viewCounts}
              applicantPreviewByJobId={applicantPreviewByJobId}
              emptyTitle="No filled roles"
              emptyBody="When you mark a role as filled, it will appear here for your records."
              clinicId={clinicId ?? undefined}
              viewMode={mode}
              tableMode={tableMode}
              columns={roleTableColumns}
              onJobUpdated={handleJobUpdated}
              onJobDeleted={handleJobDeleted}
            />
          </>
        )}
      </View>
    </FormScreen>
  );
}
