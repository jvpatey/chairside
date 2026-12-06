import {
  cancelConfirmedFillIn,
  deleteConfirmedFillIn,
  getConfirmedFillInWorkerContact,
  hideClinicApplication,
  type ConfirmedFillInWorkerContact,
} from '@chairside/api';
import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import {
  Alert,
  LayoutAnimation,
  Platform,
  Text,
  UIManager,
  View,
} from 'react-native';

import { CancelFillInSheet } from '@/components/clinic/CancelFillInSheet';
import { DetailRow, RowDivider } from '@/components/clinic/DetailCard';
import { ClinicApplicationStatusBadge } from '@/components/matching/ApplicationStatusBadge';
import { OnboardingButton } from '@/components/onboarding/OnboardingButton';
import { CardDetailSection } from '@/components/ui/CardDetailSection';
import { ConfirmedContactSection } from '@/components/ui/ConfirmedContactSection';
import { ExpandableSurfaceCard } from '@/components/ui/ExpandableSurfaceCard';
import { SwipeToClearRow } from '@/components/ui/SwipeToClearRow';
import { showConfirmActionSheet } from '@/lib/confirmActionSheet';
import {
  formatShiftPostDateLabel,
  formatShiftPostMeta,
  formatShiftPostRoleTitle,
  formatShiftPostTimeDetail,
  HOURS_TO_BE_DISCUSSED_LABEL,
} from '@/lib/shiftPostDisplay';
import { formatConfirmedFillInStatusLabel, formatFilledInTitle } from '@/lib/fillInHistoryDisplay';
import { isPastShiftDate } from '@/lib/fillInFilters';
import { formatTimeRangePreview } from '@/lib/time';
import { cardShellRadii } from '@/components/ui/cardLayout';
import { fontBold, fontSemibold, useThemedStyles } from '@/theme';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

type ConfirmedFillInCardProps = {
  clinicId: string;
  workerName: string;
  shiftDate: string;
  startTime: string | null;
  endTime: string | null;
  roleType?: string | null;
  hoursTbd?: boolean;
  applicationId: string;
  shiftPostId: string;
  expanded?: boolean;
  onExpandChange?: (expanded: boolean) => void;
  onUpdated?: () => void;
  embedded?: boolean;
};

