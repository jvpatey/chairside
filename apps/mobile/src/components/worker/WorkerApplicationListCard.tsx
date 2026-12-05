import type { WorkerApplication } from '@chairside/api';
import { formatApplicationDate } from '@chairside/config';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { View } from 'react-native';

import { ApplicationCardBadge } from '@/components/ui/ApplicationCardBadge';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import { WorkerApplicationStatusLabel } from '@/components/matching/ApplicationStatusBadge';
import { ClinicPostHeader } from '@/components/worker/ClinicPostHeader';
import { WorkerConfirmedFillInCard } from '@/components/worker/WorkerConfirmedFillInCard';
import { WorkerShiftApplicationCard } from '@/components/worker/WorkerShiftApplicationCard';
import { useApplicationTabBadge } from '@/contexts/ApplicationTabBadgeContext';
import {
  getWorkerApplicationRoute,
  getWorkerShiftDetailRoute,
  type WorkerApplicationReturnTarget,
} from '@/lib/routing';
import {
  formatWorkerApplicationCardLocation,
  getWorkerApplicationCardDetail,
  getWorkerApplicationCardStatusLabel,
} from '@/lib/workerApplicationCardDetail';
import { getWorkerShiftApplicationCardDisplay } from '@/lib/workerShiftApplicationDisplay';
import { useTheme, useThemedStyles } from '@/theme';

type WorkerApplicationListCardProps = {
  application: WorkerApplication;
  returnTo?: WorkerApplicationReturnTarget;
  compact?: boolean;
  embedded?: boolean;
  selected?: boolean;
  onSelect?: (applicationId: string) => void;
  /** Refresh the list after an inline action (e.g. cancelling a confirmed fill-in). */
  onUpdated?: () => void;
};

export function WorkerApplicationListCard({
  application,
  returnTo = 'applications-tab',
  compact = false,
  embedded = false,
  selected = false,
  onSelect,
  onUpdated,
}: WorkerApplicationListCardProps) {
  const { colors } = useTheme();
  const { isApplicationHighlighted, markApplicationSeen } = useApplicationTabBadge();
  const isShift = application.post_type === 'shift';
  const appliedLabel = formatApplicationDate(application.created_at);

  const isConfirmedShift = isShift && application.status === 'hired';
  const isCancelledShift =
    isShift && application.status === 'rejected' && Boolean(application.status_closed_by);
  const hasApplicationUpdate = isApplicationHighlighted(application);
  const detailLine = getWorkerApplicationCardDetail(application, {
    isHighlighted: hasApplicationUpdate,
  });

  const styles = useThemedStyles(({ colors, spacing, typography }) => ({
    trailingRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'flex-end',
      gap: spacing.sm,
    },
    accessory: {
      alignItems: 'flex-end',
      gap: spacing.xs,
    },
    compactContent: {
      padding: spacing.md,
    },
  }));

  if (isConfirmedShift) {
    return (
      <WorkerConfirmedFillInCard
        application={application}
        embedded={embedded}
        onUpdated={onUpdated}
        selected={selected}
        onSelect={
          onSelect
            ? () => {
                if (hasApplicationUpdate) void markApplicationSeen(application.id);
                onSelect(application.id);
              }
            : undefined
        }
      />
    );
  }

  if (isShift) {
    return (
      <WorkerShiftApplicationCard
        application={application}
        embedded={embedded}
        onUpdated={onUpdated}
        selected={selected}
        onSelect={
          onSelect
            ? () => {
                if (hasApplicationUpdate) void markApplicationSeen(application.id);
                onSelect(application.id);
              }
            : undefined
        }
      />
    );
  }

  const location = formatWorkerApplicationCardLocation(application);
  const shiftDisplay = isShift ? getWorkerShiftApplicationCardDisplay(application) : null;
  const appliedOnLabel = isCancelledShift
    ? application.status_closed_by === 'clinic_deleted'
      ? 'Removed by clinic'
      : application.status_closed_by === 'clinic'
        ? 'Cancelled by clinic'
        : 'Cancelled'
      : appliedLabel
      ? `${isShift ? 'Requested' : 'Applied'} ${appliedLabel}`
      : null;

  const openDetail = () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (hasApplicationUpdate) {
      void markApplicationSeen(application.id);
    }
    if (application.post_type === 'shift' && application.shift_post_id) {
      // Fill-in requests open the fill-in page directly (no application-detail hop).
      router.push(
        getWorkerShiftDetailRoute(
          application.shift_post_id,
          returnTo === 'dashboard-fill-ins' || returnTo === 'dashboard-applications'
            ? 'dashboard-fill-ins'
            : 'fill-ins-tab',
        ),
      );
      return;
    }
    if (onSelect) {
      onSelect(application.id);
      return;
    }
    router.push(getWorkerApplicationRoute(application.id, returnTo));
  };

  const statusLabel = (
    <WorkerApplicationStatusLabel
      status={application.status}
      postType={application.post_type}
      statusNote={application.status_note}
      statusClosedBy={application.status_closed_by}
      shiftDate={application.shift_date}
      label={getWorkerApplicationCardStatusLabel(application, {
        isHighlighted: hasApplicationUpdate,
      })}
      showStatusPrefix
    />
  );

  return (
    <SurfaceCard
      variant={
        embedded
          ? 'inner'
          : isConfirmedShift
            ? 'success'
            : isCancelledShift
              ? 'default'
              : 'default'
      }
      padding={compact ? 'none' : 'md'}
      gap
      hoverStyle={compact ? 'subtle' : 'lift'}
      borderless={compact}
      contentStyle={compact ? styles.compactContent : undefined}
      cardStyle={
        selected ? { backgroundColor: colors.fillSubtle } : undefined
      }
      onPress={openDetail}
    >
      <ClinicPostHeader
        layout="split"
        headerOnly
        clinicName={application.clinic_name}
        logoStoragePath={application.clinic_logo_storage_path}
        title={shiftDisplay?.title ?? application.post_title}
        location={location}
        statusLabel={statusLabel}
        postedLabel={appliedOnLabel}
        detail={detailLine}
        avatarSize={compact ? 40 : 44}
        accessory={
          hasApplicationUpdate ? (
            <View style={styles.accessory}>
              <ApplicationCardBadge accent="tertiary" />
            </View>
          ) : undefined
        }
      />

      {!compact ? (
        <View style={styles.trailingRow}>
          <Ionicons name="chevron-forward" size={18} color={colors.labelTertiary} />
        </View>
      ) : null}
    </SurfaceCard>
  );
}
