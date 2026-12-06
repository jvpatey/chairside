import {
  confirmFillInApplicant,
  getApplicantDisplayName,
  updateApplicationStatus,
  type ClinicApplication,
  type FillInCoverRequest,
} from '@chairside/api';
import {
  DELETED_CANDIDATE_STATUS_DESCRIPTION,
  formatApplicationEducation,
  formatRoleTypesLabel,
  getRoleTypeLabel,
  getSpecialtyLabel,
  hasClinicWorkerCrmContent,
  resolveWorkerRoleTypes,
} from '@chairside/config';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState } from 'react';
import { Alert, Text, View } from 'react-native';

import { ApplicantPostHeader } from '@/components/clinic/ApplicantPostHeader';
import { ClinicWorkerCrmBadges } from '@/components/clinic/ClinicWorkerCrmSheet';
import { ClinicApplicationStatusBadge } from '@/components/matching/ApplicationStatusBadge';
import { OnboardingButton } from '@/components/onboarding/OnboardingButton';
import { ApplicationCardBadge } from '@/components/ui/ApplicationCardBadge';
import type { HiringCelebrationPayload } from '@/lib/hiringCelebrationCopy';
import { useApplicationTabBadge } from '@/contexts/ApplicationTabBadgeContext';
import { useFillInPending } from '@/contexts/FillInPendingContext';
import { showConfirmActionSheet } from '@/lib/confirmActionSheet';
import type { ClinicApplicationReturnTarget, FillInReturnTarget } from '@/lib/routing';
import { formatShiftPostMeta } from '@/lib/shiftPostDisplay';
import { useTheme, useThemedStyles, type GradientAccent } from '@/theme';

type FillInApplicantApplication = ClinicApplication | FillInCoverRequest;

type FillInApplicantCardProps = {
  application: FillInApplicantApplication;
  clinicId: string;
  returnTo?: ClinicApplicationReturnTarget | FillInReturnTarget;
  onUpdated?: () => void;
  onConfirmed?: (payload: HiringCelebrationPayload) => void;
  accent?: GradientAccent;
  /**
   * When true, omit shift date/role from the subtitle — the parent already
   * shows which fill-in this request belongs to (master–detail / per-shift).
   */
  shiftScoped?: boolean;
};

function isPending(application: FillInApplicantApplication): boolean {
  return [
    'applied',
    'reviewed',
    'in_progress',
    'interview_offered',
    'interview_scheduled',
  ].includes(application.status);
}

function getShiftMeta(application: FillInApplicantApplication): string {
  if (application.shift_date) {
    return formatShiftPostMeta({
      shift_date: application.shift_date,
      start_time: application.shift_start_time ?? '',
      end_time: application.shift_end_time ?? '',
    });
  }
  return application.post_title;
}

type ApplicantInfoRow = { key: string; icon: keyof typeof Ionicons.glyphMap; text: string };

/** Quick-read applicant facts — only what the applicant actually provided. */
function getApplicantInfoRows(application: FillInApplicantApplication): ApplicantInfoRow[] {
  const rows: ApplicantInfoRow[] = [];

  const roles = formatRoleTypesLabel(resolveWorkerRoleTypes(application));
  const experience =
    application.years_of_experience != null
      ? `${application.years_of_experience} ${
          application.years_of_experience === 1 ? 'year' : 'years'
        } experience`
      : null;
  const profile = [roles, experience].filter(Boolean).join(' \u00B7 ');
  if (profile) rows.push({ key: 'profile', icon: 'ribbon-outline', text: profile });

  const location = application.worker_address?.trim();
  if (location) rows.push({ key: 'location', icon: 'location-outline', text: location });

  const education = formatApplicationEducation(application.education);
  if (education) rows.push({ key: 'education', icon: 'school-outline', text: education });

  const software = (application.software_used ?? []).join(', ');
  if (software) rows.push({ key: 'software', icon: 'desktop-outline', text: software });

  const specialties = (application.practice_types ?? []).map(getSpecialtyLabel).join(', ');
  if (specialties) rows.push({ key: 'specialties', icon: 'medkit-outline', text: specialties });

  return rows;
}

