import {
  deleteApplication,
  FILL_IN_PENDING_STATUSES,
  getErrorMessage,
  type WorkerApplication,
} from '@chairside/api';
import { canWorkerHideApplication } from '@chairside/config';
import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { Alert, LayoutAnimation, Platform, Text, UIManager, View } from 'react-native';

import { DetailRow, RowDivider } from '@/components/clinic/DetailCard';
import { WorkerApplicationStatusBadge } from '@/components/matching/ApplicationStatusBadge';
import { OnboardingButton } from '@/components/onboarding/OnboardingButton';
import { CardDetailSection } from '@/components/ui/CardDetailSection';
import { ExpandableSurfaceCard } from '@/components/ui/ExpandableSurfaceCard';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import { FillInRequestStatusCard } from '@/components/worker/FillInRequestStatusCard';
import { useApplicationTabBadge } from '@/contexts/ApplicationTabBadgeContext';
import { useToast } from '@/contexts/ToastContext';
import { showConfirmActionSheet } from '@/lib/confirmActionSheet';
import {
  formatShiftPostDateLabel,
  formatShiftPostRoleTitle,
  HOURS_TO_BE_DISCUSSED_LABEL,
} from '@/lib/shiftPostDisplay';
import { formatTimeRangePreview } from '@/lib/time';
import { formatWorkerApplicationCardLocation } from '@/lib/workerApplicationCardDetail';
import { confirmHideWorkerApplication } from '@/lib/workerApplicationHide';
import { fontBold, fontSemibold, useTheme, useThemedStyles } from '@/theme';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

type WorkerShiftApplicationCardProps = {
  application: WorkerApplication;
  embedded?: boolean;
  onUpdated?: () => void;
  selected?: boolean;
  onSelect?: () => void;
};

/** Expandable card for pending, cancelled, declined, or expired candidate fill-in requests. */
export function WorkerShiftApplicationCard({
  application,
  embedded = false,
  onUpdated,
  selected = false,
  onSelect,
}: WorkerShiftApplicationCardProps) {
  const { colors } = useTheme();
  const { showToast } = useToast();
  const { isApplicationHighlighted, markApplicationSeen } = useApplicationTabBadge();
  const [expanded, setExpanded] = useState(false);
  const [isWithdrawing, setIsWithdrawing] = useState(false);
  const selectionMode = Boolean(onSelect);

  const isPending = FILL_IN_PENDING_STATUSES.includes(application.status);
  const dateLabel = formatShiftPostDateLabel(application.shift_date);
  const hoursLabel = application.shift_start_time
    ? (formatTimeRangePreview(application.shift_start_time, application.shift_end_time) ??
      'Hours TBD')
    : HOURS_TO_BE_DISCUSSED_LABEL;
  const roleTitle = application.post_role_type
    ? formatShiftPostRoleTitle(application.post_role_type)
    : 'Fill-in';
  const location = formatWorkerApplicationCardLocation(application);

  const styles = useThemedStyles(({ colors, spacing }) => ({
    header: { gap: spacing.xs, minWidth: 0 },
    role: {
      fontSize: 12,
      lineHeight: 16,
      fontFamily: fontSemibold,
      fontWeight: '600' as const,
      letterSpacing: 0.4,
      textTransform: 'uppercase' as const,
      color: colors.primary,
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
    detailLine: { fontSize: 15, lineHeight: 20, color: colors.labelPrimary },
    meta: { fontSize: 13, lineHeight: 18, color: colors.labelSecondary },
    metaName: { fontFamily: fontSemibold, fontWeight: '600' as const, color: colors.labelPrimary },
    detailsCard: { gap: spacing.sm },
    actions: { gap: spacing.sm },
  }));

  const toggleExpanded = () => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    const next = !expanded;
    setExpanded(next);
    if (next && isApplicationHighlighted(application)) {
      void markApplicationSeen(application.id);
    }
  };

  const handleWithdrawRequest = () => {
    if (isWithdrawing) return;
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
            await deleteApplication(application.worker_id, application.id);
            void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
            showToast('Your cover request has been removed.', 'success');
            onUpdated?.();
          } catch (error) {
            Alert.alert('Could not withdraw request', getErrorMessage(error, 'Please try again.'));
          } finally {
            setIsWithdrawing(false);
          }
        })();
      },
    });
  };

  const headerContent = (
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
          statusNote={application.status_note}
          statusClosedBy={application.status_closed_by}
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

  const detailRows: { label: string; value: string }[] = [
    { label: 'Clinic', value: application.clinic_name },
    ...(location ? [{ label: 'Location', value: location }] : []),
    { label: 'Schedule', value: `${dateLabel} · ${hoursLabel}` },
  ];

  if (selectionMode) {
    return (
      <SurfaceCard
        variant={embedded ? 'inner' : 'default'}
        padding="md"
        hoverStyle="subtle"
        onPress={onSelect}
        cardStyle={selected ? { backgroundColor: colors.fillSubtle } : undefined}
      >
        {headerContent}
      </SurfaceCard>
    );
  }

  return (
    <ExpandableSurfaceCard
      header={headerContent}
      expanded={expanded}
      onToggleExpand={toggleExpanded}
      variant={embedded ? 'inner' : 'default'}
      accent="primary">
      <FillInRequestStatusCard application={application} />
      <CardDetailSection title="Shift details">
        <View style={styles.detailsCard}>
          {detailRows.map((row, index) => (
            <View key={row.label} style={styles.detailsCard}>
              {index > 0 ? <RowDivider /> : null}
              <DetailRow label={row.label} value={row.value} />
            </View>
          ))}
        </View>
      </CardDetailSection>
      {isPending ? (
        <View style={styles.actions}>
          <OnboardingButton
            label={isWithdrawing ? 'Withdrawing…' : 'Withdraw request'}
            variant="secondary"
            disabled={isWithdrawing}
            onPress={handleWithdrawRequest}
          />
        </View>
      ) : canWorkerHideApplication(application) ? (
        <View style={styles.actions}>
          <OnboardingButton
            label="Remove from list"
            variant="ghost"
            onPress={() =>
              confirmHideWorkerApplication(application, () => {
                onUpdated?.();
              })
            }
          />
        </View>
      ) : null}
    </ExpandableSurfaceCard>
  );
}
