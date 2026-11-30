import {
  cancelConfirmedFillIn,
  getConfirmedFillInClinicContact,
  type ConfirmedFillInClinicContact,
  type WorkerApplication,
} from '@chairside/api';
import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { Alert, LayoutAnimation, Text, View } from 'react-native';

import { WorkerApplicationStatusBadge } from '@/components/matching/ApplicationStatusBadge';
import { OnboardingButton } from '@/components/onboarding/OnboardingButton';
import { ConfirmedContactSection } from '@/components/ui/ConfirmedContactSection';
import { ExpandableSurfaceCard } from '@/components/ui/ExpandableSurfaceCard';
import { useApplicationTabBadge } from '@/contexts/ApplicationTabBadgeContext';
import { useToast } from '@/contexts/ToastContext';
import { showConfirmActionSheet } from '@/lib/confirmActionSheet';
import { isPastShiftDate } from '@/lib/fillInFilters';
import {
  formatShiftPostDateLabel,
  formatShiftPostRoleTitle,
  HOURS_TO_BE_DISCUSSED_LABEL,
} from '@/lib/shiftPostDisplay';
import { formatTimeRangePreview } from '@/lib/time';
import { fontBold, fontSemibold, useThemedStyles } from '@/theme';

type WorkerConfirmedFillInCardProps = {
  application: WorkerApplication;
  embedded?: boolean;
  onUpdated?: () => void;
};

/** Worker's confirmed fill-in as an expandable card: shift summary + direct clinic contact. */
export function WorkerConfirmedFillInCard({
  application,
  embedded = false,
  onUpdated,
}: WorkerConfirmedFillInCardProps) {
  const { showToast } = useToast();
  const { isApplicationHighlighted, markApplicationSeen } = useApplicationTabBadge();
  const [expanded, setExpanded] = useState(false);
  const [contact, setContact] = useState<ConfirmedFillInClinicContact | null>(null);
  const [contactLoaded, setContactLoaded] = useState(false);
  const [isCancelling, setIsCancelling] = useState(false);

  const isPast = isPastShiftDate(application.shift_date);
  const dateLabel = formatShiftPostDateLabel(application.shift_date);
  const hoursLabel = application.shift_start_time
    ? (formatTimeRangePreview(application.shift_start_time, application.shift_end_time) ??
      'Hours TBD')
    : HOURS_TO_BE_DISCUSSED_LABEL;
  const roleTitle = application.post_role_type
    ? formatShiftPostRoleTitle(application.post_role_type)
    : 'Fill-in';

  const address = application.clinic_address
    ? [application.clinic_address, application.clinic_city, application.clinic_province]
        .filter(Boolean)
        .join(', ')
    : null;

  const styles = useThemedStyles(({ colors, spacing }) => ({
    header: { gap: spacing.xs, minWidth: 0 },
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
    detailLine: { fontSize: 15, lineHeight: 20, color: colors.labelPrimary },
    role: {
      fontSize: 12,
      lineHeight: 16,
      fontFamily: fontSemibold,
      fontWeight: '600' as const,
      letterSpacing: 0.4,
      textTransform: 'uppercase' as const,
      color: colors.primary,
    },
    meta: { fontSize: 13, lineHeight: 18, color: colors.labelSecondary },
    metaName: { fontFamily: fontSemibold, fontWeight: '600' as const, color: colors.labelPrimary },
    actions: { gap: spacing.sm },
  }));

  const loadContact = async () => {
    try {
      setContact(await getConfirmedFillInClinicContact(application.id));
    } catch {
      setContact(null);
    } finally {
      setContactLoaded(true);
    }
  };

  const toggleExpanded = () => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    const next = !expanded;
    setExpanded(next);
    if (next) {
      if (isApplicationHighlighted(application)) void markApplicationSeen(application.id);
      if (!contactLoaded) void loadContact();
    }
  };

  const handleCancelShift = () => {
    if (isCancelling) return;
    showConfirmActionSheet({
      title: 'Cancel confirmed shift?',
      message:
        'This cancels your confirmed fill-in. The clinic will be notified and the shift may reopen for other candidates.',
      confirmLabel: 'Cancel shift',
      destructive: true,
      onConfirm: async () => {
        setIsCancelling(true);
        try {
          await cancelConfirmedFillIn(application.id);
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          showToast('Your confirmed fill-in has been cancelled.', 'success');
          onUpdated?.();
        } catch (error) {
          Alert.alert(
            'Could not cancel shift',
            error instanceof Error ? error.message : 'Please try again.',
          );
        } finally {
          setIsCancelling(false);
        }
      },
    });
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
        <WorkerApplicationStatusBadge
          status={application.status}
          postType="shift"
          shiftDate={application.shift_date}
        />
      </View>
      <Text style={styles.detailLine} numberOfLines={2}>
        {hoursLabel}
      </Text>
      <Text style={styles.meta} numberOfLines={1}>
        At <Text style={styles.metaName}>{application.clinic_name}</Text>
      </Text>
    </View>
  );

  return (
    <ExpandableSurfaceCard
      header={header}
      expanded={expanded}
      onToggleExpand={toggleExpanded}
      variant={embedded ? 'inner' : 'default'}
      accent="primary">
      <ConfirmedContactSection
        message={
          isPast
            ? 'Contact the clinic directly if you have any questions.'
            : 'You’re confirmed — contact the clinic directly if you have any questions.'
        }
        phone={contact?.phone}
        email={contact?.email}
        contactName={contact?.contactName}
        address={address}
        isLoading={!contactLoaded}
      />
      <View style={styles.actions}>
        {!isPast ? (
          <OnboardingButton
            label={isCancelling ? 'Cancelling…' : 'Cancel shift'}
            variant="destructive"
            disabled={isCancelling}
            onPress={handleCancelShift}
          />
        ) : null}
      </View>
    </ExpandableSurfaceCard>
  );
}