export function FillInApplicantCard({
  application,
  clinicId,
  returnTo = 'fill-ins-tab',
  onUpdated,
  onConfirmed,
  accent = 'secondary',
  shiftScoped = false,
}: FillInApplicantCardProps) {
  const { colors } = useTheme();
  const { refreshPending, isCoverRequestHighlighted, getCoverRequestHighlightLabel } =
    useFillInPending();
  const { markApplicationSeen } = useApplicationTabBadge();
  const submittingActionRef = useRef<'accept' | 'decline' | null>(null);
  const [submittingAction, setSubmittingAction] = useState<'accept' | 'decline' | null>(null);
  const workerName = getApplicantDisplayName(application);
  const workerDeleted = application.worker_account_deleted;
  const pending = isPending(application) && !workerDeleted;
  const isSubmitting = submittingAction != null;
  const hasNewCoverRequest = isCoverRequestHighlighted(application);
  const newCoverRequestLabel = getCoverRequestHighlightLabel(application);
  const crmRecord = 'clinic_crm' in application ? application.clinic_crm : null;
  const showNewBadge = hasNewCoverRequest;
  const showStatusBadge = !(hasNewCoverRequest && application.status === 'applied');

  useEffect(() => {
    if (hasNewCoverRequest) {
      void markApplicationSeen(application.id);
    }
  }, [application.id, hasNewCoverRequest, markApplicationSeen]);

  const infoRows = workerDeleted ? [] : getApplicantInfoRows(application);

  const styles = useThemedStyles(({ colors, spacing }) => ({
    card: {
      backgroundColor: colors.surface,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: colors.separator,
      padding: spacing.md,
      gap: spacing.sm,
    },
    preview: {
      fontSize: 14,
      lineHeight: 20,
      fontStyle: 'italic',
      color: colors.labelSecondary,
      paddingLeft: 56,
    },
    info: {
      gap: spacing.xs,
      paddingLeft: 56,
    },
    infoRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.xs + 2,
    },
    infoIcon: { marginTop: 2 },
    infoText: {
      flex: 1,
      minWidth: 0,
      fontSize: 14,
      lineHeight: 20,
      color: colors.labelSecondary,
    },
    actions: { gap: spacing.sm },
    row: {
      flexDirection: 'row',
      gap: spacing.sm,
    },
    action: { flex: 1, minWidth: 0 },
    deletedBanner: {
      backgroundColor: colors.backgroundGrouped,
      borderRadius: 10,
      paddingHorizontal: spacing.sm,
      paddingVertical: spacing.xs,
    },
    deletedText: {
      fontSize: 14,
      lineHeight: 20,
      color: colors.labelSecondary,
    },
  }));

  const handleAccept = () => {
    if (submittingActionRef.current != null || isSubmitting) return;
    showConfirmActionSheet({
      title: 'Accept cover request?',
      message: `Confirm ${workerName} for this fill-in? Other pending requests will be declined and the shift will be marked filled.`,
      confirmLabel: 'Accept',
      onConfirm: async () => {
        if (submittingActionRef.current != null) return;
        submittingActionRef.current = 'accept';
        setSubmittingAction('accept');
        try {
          const confirmed = await confirmFillInApplicant(clinicId, application.id);
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          await refreshPending();
          onConfirmed?.({
            applicationId: application.id,
            postType: 'shift',
            audience: 'clinic',
            counterpartName: workerName,
            postTitle: getRoleTypeLabel(application.post_role_type),
            shiftDateLabel: getShiftMeta(application),
            applicationUpdatedAt: confirmed.updated_at,
          });
          onUpdated?.();
        } catch (error) {
          Alert.alert(
            'Could not accept',
            error instanceof Error ? error.message : 'Please try again.',
          );
        } finally {
          submittingActionRef.current = null;
          setSubmittingAction(null);
        }
      },
    });
  };

  const handleDecline = () => {
    if (submittingActionRef.current != null || isSubmitting) return;
    showConfirmActionSheet({
      title: 'Decline cover request?',
      message: `Decline ${workerName} for this fill-in?`,
      confirmLabel: 'Decline',
      destructive: true,
      onConfirm: async () => {
        if (submittingActionRef.current != null) return;
        submittingActionRef.current = 'decline';
        setSubmittingAction('decline');
        try {
          await updateApplicationStatus(application.id, 'rejected');
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          await refreshPending();
          onUpdated?.();
        } catch (error) {
          Alert.alert(
            'Could not decline',
            error instanceof Error ? error.message : 'Please try again.',
          );
        } finally {
          submittingActionRef.current = null;
          setSubmittingAction(null);
        }
      },
    });
  };

  return (
    <View style={styles.card}>
      <ApplicantPostHeader
        displayName={workerName}
        photoStoragePath={workerDeleted ? null : application.worker_photo_storage_path}
        title={getRoleTypeLabel(application.post_role_type)}
        detail={
          shiftScoped
            ? newCoverRequestLabel || null
            : [getShiftMeta(application), newCoverRequestLabel].filter(Boolean).join(' \u00B7 ')
        }
        avatarSize={44}
        accessory={
          <View style={{ alignItems: 'flex-end', gap: 8 }}>
            {showNewBadge ? <ApplicationCardBadge label={newCoverRequestLabel ?? 'New'} /> : null}
            {showStatusBadge ? (
              <ClinicApplicationStatusBadge
                status={application.status}
                postType="shift"
                statusClosedBy={application.status_closed_by}
                shiftDate={application.shift_date}
              />
            ) : null}
          </View>
        }
        footer={
          hasClinicWorkerCrmContent(crmRecord) ? (
            <ClinicWorkerCrmBadges record={crmRecord} compact />
          ) : null
        }
      />

      {infoRows.length > 0 ? (
        <View style={styles.info}>
          {infoRows.map((row) => (
            <View key={row.key} style={styles.infoRow}>
              <Ionicons
                name={row.icon}
                size={15}
                color={colors.labelTertiary}
                style={styles.infoIcon}
              />
              <Text style={styles.infoText}>{row.text}</Text>
            </View>
          ))}
        </View>
      ) : null}

      {application.cover_message?.trim() ? (
        <Text style={styles.preview}>{`\u201C${application.cover_message.trim()}\u201D`}</Text>
      ) : null}

      {workerDeleted ? (
        <View style={styles.deletedBanner}>
          <Text style={styles.deletedText}>{DELETED_CANDIDATE_STATUS_DESCRIPTION}</Text>
        </View>
      ) : null}

      {pending ? (
        <View style={styles.row}>
          <OnboardingButton
            style={styles.action}
            label={submittingAction === 'decline' ? 'Declining...' : 'Decline'}
            variant="destructive"
            disabled={isSubmitting}
            onPress={handleDecline}
          />
          <OnboardingButton
            style={styles.action}
            label={submittingAction === 'accept' ? 'Accepting...' : 'Accept'}
            accent={accent}
            disabled={isSubmitting}
            onPress={handleAccept}
          />
        </View>
      ) : null}
    </View>
  );
}
