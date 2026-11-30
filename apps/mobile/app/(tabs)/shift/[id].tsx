import {
  cancelConfirmedFillIn,
  createApplication,
  deleteApplication,
  getConfirmedFillInClinicContact,
  getErrorMessage,
  getLiveShiftPost,
  getMissingWorkerProfileFields,
  getWorkerAppliedShiftPost,
  getWorkerShiftApplication,
  isShiftPostSaved,
  isSourcedListing,
  recordShiftPostListingView,
  saveShiftPost,
  unsaveShiftPost,
  ACTIVE_SHIFT_COVER_STATUSES,
  type ConfirmedFillInClinicContact,
  type LiveShiftPost,
  type WorkerApplication,
  type WorkerAppliedShiftClinic,
} from '@chairside/api';
import { getRoleTypeLabel } from '@chairside/config';
import { isMatchableSoftware } from '@chairside/core';
import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Alert, View } from 'react-native';

import { OnboardingButton } from '@/components/onboarding/OnboardingButton';
import { FormScreen } from '@/components/ui/FormScreen';
import { PageLoadingDetail } from '@/components/ui/PageLoadingState';
import { SavePostButton } from '@/components/worker/SavePostButton';
import { ShiftUrgencyBadge } from '@/components/worker/ShiftUrgencyBadge';
import { ConfirmedFillInContactCard } from '@/components/worker/ConfirmedFillInContactCard';
import { FillInRequestStatusCard } from '@/components/worker/FillInRequestStatusCard';
import { SourcedListingContactActions } from '@/components/worker/SourcedListingContactActions';
import {
  WorkerCompanionListingBody,
  type CompanionFact,
} from '@/components/worker/WorkerCompanionListingBody';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { useWorkerProfile } from '@/contexts/WorkerProfileContext';
import { useRefreshOnFocus } from '@/hooks/useRefreshOnFocus';
import { AnalyticsEvents } from '@/lib/analytics/events';
import { captureAnalyticsEvent } from '@/lib/analytics/posthog';
import { showConfirmActionSheet } from '@/lib/confirmActionSheet';
import {
  getWorkerClinicProfileRoute,
  getWorkerClinicProfileBackLabel,
  navigateAfterWorkerShift,
  parseWorkerPostingReturnParams,
  WORKER_PENDING_FILLINS,
  WORKER_FINISH_PROFILE,
} from '@/lib/routing';
import { isPastShiftDate } from '@/lib/fillInFilters';
import { formatShiftPostDateLabel } from '@/lib/shiftPostDisplay';
import { formatTimeRangePreview } from '@/lib/time';
import {
  formatWorkerPostLocation,
  resolveWorkerPostLocationParts,
} from '@/lib/workerPostLocation';
import { getWorkerPostMapsDestination } from '@/lib/workerPostMaps';
import { useThemedStyles } from '@/theme';

type ShiftApplicationView =
  | { kind: 'none' }
  | { kind: 'pending' }
  | { kind: 'confirmed' }
  | { kind: 'cancelled'; application: WorkerApplication }
  | { kind: 'closed' };

function resolveShiftApplicationView(application: WorkerApplication | null): ShiftApplicationView {
  if (!application) return { kind: 'none' };

  if (application.status === 'hired') {
    return { kind: 'confirmed' };
  }

  if (application.status === 'rejected' && application.status_closed_by) {
    return { kind: 'cancelled', application };
  }

  if (ACTIVE_SHIFT_COVER_STATUSES.includes(application.status)) {
    return { kind: 'pending' };
  }

  return { kind: 'closed' };
}

/** Street address for a confirmed worker (only loaded for shifts they applied to). */
function resolveConfirmedShiftAddress(shift: LiveShiftPost): string | null {
  const clinic = shift.clinic as Partial<WorkerAppliedShiftClinic>;
  if (!clinic.address_line1) return null;
  return [clinic.address_line1, clinic.city, clinic.province, clinic.postal_code]
    .filter(Boolean)
    .join(', ');
}

function buildShiftFacts(shift: LiveShiftPost): CompanionFact[] {
  // Role / hours / place live in the hero — only software extras here.
  const facts: CompanionFact[] = [];
  const software = (shift.clinic.software_used ?? [])
    .filter((item) => isMatchableSoftware(item))
    .join(' · ');
  if (software) facts.push({ label: 'Software', value: software });
  return facts;
}

