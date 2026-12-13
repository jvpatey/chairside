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
import { canWorkerHideApplication, getRoleTypeLabel } from '@chairside/config';
import { isMatchableSoftware } from '@chairside/core';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Platform, ScrollView, StyleSheet, View } from 'react-native';

import { CancelFillInSheet } from '@/components/clinic/CancelFillInSheet';
import { AuthScreenHeader } from '@/components/onboarding/AuthScreenHeader';
import { OnboardingButton } from '@/components/onboarding/OnboardingButton';
import { EmptyState } from '@/components/ui/EmptyState';
import { FormScreen } from '@/components/ui/FormScreen';
import { PageLoadingDetail } from '@/components/ui/PageLoadingState';
import { ConfirmedContactSection } from '@/components/ui/ConfirmedContactSection';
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
import { isPastShiftDate, type FillInsTabMode } from '@/lib/fillInFilters';
import {
  getWorkerClinicProfileRoute,
  WORKER_PENDING_FILLINS,
  WORKER_FINISH_PROFILE,
} from '@/lib/routing';
import { formatShiftPostDateLabel } from '@/lib/shiftPostDisplay';
import { formatTimeRangePreview } from '@/lib/time';
import {
  formatWorkerPostLocation,
  resolveWorkerPostLocationParts,
} from '@/lib/workerPostLocation';
import { getWorkerPostMapsDestination } from '@/lib/workerPostMaps';
import { confirmHideWorkerApplication } from '@/lib/workerApplicationHide';
import { webScrollbarStyles } from '@/lib/webScrollbarStyles';
import { useThemedStyles } from '@/theme';

type ShiftApplicationView =
  | { kind: 'none' }
  | { kind: 'pending' }
  | { kind: 'confirmed' }
  | { kind: 'cancelled'; application: WorkerApplication }
  | { kind: 'closed' };

export type WorkerShiftDetailOutcome =
  | { type: 'moved'; shiftId: string; tab: FillInsTabMode }
  | { type: 'removed'; shiftId: string };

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

function resolvePaneEyebrow(
  view: ShiftApplicationView,
  shiftDate: string,
): string {
  if (view.kind === 'pending') return 'Your request';
  if (view.kind === 'confirmed') {
    return isPastShiftDate(shiftDate) ? 'Past fill-in' : 'Confirmed fill-in';
  }
  if (view.kind === 'cancelled' || view.kind === 'closed') return 'Past fill-in';
  return 'Open fill-in';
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
  const facts: CompanionFact[] = [];
  const software = (shift.clinic.software_used ?? [])
    .filter((item) => isMatchableSoftware(item))
    .join(' · ');
  if (software) facts.push({ label: 'Software', value: software });
  return facts;
}

type WorkerShiftDetailPanelProps = {
  shiftId: string;
  /** Embed in master/detail without full-page chrome. */
  embedded?: boolean;
  returnTo?: string;
  backLabel?: string;
  onBack?: () => void;
  onUpdated?: () => void;
  /** After request/withdraw/cancel/hide — keep selection aligned with the destination tab. */
  onOutcome?: (outcome: WorkerShiftDetailOutcome) => void;
  onLoadError?: () => void;
};

