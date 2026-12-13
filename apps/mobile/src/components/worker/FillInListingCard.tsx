import {
  createApplication,
  getErrorMessage,
  getMissingWorkerProfileFields,
  isClinicSummaryGroup,
  isSourcedListing,
  recordShiftPostListingView,
  type LiveShiftPost,
} from '@chairside/api';
import { isMatchableSoftware } from '@chairside/core';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { Alert, LayoutAnimation, Platform, Text, UIManager, View } from 'react-native';

import { DetailRow, RowDivider } from '@/components/clinic/DetailCard';
import { OnboardingButton } from '@/components/onboarding/OnboardingButton';
import { ApplicationClinicMapsLink } from '@/components/worker/ApplicationClinicMapsLink';
import { CardDetailSection } from '@/components/ui/CardDetailSection';
import { ExpandableSurfaceCard } from '@/components/ui/ExpandableSurfaceCard';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import { FeaturedListingBadge } from '@/components/worker/FeaturedListingBadge';
import { SourcedListingContactActions } from '@/components/worker/SourcedListingContactActions';
import { useFeaturedListingTreatment } from '@/components/worker/featuredListingTreatment';
import { useAuth } from '@/contexts/AuthContext';
import { useTabAtmosphereAccent } from '@/contexts/TabAtmosphereContext';
import { useToast } from '@/contexts/ToastContext';
import { useWorkerProfile } from '@/contexts/WorkerProfileContext';
import { AnalyticsEvents } from '@/lib/analytics/events';
import { captureAnalyticsEvent } from '@/lib/analytics/posthog';
import { showConfirmActionSheet } from '@/lib/confirmActionSheet';
import {
  getWorkerClinicProfileRoute,
  WORKER_FINISH_PROFILE,
  WORKER_PENDING_FILLINS,
} from '@/lib/routing';
import {
  formatShiftPostDateLabel,
  formatShiftPostRoleTitle,
  HOURS_TO_BE_DISCUSSED_LABEL,
} from '@/lib/shiftPostDisplay';
import { formatTimeRangePreview } from '@/lib/time';
import {
  formatWorkerListingCardLocation,
  formatWorkerPostLocation,
  resolveWorkerPostLocationParts,
} from '@/lib/workerPostLocation';
import { getWorkerPostMapsDestination } from '@/lib/workerPostMaps';
import { fontBold, fontSemibold, useTheme, useThemedStyles, type GradientAccent } from '@/theme';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

type FillInListingCardProps = {
  shift: LiveShiftPost;
  distanceLabel?: string | null;
  isSaved?: boolean;
  onToggleSaved?: () => void;
  /** @deprecated Cards expand inline now; kept optional for legacy callers. */
  onPress?: () => void;
  /** Refresh parent list after the worker requests cover inline. */
  onRequested?: () => void;
  /** Clinic-side nearby browse is informational only (no Request button). */
  readOnly?: boolean;
  expanded?: boolean;
  onExpandChange?: (expanded: boolean) => void;
  accent?: GradientAccent;
  embedded?: boolean;
  /** Highlight when selected in a master–detail split. */
  selected?: boolean;
  /** Select this fill-in (split view) instead of expanding. */
  onSelect?: () => void;
};