export default function WorkerShiftDetailScreen() {
  const { user } = useAuth();
  const { workerProfile, isProfileComplete } = useWorkerProfile();
  const { showToast } = useToast();
  const { id, returnTo, applicationId, applicationReturnTo: postingApplicationReturnTo } =
    useLocalSearchParams<{
      id?: string;
      returnTo?: string;
      applicationId?: string;
      applicationReturnTo?: string;
    }>();
  const shiftId = typeof id === 'string' ? id : '';
  const returnContext = useMemo(
    () =>
      parseWorkerPostingReturnParams({
        returnTo,
        applicationId,
        applicationReturnTo: postingApplicationReturnTo,
      }),
    [applicationId, postingApplicationReturnTo, returnTo],
  );
  const resolvedReturnTo = typeof returnTo === 'string' ? returnTo : undefined;
  const backLabel = getWorkerClinicProfileBackLabel(returnContext);

  const goBack = useCallback(() => {
    if (returnContext?.returnTo === 'application-detail') {
      navigateAfterWorkerShift(router, returnContext.returnTo, returnContext);
      return;
    }
    navigateAfterWorkerShift(router, resolvedReturnTo);
  }, [resolvedReturnTo, returnContext]);
  const [shift, setShift] = useState<LiveShiftPost | null>(null);
  const [shiftApplication, setShiftApplication] = useState<WorkerApplication | null>(null);
  const [isSaved, setIsSaved] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isRequesting, setIsRequesting] = useState(false);
  const [isWithdrawing, setIsWithdrawing] = useState(false);
  const [clinicContact, setClinicContact] = useState<ConfirmedFillInClinicContact | null>(null);

  const styles = useThemedStyles(({ spacing }) => ({
    content: { gap: spacing.lg },
  }));

  const loadShift = useCallback(async () => {
    if (!shiftId) {
      setShift(null);
      setShiftApplication(null);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    try {
      const [liveShift, application, saved] = user?.id
        ? await Promise.all([
            getLiveShiftPost(shiftId),
            getWorkerShiftApplication(user.id, shiftId),
            isShiftPostSaved(user.id, shiftId),
          ])
        : [await getLiveShiftPost(shiftId), null, false];

      let nextShift: LiveShiftPost | null = liveShift;
      if (!nextShift && application) {
        // Confirmed or closed requests keep this page after the shift leaves the open list.
        const appliedShift = await getWorkerAppliedShiftPost(shiftId);
        nextShift = appliedShift ? { ...appliedShift, has_priority_listing: false } : null;
      }
      if (!nextShift) {
        Alert.alert('Shift not found', 'This fill-in may no longer be available.');
        goBack();
        return;
      }
      const contact =
        application?.status === 'hired'
          ? await getConfirmedFillInClinicContact(application.id).catch(() => null)
          : null;
      setShift(nextShift);
      setShiftApplication(application);
      setClinicContact(contact);
      setIsSaved(saved);

      if (user?.id && liveShift) {
        void recordShiftPostListingView(shiftId).catch(() => {
          // Reach tracking is best-effort — never block the detail screen.
        });
      }
    } catch (error) {
      Alert.alert(
        'Could not load fill-in',
        error instanceof Error ? error.message : 'Please try again.',
      );
      goBack();
    } finally {
      setIsLoading(false);
    }
  }, [goBack, shiftId, user?.id]);

  useRefreshOnFocus(loadShift);

  const handleToggleSaved = useCallback(async () => {
    if (!user?.id || !shift) return;
    const nextSaved = !isSaved;
    setIsSaved(nextSaved);
    try {
      if (nextSaved) await saveShiftPost(shift.id);
      else await unsaveShiftPost(shift.id);
    } catch (error) {
      setIsSaved(!nextSaved);
      Alert.alert(
        'Could not update saved fill-in',
        error instanceof Error ? error.message : 'Please try again.',
      );
    }
  }, [isSaved, shift, user?.id]);

  const handleRequestCover = useCallback(() => {
    if (!shift) return;

    if (!isProfileComplete) {
      const missing = getMissingWorkerProfileFields(workerProfile);
      showConfirmActionSheet({
        title: 'A few details first',
        message:
          missing.length > 0
            ? `Add the following to request cover: ${missing.join(', ')}`
            : 'Add your role, phone, and city to request cover.',
        confirmLabel: 'Continue',
        onConfirm: () => router.push(WORKER_FINISH_PROFILE),
      });
      return;
    }

    if (!user?.id) return;

    showConfirmActionSheet({
      title: 'Request to cover?',
      message: 'We’ll notify the clinic. You’ll get a text if they confirm you.',
      confirmLabel: 'Request cover',
      onConfirm: () => {
        void (async () => {
          setIsRequesting(true);
          try {
            await createApplication(user.id, { shiftPostId: shift.id });
            captureAnalyticsEvent(AnalyticsEvents.coverRequested, {
              target: 'shift',
              listing_id: shift.id,
            });
            router.replace(WORKER_PENDING_FILLINS);
          } catch (error) {
            Alert.alert('Request failed', getErrorMessage(error, 'Please try again.'));
          } finally {
            setIsRequesting(false);
          }
        })();
      },
    });
  }, [isProfileComplete, shift, user?.id, workerProfile]);

  const handleWithdrawRequest = useCallback(() => {
    if (!shiftApplication) return;

    showConfirmActionSheet({
      title: 'Withdraw cover request?',
      message:
        'This removes your request from the clinic. You can request to cover again if the shift is still open.',
      confirmLabel: 'Withdraw request',
      destructive: true,
      onConfirm: () => {
        void (async () => {
          setIsWithdrawing(true);
          try {
            await deleteApplication(shiftApplication.worker_id, shiftApplication.id);
            void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
            showToast('Your cover request has been removed.', 'success');
            setShiftApplication(null);
          } catch (error) {
            Alert.alert('Could not withdraw request', getErrorMessage(error, 'Please try again.'));
          } finally {
            setIsWithdrawing(false);
          }
        })();
      },
    });
  }, [shiftApplication, showToast]);

  const handleCancelConfirmed = useCallback(() => {
    if (!shiftApplication) return;

    showConfirmActionSheet({
      title: 'Cancel confirmed shift?',
      message:
        'This cancels your confirmed fill-in. The clinic will be notified and the shift may reopen for other candidates.',
      confirmLabel: 'Cancel shift',
      destructive: true,
      onConfirm: () => {
        void (async () => {
          setIsWithdrawing(true);
          try {
            await cancelConfirmedFillIn(shiftApplication.id);
            void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
            showToast('Your confirmed fill-in has been cancelled.', 'success');
            await loadShift();
          } catch (error) {
            Alert.alert('Could not cancel shift', getErrorMessage(error, 'Please try again.'));
          } finally {
            setIsWithdrawing(false);
          }
        })();
      },
    });
  }, [loadShift, shiftApplication, showToast]);

  if (isLoading || !shift) {
    return (
      <FormScreen
        title="Fill-in"
        subtitle={isLoading ? undefined : 'Fill-in not found.'}
        backLabel={backLabel}
        onBack={goBack}>
        {isLoading ? <PageLoadingDetail /> : null}
      </FormScreen>
    );
  }

  const applicationView = resolveShiftApplicationView(shiftApplication);
  const isShiftOpen = shift.status === 'live' && !isPastShiftDate(shift.shift_date);

  const sourced = isSourcedListing(shift);
  const { displayName, placeLabel } = resolveWorkerPostLocationParts(shift);
  const place =
    (shift.location ? formatWorkerPostLocation(shift) : null) || placeLabel || null;
  const roleLabel = getRoleTypeLabel(shift.role_type);
  const hours = formatTimeRangePreview(shift.start_time, shift.end_time);
  const subtitle = [roleLabel, hours].filter(Boolean).join(' · ');
  const facts = buildShiftFacts(shift);
  const mapsDestination = getWorkerPostMapsDestination(shift);

  const footerAction = sourced ? (
    <SourcedListingContactActions contact={shift} sections="buttons" />
  ) : applicationView.kind === 'none' ? (
    <OnboardingButton
      label={isRequesting ? 'Requesting…' : 'Request to cover'}
      disabled={isRequesting}
      onPress={handleRequestCover}
    />
  ) : applicationView.kind === 'pending' ? (
    <OnboardingButton
      label={isWithdrawing ? 'Withdrawing…' : 'Withdraw request'}
      variant="secondary"
      disabled={isWithdrawing}
      onPress={handleWithdrawRequest}
    />
  ) : applicationView.kind === 'confirmed' && !isPastShiftDate(shift.shift_date) ? (
    <OnboardingButton
      label={isWithdrawing ? 'Cancelling…' : 'Cancel shift'}
      variant="destructive"
      disabled={isWithdrawing}
      onPress={handleCancelConfirmed}
    />
  ) : applicationView.kind === 'cancelled' && isShiftOpen ? (
    <OnboardingButton
      label={isRequesting ? 'Requesting…' : 'Request to cover again'}
      disabled={isRequesting}
      onPress={handleRequestCover}
    />
  ) : null;

  return (
    <FormScreen
      title="Fill-in"
      backLabel={backLabel}
      onBack={goBack}
      headerAccessory={
        user?.id ? <SavePostButton isSaved={isSaved} onToggle={() => void handleToggleSaved()} /> : null
      }
      accent="primary"
      footer={footerAction}>
      <View style={styles.content}>
        {applicationView.kind === 'confirmed' ? (
          <ConfirmedFillInContactCard
            clinicName={clinicContact?.clinicName || displayName}
            dateLabel={formatShiftPostDateLabel(shift.shift_date)}
            isPast={isPastShiftDate(shift.shift_date)}
            address={resolveConfirmedShiftAddress(shift)}
            contact={clinicContact}
          />
        ) : applicationView.kind !== 'none' && shiftApplication ? (
          <FillInRequestStatusCard application={shiftApplication} />
        ) : null}
        <WorkerCompanionListingBody
          title={formatShiftPostDateLabel(shift.shift_date)}
          subtitle={subtitle}
          pay={shift.compensation}
          clinicName={displayName}
          place={place}
          onClinicPress={
            !sourced && shift.clinic_id
              ? () =>
                  router.push(
                    getWorkerClinicProfileRoute(
                      shift.clinic_id!,
                      returnContext?.returnTo === 'application-detail'
                        ? returnContext
                        : { returnTo: 'shift-detail', shiftId: shift.id },
                    ),
                  )
              : undefined
          }
          facts={facts}
          notes={shift.description}
          badge={<ShiftUrgencyBadge urgency={shift.urgency} />}
          contact={sourced ? shift : null}
          mapsDestination={mapsDestination}
        />
      </View>
    </FormScreen>
  );
}