export function WorkerShiftDetailPanel({
  shiftId,
  embedded = false,
  returnTo,
  backLabel,
  onBack,
  onUpdated,
  onOutcome,
  onLoadError,
}: WorkerShiftDetailPanelProps) {
  const { user, profile } = useAuth();
  const { workerProfile, isProfileComplete } = useWorkerProfile();
  const { showToast } = useToast();
  const [shift, setShift] = useState<LiveShiftPost | null>(null);
  const [shiftApplication, setShiftApplication] = useState<WorkerApplication | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [isRequesting, setIsRequesting] = useState(false);
  const [isWithdrawing, setIsWithdrawing] = useState(false);
  const [cancelSheetVisible, setCancelSheetVisible] = useState(false);
  const [clinicContact, setClinicContact] = useState<ConfirmedFillInClinicContact | null>(null);
  const [isSaved, setIsSaved] = useState(false);
  const [isTogglingSaved, setIsTogglingSaved] = useState(false);

  const styles = useThemedStyles(({ colors, spacing }) => ({
    content: { gap: spacing.lg },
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
    embeddedPad: {
      paddingHorizontal: spacing.lg,
      paddingBottom: spacing.xl + spacing.md,
      gap: spacing.lg,
    },
    embeddedFooter: {
      flexShrink: 0,
      paddingHorizontal: spacing.lg,
      paddingTop: spacing.sm,
      paddingBottom: spacing.lg,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.separator,
      gap: spacing.sm,
    },
    embeddedEmpty: {
      flex: 1,
      minHeight: 0,
      justifyContent: 'center' as const,
      paddingHorizontal: spacing.lg,
    },
  }));

  const loadShift = useCallback(async () => {
    if (!shiftId) {
      setShift(null);
      setShiftApplication(null);
      setIsLoading(false);
      setLoadFailed(false);
      return;
    }

    setIsLoading(true);
    setLoadFailed(false);
    try {
      const [liveShift, application, saved] = user?.id
        ? await Promise.all([
            getLiveShiftPost(shiftId),
            getWorkerShiftApplication(user.id, shiftId),
            isShiftPostSaved(user.id, shiftId).catch(() => false),
          ])
        : [await getLiveShiftPost(shiftId), null, false];

      let nextShift: LiveShiftPost | null = liveShift;
      if (!nextShift && application) {
        const appliedShift = await getWorkerAppliedShiftPost(shiftId);
        nextShift = appliedShift ? { ...appliedShift, has_priority_listing: false } : null;
      }
      if (!nextShift) {
        setLoadFailed(true);
        if (!embedded) {
          Alert.alert('Shift not found', 'This fill-in may no longer be available.');
        }
        onLoadError?.();
        onBack?.();
        return;
      }
      const contact =
        application?.status === 'hired'
          ? await getConfirmedFillInClinicContact(application.id).catch(() => null)
          : null;
      setShift(nextShift);
      setShiftApplication(application);
      setClinicContact(contact);
      setIsSaved(Boolean(saved));

      if (user?.id && liveShift) {
        void recordShiftPostListingView(shiftId).catch(() => {});
      }
    } catch (error) {
      setLoadFailed(true);
      if (!embedded) {
        Alert.alert(
          'Could not load fill-in',
          error instanceof Error ? error.message : 'Please try again.',
        );
      }
      onLoadError?.();
      onBack?.();
    } finally {
      setIsLoading(false);
    }
  }, [embedded, onBack, onLoadError, shiftId, user?.id]);

  useRefreshOnFocus(loadShift);

  useEffect(() => {
    setShift(null);
    setShiftApplication(null);
    setClinicContact(null);
    setIsSaved(false);
    setLoadFailed(false);
    setCancelSheetVisible(false);
  }, [shiftId]);

  const handleToggleSaved = useCallback(async () => {
    if (!user?.id || !shift || isTogglingSaved) return;
    const nextSaved = !isSaved;
    setIsSaved(nextSaved);
    setIsTogglingSaved(true);
    try {
      if (nextSaved) await saveShiftPost(shift.id);
      else await unsaveShiftPost(shift.id);
      void Haptics.selectionAsync();
      onUpdated?.();
    } catch (error) {
      setIsSaved(!nextSaved);
      Alert.alert(
        'Could not update saved fill-in',
        error instanceof Error ? error.message : 'Please try again.',
      );
    } finally {
      setIsTogglingSaved(false);
    }
  }, [isSaved, isTogglingSaved, onUpdated, shift, user?.id]);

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
            void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
            showToast('Cover request sent.', 'success');
            if (embedded) {
              await loadShift();
              onOutcome?.({ type: 'moved', shiftId: shift.id, tab: 'pending' });
              onUpdated?.();
            } else {
              router.replace(WORKER_PENDING_FILLINS);
            }
          } catch (error) {
            Alert.alert('Request failed', getErrorMessage(error, 'Please try again.'));
          } finally {
            setIsRequesting(false);
          }
        })();
      },
    });
  }, [
    embedded,
    isProfileComplete,
    loadShift,
    onOutcome,
    onUpdated,
    shift,
    showToast,
    user?.id,
    workerProfile,
  ]);

  const handleWithdrawRequest = useCallback(() => {
    if (!shiftApplication || !shift) return;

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
            const nextTab: FillInsTabMode =
              shift.status === 'live' && !isPastShiftDate(shift.shift_date) ? 'open' : 'history';
            onOutcome?.({ type: 'moved', shiftId: shift.id, tab: nextTab });
            onUpdated?.();
          } catch (error) {
            Alert.alert('Could not withdraw request', getErrorMessage(error, 'Please try again.'));
          } finally {
            setIsWithdrawing(false);
          }
        })();
      },
    });
  }, [onOutcome, onUpdated, shift, shiftApplication, showToast]);

  const handleSubmitCancelShift = useCallback(
    async (message: string) => {
      if (!shiftApplication || !shift) return;
      setIsWithdrawing(true);
      try {
        await cancelConfirmedFillIn(shiftApplication.id, { message });
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        showToast('Your confirmed fill-in has been cancelled.', 'success');
        await loadShift();
        onOutcome?.({ type: 'moved', shiftId: shift.id, tab: 'history' });
        onUpdated?.();
      } catch (error) {
        Alert.alert('Could not cancel shift', getErrorMessage(error, 'Please try again.'));
      } finally {
        setIsWithdrawing(false);
      }
    },
    [loadShift, onOutcome, onUpdated, shift, shiftApplication, showToast],
  );

  const handleHideFromList = useCallback(() => {
    if (!shiftApplication || !shift) return;
    confirmHideWorkerApplication(shiftApplication, () => {
      onOutcome?.({ type: 'removed', shiftId: shift.id });
      onUpdated?.();
    });
  }, [onOutcome, onUpdated, shift, shiftApplication]);

  if (isLoading || !shift) {
    if (embedded) {
      return (
        <View style={styles.embeddedShell}>
          {isLoading ? (
            <View style={styles.embeddedPad}>
              <PageLoadingDetail />
            </View>
          ) : loadFailed ? (
            <View style={styles.embeddedEmpty}>
              <EmptyState
                embedded
                fill
                accent="primary"
                icon="alert-circle-outline"
                title="Fill-in unavailable"
                message="This fill-in may no longer be available."
              />
            </View>
          ) : null}
        </View>
      );
    }
    return (
      <FormScreen
        title="Fill-in"
        subtitle={isLoading ? undefined : 'Fill-in not found.'}
        backLabel={backLabel}
        onBack={onBack}>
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
  const dateTitle = formatShiftPostDateLabel(shift.shift_date);
  const confirmedAddress = resolveConfirmedShiftAddress(shift);
  const canHide =
    applicationView.kind === 'cancelled' || applicationView.kind === 'closed'
      ? Boolean(shiftApplication && canWorkerHideApplication(shiftApplication))
      : applicationView.kind === 'confirmed' && isPastShiftDate(shift.shift_date)
        ? Boolean(shiftApplication && canWorkerHideApplication(shiftApplication))
        : false;

  const canSave = Boolean(user?.id) && profile?.role === 'worker' && isShiftOpen;

  const primaryFooter = sourced ? (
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
      onPress={() => setCancelSheetVisible(true)}
    />
  ) : applicationView.kind === 'cancelled' && isShiftOpen ? (
    <OnboardingButton
      label={isRequesting ? 'Requesting…' : 'Request to cover again'}
      disabled={isRequesting}
      onPress={handleRequestCover}
    />
  ) : canHide ? (
    <OnboardingButton label="Remove from list" variant="ghost" onPress={handleHideFromList} />
  ) : null;

  const saveButton = canSave ? (
    <OnboardingButton
      label={isSaved ? 'Saved' : 'Save'}
      variant="ghost"
      disabled={isTogglingSaved}
      onPress={() => void handleToggleSaved()}
    />
  ) : null;

  const footerAction =
    primaryFooter || saveButton ? (
      <>
        {primaryFooter}
        {saveButton}
      </>
    ) : null;

  const clinicPress =
    !sourced && shift.clinic_id
      ? () =>
          router.push(
            getWorkerClinicProfileRoute(shift.clinic_id!, {
              returnTo: 'shift-detail',
              shiftId: shift.id,
              locationId: shift.location_id,
            }),
          )
      : undefined;

  const isConfirmed = applicationView.kind === 'confirmed';

  const companion = (
    <WorkerCompanionListingBody
      layout={embedded ? 'pane' : 'page'}
      title={dateTitle}
      subtitle={subtitle}
      pay={shift.compensation}
      clinicName={displayName}
      place={place}
      onClinicPress={clinicPress}
      facts={facts}
      notes={shift.description}
      badge={embedded ? undefined : <ShiftUrgencyBadge urgency={shift.urgency} />}
      contact={sourced && !embedded ? shift : null}
      mapsDestination={isConfirmed ? null : mapsDestination}
    />
  );

  const body = embedded ? (
    <>
      {isConfirmed ? (
        <ConfirmedContactSection
          message={
            isPastShiftDate(shift.shift_date)
              ? 'You covered this shift. Contact the clinic if you have any questions.'
              : 'You’re confirmed — contact the clinic directly if you have any questions.'
          }
          phone={clinicContact?.phone}
          email={clinicContact?.email}
          contactName={clinicContact?.contactName}
          address={confirmedAddress}
          mapsDestination={mapsDestination}
        />
      ) : applicationView.kind !== 'none' && shiftApplication ? (
        <FillInRequestStatusCard application={shiftApplication} />
      ) : null}
      {companion}
    </>
  ) : (
    <>
      {isConfirmed ? (
        <ConfirmedFillInContactCard
          clinicName={clinicContact?.clinicName || displayName}
          dateLabel={dateTitle}
          isPast={isPastShiftDate(shift.shift_date)}
          address={confirmedAddress}
          mapsDestination={mapsDestination}
          contact={clinicContact}
        />
      ) : applicationView.kind !== 'none' && shiftApplication ? (
        <FillInRequestStatusCard application={shiftApplication} />
      ) : null}
      {companion}
    </>
  );

  const cancelSheet = (
    <CancelFillInSheet
      visible={cancelSheetVisible}
      workerName={clinicContact?.clinicName || displayName}
      mode="worker_cancel"
      onClose={() => setCancelSheetVisible(false)}
      onSubmit={handleSubmitCancelShift}
    />
  );

  if (embedded) {
    return (
      <>
        <View style={styles.embeddedShell}>
          <View style={styles.embeddedHeader}>
            <AuthScreenHeader
              eyebrow={resolvePaneEyebrow(applicationView, shift.shift_date)}
              title={dateTitle}
              subtitle={subtitle || undefined}
              accent="primary"
              compact
            />
          </View>
          <ScrollView
            style={styles.embeddedScroll}
            contentContainerStyle={styles.embeddedPad}
            nestedScrollEnabled
            keyboardShouldPersistTaps="handled"
          >
            {body}
          </ScrollView>
          {footerAction ? <View style={styles.embeddedFooter}>{footerAction}</View> : null}
        </View>
        {cancelSheet}
      </>
    );
  }

  return (
    <>
      <FormScreen
        title="Fill-in"
        backLabel={backLabel}
        onBack={onBack}
        accent="primary"
        footer={footerAction}>
        <View style={styles.content}>{body}</View>
      </FormScreen>
      {cancelSheet}
    </>
  );
}
