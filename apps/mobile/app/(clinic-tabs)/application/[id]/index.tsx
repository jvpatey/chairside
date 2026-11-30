import {
  FILL_IN_PENDING_STATUSES,
  getClinicApplication,
  type ClinicApplication,
} from '@chairside/api';
import { formatPostTitleDisplay } from '@chairside/config';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Platform, View } from 'react-native';

import { ClinicApplicationDetailCard } from '@/components/clinic/ClinicApplicationDetailCard';
import { InterviewScheduleSheet } from '@/components/clinic/InterviewScheduleSheet';
import type { InterviewScheduleSheetMode } from '@/components/clinic/InterviewScheduleSheet';
import { HiringCelebrationModal } from '@/components/celebration/HiringCelebrationModal';
import { FormScreen } from '@/components/ui/FormScreen';
import { FormErrorBanner } from '@/components/ui/FormErrorBanner';
import { PageLoadingDetail } from '@/components/ui/PageLoadingState';
import { useAuth } from '@/contexts/AuthContext';
import { useClinicProfile } from '@/contexts/ClinicProfileContext';
import { useApplicationTabBadge } from '@/contexts/ApplicationTabBadgeContext';
import { useHiringCelebration } from '@/hooks/useHiringCelebration';
import { useRefreshOnFocus } from '@/hooks/useRefreshOnFocus';
import {
  getClinicShiftApplicantsRoute,
  navigateAfterClinicApplication,
  type ClinicApplicationReturnTarget,
  type FillInReturnTarget,
} from '@/lib/routing';
import { useThemedStyles } from '@/theme';

function formatClinicAddress(profile: {
  address_line1?: string | null;
  city?: string | null;
  province?: string | null;
  postal_code?: string | null;
} | null): string | null {
  if (!profile) return null;

  const parts = [
    profile.address_line1?.trim(),
    [profile.city?.trim(), profile.province?.trim()].filter(Boolean).join(', '),
    profile.postal_code?.trim(),
  ].filter(Boolean);

  return parts.length > 0 ? parts.join(' · ') : null;
}

export default function ClinicApplicationDetailScreen() {
  const { user } = useAuth();
  const { clinicId, clinicProfile } = useClinicProfile();
  const { markApplicationSeen } = useApplicationTabBadge();
  const { id, returnTo, roleJobId, selectJobId } = useLocalSearchParams<{
    id?: string;
    returnTo?: string;
    roleJobId?: string;
    selectJobId?: string;
  }>();
  const applicationId = typeof id === 'string' ? id : '';
  const resolvedReturnTo =
    typeof returnTo === 'string' ? (returnTo as ClinicApplicationReturnTarget) : undefined;
  const resolvedRoleJobId = typeof roleJobId === 'string' ? roleJobId : undefined;
  const resolvedSelectJobId = typeof selectJobId === 'string' ? selectJobId : undefined;

  const [application, setApplication] = useState<ClinicApplication | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);
  const [scheduleTarget, setScheduleTarget] = useState<ClinicApplication | null>(null);
  const [scheduleMode, setScheduleMode] = useState<InterviewScheduleSheetMode>('offer');
  const {
    celebrationVisible,
    celebrationPayload,
    showCelebration,
    closeCelebration,
  } = useHiringCelebration();

  const styles = useThemedStyles(({ spacing }) => ({
    content: { gap: spacing.lg },
  }));

  const goBack = useCallback(() => {
    navigateAfterClinicApplication(
      router,
      resolvedReturnTo,
      resolvedRoleJobId,
      resolvedSelectJobId,
    );
  }, [resolvedReturnTo, resolvedRoleJobId, resolvedSelectJobId]);

  const load = useCallback(async () => {
    if (!clinicId || !applicationId) {
      setApplication(null);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    try {
      const row = await getClinicApplication(clinicId, applicationId);

      if (!row) {
        const message = 'This application may have been removed.';
        setFormError(message);
        if (Platform.OS !== 'web') {
          Alert.alert('Application not found', message);
        }
        goBack();
        return;
      }

      if (
        row.post_type === 'shift' &&
        row.shift_post_id &&
        !row.worker_account_deleted &&
        FILL_IN_PENDING_STATUSES.includes(row.status)
      ) {
        // Pending cover requests are reviewed from the shift's applicant list.
        await markApplicationSeen(row.id);
        const applicantsReturnTo: FillInReturnTarget =
          resolvedReturnTo === 'dashboard-fill-ins' || resolvedReturnTo === 'postings-fill-ins'
            ? resolvedReturnTo
            : 'fill-ins-tab';
        router.replace(getClinicShiftApplicantsRoute(row.shift_post_id, applicantsReturnTo));
        return;
      }

      setApplication(row);
      setFormError(null);
      await markApplicationSeen(row.id);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Please try again.';
      setFormError(message);
      if (Platform.OS !== 'web') {
        Alert.alert('Could not load application', message);
      }
      goBack();
    } finally {
      setIsLoading(false);
    }
  }, [applicationId, clinicId, goBack, markApplicationSeen, resolvedReturnTo, user?.id]);

  useRefreshOnFocus(load);

  const defaultLocation = formatClinicAddress(clinicProfile);
  const clinicName = clinicProfile?.clinic_name?.trim() || 'Your clinic';
  const reviewAccent =
    application?.post_type === 'shift' ? ('secondary' as const) : ('tertiary' as const);

  return (
    <>
      <FormScreen
        eyebrow="Application review"
        title={formatPostTitleDisplay(application?.post_title || 'Applicant')}
        onBack={goBack}
        accent={reviewAccent}
        atmosphereAccent={reviewAccent}>
        <View style={styles.content}>
          <FormErrorBanner message={formError} />
          {isLoading ? (
            <PageLoadingDetail />
          ) : application && clinicId ? (
            <ClinicApplicationDetailCard
              application={application}
              clinicId={clinicId}
              returnTo={resolvedReturnTo}
              onUpdated={() => void load()}
              onScheduleInterview={(target, sheetMode = 'offer') => {
                setScheduleMode(sheetMode);
                setScheduleTarget(target);
              }}
              onHired={(hiredApplication) =>
                showCelebration({
                  applicationId: hiredApplication.id,
                  postType: hiredApplication.post_type,
                  audience: 'clinic',
                  counterpartName: hiredApplication.worker_display_name?.trim() || 'Applicant',
                  postTitle: hiredApplication.post_title,
                  applicationUpdatedAt: hiredApplication.updated_at,
                })
              }
              onConfirmed={(payload) => showCelebration(payload)}
              onRemoved={goBack}
              onDecided={goBack}
            />
          ) : null}
        </View>
      </FormScreen>

      {scheduleTarget ? (
        <InterviewScheduleSheet
          visible
          application={scheduleTarget}
          clinicName={clinicName}
          mode={scheduleMode}
          defaultLocation={defaultLocation}
          onSaved={() => {
            setScheduleTarget(null);
            void load();
          }}
          onClose={() => setScheduleTarget(null)}
        />
      ) : null}

      <HiringCelebrationModal
        visible={celebrationVisible}
        payload={celebrationPayload}
        onClose={() => void closeCelebration()}
      />
    </>
  );
}