export function ConfirmedFillInCard({
  clinicId,
  workerName,
  shiftDate,
  startTime,
  endTime,
  roleType,
  hoursTbd = false,
  applicationId,
  shiftPostId,
  expanded = false,
  onExpandChange,
  onUpdated,
  embedded = false,
}: ConfirmedFillInCardProps) {
  const [cancelSheetVisible, setCancelSheetVisible] = useState(false);
  const [deleteSheetVisible, setDeleteSheetVisible] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState<'cancel' | 'delete' | 'clear' | null>(null);
  const [workerContact, setWorkerContact] = useState<ConfirmedFillInWorkerContact | null>(null);
  const [contactLoaded, setContactLoaded] = useState(false);

  useEffect(() => {
    if (!expanded || contactLoaded) return;
    let cancelled = false;
    void getConfirmedFillInWorkerContact(applicationId)
      .catch(() => null)
      .then((contact) => {
        if (cancelled) return;
        setWorkerContact(contact);
        setContactLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [applicationId, contactLoaded, expanded]);

  const firstName = workerName.trim().split(/\s+/)[0] || 'the candidate';
  const roleTitle = roleType ? formatShiftPostRoleTitle(roleType) : 'Fill-in';
  const dateLabel = formatShiftPostDateLabel(shiftDate);
  const hoursLabel = hoursTbd
    ? HOURS_TO_BE_DISCUSSED_LABEL
    : (formatTimeRangePreview(startTime, endTime) ?? 'Hours TBD');
  const isPastFillIn = isPastShiftDate(shiftDate);
  const statusLabel = formatConfirmedFillInStatusLabel(isPastFillIn);
  const shiftTimes = {
    shift_date: shiftDate,
    start_time: startTime ?? '',
    end_time: endTime ?? '',
  };
  const shiftMeta = formatShiftPostMeta(shiftTimes);
  const scheduleDetail = formatShiftPostTimeDetail(shiftTimes);

  const styles = useThemedStyles(({ colors, spacing }) => ({
    header: {
      gap: spacing.xs,
      minWidth: 0,
    },
    titleRow: {
      flexDirection: 'row' as const,
      alignItems: 'center' as const,
      justifyContent: 'space-between' as const,
      gap: spacing.sm,
    },
    title: {
      flex: 1,
      minWidth: 0,
      fontSize: 17,
      lineHeight: 22,
      fontFamily: fontBold,
      fontWeight: '700' as const,
      letterSpacing: -0.3,
      color: colors.labelPrimary,
    },
    detailLine: {
      fontSize: 15,
      lineHeight: 20,
      color: colors.labelPrimary,
    },
    role: {
      fontSize: 12,
      lineHeight: 16,
      fontFamily: fontSemibold,
      fontWeight: '600' as const,
      letterSpacing: 0.4,
      textTransform: 'uppercase' as const,
      color: colors.secondary,
    },
    meta: {
      fontSize: 13,
      lineHeight: 18,
      color: colors.labelSecondary,
    },
    metaName: {
      fontFamily: fontSemibold,
      fontWeight: '600' as const,
      color: colors.labelPrimary,
    },
    detailsCard: {
      gap: spacing.sm,
    },
    actions: {
      gap: spacing.sm,
    },
  }));

  const toggleExpanded = () => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    onExpandChange?.(!expanded);
  };

  const handleSubmitCancel = async (message: string) => {
    setIsSubmitting('cancel');
    try {
      await cancelConfirmedFillIn(applicationId, { message });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      onUpdated?.();
    } finally {
      setIsSubmitting(null);
    }
  };

  const handleSubmitDelete = async (message: string) => {
    setIsSubmitting('delete');
    try {
      await deleteConfirmedFillIn(applicationId, { message });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      onUpdated?.();
    } finally {
      setIsSubmitting(null);
    }
  };

  const handleClear = () => {
    if (isSubmitting) return;
    showConfirmActionSheet({
      title: 'Clear from list?',
      message:
        'This removes it from your confirmed list. The fill-in stays confirmed and nobody is notified.',
      confirmLabel: 'Clear',
      onConfirm: async () => {
        setIsSubmitting('clear');
        try {
          await hideClinicApplication(clinicId, applicationId);
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          onUpdated?.();
        } catch (error) {
          Alert.alert(
            'Could not clear',
            error instanceof Error ? error.message : 'Please try again.',
          );
        } finally {
          setIsSubmitting(null);
        }
      },
    });
  };

  /** Swipe is a deliberate gesture, so it clears without a second confirmation. */
  const handleSwipeClear = async () => {
    if (isSubmitting) return false;
    setIsSubmitting('clear');
    try {
      await hideClinicApplication(clinicId, applicationId);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      onUpdated?.();
      return true;
    } catch (error) {
      Alert.alert('Could not clear', error instanceof Error ? error.message : 'Please try again.');
      return false;
    } finally {
      setIsSubmitting(null);
    }
  };

  const handleDeleteFillIn = () => {
    if (isSubmitting) return;
    setDeleteSheetVisible(true);
  };

  const header = (
    <View style={styles.header}>
      <Text style={styles.role} numberOfLines={1}>
        {roleTitle}
      </Text>
      <View style={styles.titleRow}>
        <Text style={styles.title} numberOfLines={1}>
          {dateLabel}
        </Text>
        <ClinicApplicationStatusBadge status="hired" postType="shift" shiftDate={shiftDate} />
      </View>
      <Text style={styles.detailLine} numberOfLines={2}>
        {hoursLabel}
      </Text>
      <Text style={styles.meta} numberOfLines={1}>
        {isPastFillIn ? (
          formatFilledInTitle(workerName, 'clinic')
        ) : (
          <>
            With <Text style={styles.metaName}>{workerName}</Text>
          </>
        )}
      </Text>
    </View>
  );

  return (
    <>
      <SwipeToClearRow
        label="Clear"
        disabled={isSubmitting != null}
        borderRadius={embedded ? cardShellRadii.inner : undefined}
        onClear={handleSwipeClear}>
      <ExpandableSurfaceCard
        header={header}
        expanded={expanded}
        onToggleExpand={toggleExpanded}
        variant={embedded ? 'inner' : 'default'}
        accent="secondary">
        <ConfirmedContactSection
          message={`If you need to reach ${firstName}, contact them directly.`}
          phone={workerContact?.phone}
          email={workerContact?.email}
          isLoading={!contactLoaded}
        />
        <CardDetailSection title="Shift details">
          <View style={styles.detailsCard}>
            <DetailRow label="Name" value={workerName} />
            <RowDivider />
            <DetailRow label="Role" value={roleTitle} />
            <RowDivider />
            <DetailRow label="Schedule" value={scheduleDetail ?? shiftMeta} />
            <RowDivider />
            <DetailRow label="Status" value={statusLabel} />
          </View>
        </CardDetailSection>
        <View style={styles.actions}>
          <OnboardingButton
            label={isSubmitting === 'cancel' ? 'Cancelling…' : 'Cancel fill-in'}
            variant="secondary"
            disabled={isSubmitting != null}
            onPress={() => setCancelSheetVisible(true)}
          />
          <OnboardingButton
            label={isSubmitting === 'delete' ? 'Deleting…' : 'Delete fill-in'}
            variant="destructive"
            disabled={isSubmitting != null}
            onPress={handleDeleteFillIn}
          />
          <OnboardingButton
            label={isSubmitting === 'clear' ? 'Clearing…' : 'Clear from list'}
            variant="ghost"
            disabled={isSubmitting != null}
            onPress={handleClear}
          />
        </View>
      </ExpandableSurfaceCard>
      </SwipeToClearRow>

      <CancelFillInSheet
        visible={cancelSheetVisible}
        workerName={workerName}
        onClose={() => setCancelSheetVisible(false)}
        onSubmit={handleSubmitCancel}
      />
      <CancelFillInSheet
        visible={deleteSheetVisible}
        workerName={workerName}
        mode="delete"
        onClose={() => setDeleteSheetVisible(false)}
        onSubmit={handleSubmitDelete}
      />
    </>
  );
}