/** Expandable open fill-in card — role at top, date + hours, details + Request inline. */
export function FillInListingCard({
  shift,
  distanceLabel,
  isSaved = false,
  onToggleSaved,
  onRequested,
  readOnly = false,
  expanded: controlledExpanded,
  onExpandChange,
  accent,
  embedded = false,
  selected = false,
  onSelect,
}: FillInListingCardProps) {
  const { colors } = useTheme();
  const { user, profile } = useAuth();
  const { workerProfile, isProfileComplete } = useWorkerProfile();
  const { showToast } = useToast();
  const tabAccent = useTabAtmosphereAccent();
  const resolvedAccent = accent ?? tabAccent ?? 'primary';
  const featuredTreatment = useFeaturedListingTreatment(resolvedAccent);
  const selectionMode = Boolean(onSelect);

  const [uncontrolledExpanded, setUncontrolledExpanded] = useState(false);
  const [isRequesting, setIsRequesting] = useState(false);
  const viewRecordedRef = useRef(false);

  const expanded = controlledExpanded ?? uncontrolledExpanded;
  const canRequest = !readOnly && profile?.role === 'worker';
  const sourced = isSourcedListing(shift);

  const roleTitle = formatShiftPostRoleTitle(shift.role_type);
  const dateLabel = formatShiftPostDateLabel(shift.shift_date);
  const hoursLabel = shift.hours_tbd
    ? HOURS_TO_BE_DISCUSSED_LABEL
    : (formatTimeRangePreview(shift.start_time, shift.end_time) ?? 'Hours TBD');
  const location = formatWorkerListingCardLocation(shift, distanceLabel);
  const { displayName, placeLabel } = resolveWorkerPostLocationParts(shift);
  const place = (shift.location ? formatWorkerPostLocation(shift) : null) || placeLabel || location;
  const pay = shift.compensation?.trim() || null;
  const clinicName = displayName || shift.clinic.clinic_name;
  const isGroup = isClinicSummaryGroup(shift.clinic);
  const software = (shift.clinic.software_used ?? [])
    .filter((item) => isMatchableSoftware(item))
    .join(' · ');
  const notes = shift.description?.trim() || null;
  const mapsDestination = getWorkerPostMapsDestination(shift);
  const isFeatured = shift.has_priority_listing;

  const styles = useThemedStyles(({ colors, spacing }) => ({
    header: {
      gap: spacing.sm,
      minWidth: 0,
    },
    dateHours: {
      gap: spacing.xs,
      minWidth: 0,
    },
    role: {
      fontSize: 12,
      lineHeight: 16,
      fontFamily: fontSemibold,
      fontWeight: '600' as const,
      letterSpacing: 0.4,
      textTransform: 'uppercase' as const,
      color: resolvedAccent === 'primary' ? colors.primary : colors.secondary,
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
    notes: {
      fontSize: 14,
      lineHeight: 21,
      color: colors.labelSecondary,
    },
    actions: {
      gap: spacing.sm,
    },
    secondaryRow: {
      flexDirection: 'row' as const,
      alignItems: 'center' as const,
      gap: spacing.sm,
    },
    secondaryButton: {
      flex: 1,
    },
  }));

  const toggleExpanded = () => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    const next = !expanded;
    if (controlledExpanded === undefined) {
      setUncontrolledExpanded(next);
    }
    onExpandChange?.(next);

    if (next && canRequest && user?.id && !viewRecordedRef.current) {
      viewRecordedRef.current = true;
      void recordShiftPostListingView(shift.id).catch(() => {
        // Reach tracking is best-effort — never block the card.
      });
    }
  };

  const handleRequestCover = () => {
    if (isRequesting) return;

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
            showToast(`Cover request sent to ${clinicName}.`, 'success');
            if (onRequested) {
              onRequested();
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
  };

  const headerContent = (
    <View style={styles.header}>
      <Text style={styles.role} numberOfLines={1}>
        {roleTitle}
      </Text>
      <View style={styles.dateHours}>
        <View style={styles.titleRow}>
          <Text style={styles.title} numberOfLines={1}>
            {dateLabel}
          </Text>
          {isFeatured ? <FeaturedListingBadge accent={resolvedAccent} size="sm" /> : null}
        </View>
        <Text style={styles.detailLine} numberOfLines={2}>
          {hoursLabel}
        </Text>
      </View>
      <Text style={styles.meta} numberOfLines={1}>
        <Text style={styles.metaName}>{isGroup ? `${clinicName} · Group` : clinicName}</Text>
        {location ? ` · ${location}` : ''}
      </Text>
    </View>
  );

  const detailRows: { label: string; value: string }[] = [
    { label: 'Clinic', value: isGroup ? `${clinicName} · Group` : clinicName },
    ...(place ? [{ label: 'Location', value: place }] : []),
    ...(pay ? [{ label: 'Compensation', value: pay }] : []),
    ...(software ? [{ label: 'Software', value: software }] : []),
  ];

  const showClinicProfileButton = canRequest && !sourced && Boolean(shift.clinic_id);
  const showSaveButton = canRequest && Boolean(onToggleSaved);
  const selectedCardStyle = selected ? { backgroundColor: colors.fillSubtle } : undefined;
  const featuredCardStyle = isFeatured ? featuredTreatment.cardStyle : undefined;

  // Split selection: compact selected row without expand chrome.
  if (selectionMode) {
    return (
      <SurfaceCard
        variant={embedded ? 'inner' : 'default'}
        padding="md"
        hoverStyle="subtle"
        onPress={onSelect}
        cardStyle={[featuredCardStyle, selectedCardStyle]}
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
      accent={resolvedAccent}
      cardStyle={featuredCardStyle}>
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

      {notes ? (
        <CardDetailSection title="Notes">
          <Text style={styles.notes}>{notes}</Text>
        </CardDetailSection>
      ) : null}

      {mapsDestination ? (
        <ApplicationClinicMapsLink destination={mapsDestination} label="Get directions" />
      ) : null}

      {canRequest ? (
        <View style={styles.actions}>
          {sourced ? (
            <SourcedListingContactActions contact={shift} sections="all" />
          ) : (
            <OnboardingButton
              label={isRequesting ? 'Requesting…' : 'Request to cover'}
              disabled={isRequesting}
              onPress={handleRequestCover}
            />
          )}
          {showClinicProfileButton || showSaveButton ? (
            <View style={styles.secondaryRow}>
              {showClinicProfileButton ? (
                <View style={styles.secondaryButton}>
                  <OnboardingButton
                    label="View clinic"
                    variant="secondary"
                    onPress={() =>
                      router.push(
                        getWorkerClinicProfileRoute(shift.clinic_id!, {
                          returnTo: 'shift-detail',
                          shiftId: shift.id,
                          locationId: shift.location_id,
                        }),
                      )
                    }
                  />
                </View>
              ) : null}
              {showSaveButton ? (
                <View style={styles.secondaryButton}>
                  <OnboardingButton
                    label={isSaved ? 'Saved' : 'Save'}
                    variant="ghost"
                    onPress={onToggleSaved}
                  />
                </View>
              ) : null}
            </View>
          ) : null}
        </View>
      ) : null}
    </ExpandableSurfaceCard>
  );
}
