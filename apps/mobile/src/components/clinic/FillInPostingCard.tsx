import type { ShiftPost } from '@chairside/api';
import { router } from 'expo-router';
import { LayoutAnimation, Platform, Pressable, Text, UIManager, View } from 'react-native';

import { ShiftPostDetailView } from '@/components/clinic/ShiftPostDetailView';
import { ShiftPostManageMenu } from '@/components/clinic/ShiftPostManageMenu';
import { ShiftPostStatusBadge } from '@/components/clinic/ShiftPostStatusBadge';
import { OnboardingButton } from '@/components/onboarding/OnboardingButton';
import { CountBadge, formatRequestCountLabel } from '@/components/ui/CountBadge';
import { BadgeRow } from '@/components/ui/BadgeRow';
import { ExpandableSurfaceCard } from '@/components/ui/ExpandableSurfaceCard';
import { FeaturedListingBadge } from '@/components/worker/FeaturedListingBadge';
import { useFeaturedListingTreatment } from '@/components/worker/featuredListingTreatment';
import { useClinicBilling } from '@/contexts/ClinicBillingContext';
import { useClinicProfile } from '@/contexts/ClinicProfileContext';
import { resolveClinicJobLocationLabel } from '@/lib/clinicPostingListDisplay';
import { formatListingPostedDate } from '@/lib/listingCardDisplay';
import {
  formatShiftPostDateLabel,
  formatShiftPostRoleTitle,
  HOURS_TO_BE_DISCUSSED_LABEL,
} from '@/lib/shiftPostDisplay';
import {
  getClinicShiftApplicantsRoute,
  getEditShiftRoute,
  type FillInReturnTarget,
} from '@/lib/routing';
import { formatTimeRangePreview } from '@/lib/time';
import { fontBold, fontSemibold, useTheme, useThemedStyles, type GradientAccent } from '@/theme';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

type FillInPostingCardProps = {
  shift: ShiftPost;
  pendingRequestCount?: number;
  applicationCount?: number;
  viewCount?: number;
  expanded?: boolean;
  onExpandChange?: (expanded: boolean) => void;
  clinicId?: string;
  returnTo?: FillInReturnTarget;
  onShiftUpdated?: (shift: ShiftPost) => void;
  onShiftDeleted?: () => void;
  accent?: GradientAccent;
  embedded?: boolean;
  /** Highlight when selected in a master–detail split. */
  selected?: boolean;
  /** Select this fill-in (split view) instead of only expanding. */
  onSelect?: () => void;
  /** Override Review applicants navigation (e.g. select in split view). */
  onReviewApplicants?: () => void;
};

export function FillInPostingCard({
  shift,
  pendingRequestCount = 0,
  applicationCount = 0,
  viewCount = 0,
  expanded = false,
  onExpandChange,
  clinicId,
  returnTo = 'fill-ins-tab',
  onShiftUpdated,
  onShiftDeleted,
  accent = 'secondary',
  embedded = false,
  selected = false,
  onSelect,
  onReviewApplicants,
}: FillInPostingCardProps) {
  const { colors } = useTheme();
  const { billing } = useClinicBilling();
  const featuredTreatment = useFeaturedListingTreatment(accent);
  const { clinicProfile, locations, isGroup } = useClinicProfile();
  const brandColor = accent === 'secondary' ? colors.secondary : colors.primary;

  const dateLabel = formatShiftPostDateLabel(shift.shift_date);
  const hoursLabel = shift.hours_tbd
    ? HOURS_TO_BE_DISCUSSED_LABEL
    : (formatTimeRangePreview(shift.start_time, shift.end_time) ?? 'Hours TBD');
  const roleTitle = formatShiftPostRoleTitle(shift.role_type);
  // Every card in this list is the clinic's own post, so the clinic name and city are
  // redundant. Group accounts keep the site so multi-location posts stay distinguishable.
  const location = isGroup ? resolveClinicJobLocationLabel(shift, locations, clinicProfile) : '';
  const postedLabel = formatListingPostedDate(shift.created_at);
  const metaLine = [location, postedLabel].filter(Boolean).join(' · ');

  const styles = useThemedStyles(({ colors, spacing }) => ({
    actions: {
      gap: spacing.sm,
    },
    actionsRow: {
      flexDirection: 'row' as const,
      alignItems: 'center' as const,
      gap: spacing.sm,
    },
    actionButton: {
      flex: 1,
    },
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
      color: brandColor,
    },
    meta: {
      fontSize: 13,
      lineHeight: 18,
      color: colors.labelSecondary,
    },
    badges: {
      marginTop: spacing.xs,
    },
  }));

  const toggleExpanded = () => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    onExpandChange?.(!expanded);
  };

  const reviewLabel =
    applicationCount === 1 ? 'Review applicant' : `Review ${applicationCount} applicants`;
  const isFeatured = shift.status === 'live' && Boolean(billing?.hasPriorityListing);
  const showBadges = isFeatured || pendingRequestCount > 0;

  const headerContent = (
    <View style={styles.header}>
      <Text style={styles.role} numberOfLines={1}>
        {roleTitle}
      </Text>
      <View style={styles.titleRow}>
        <Text style={styles.title} numberOfLines={1}>
          {dateLabel}
        </Text>
        <ShiftPostStatusBadge status={shift.status} shiftDate={shift.shift_date} />
      </View>
      <Text style={styles.detailLine} numberOfLines={2}>
        {hoursLabel}
      </Text>
      {metaLine ? (
        <Text style={styles.meta} numberOfLines={1}>
          {metaLine}
        </Text>
      ) : null}
      {showBadges ? (
        <View style={styles.badges}>
          <BadgeRow>
            {isFeatured ? <FeaturedListingBadge accent={accent} size="sm" /> : null}
            {pendingRequestCount > 0 ? (
              <CountBadge label={formatRequestCountLabel(pendingRequestCount)} />
            ) : null}
          </BadgeRow>
        </View>
      ) : null}
    </View>
  );

  // Header-only press for master–detail selection — avoids nesting buttons with the expand toggle.
  const header = onSelect ? (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onSelect}
      style={({ pressed }) => (pressed ? { opacity: 0.85 } : null)}
    >
      {headerContent}
    </Pressable>
  ) : (
    headerContent
  );

  const selectedCardStyle = selected ? { backgroundColor: colors.fillSubtle } : undefined;
  const featuredCardStyle = isFeatured ? featuredTreatment.cardStyle : undefined;

  const handleReviewApplicants = () => {
    if (onReviewApplicants) {
      onReviewApplicants();
      return;
    }
    router.push(getClinicShiftApplicantsRoute(shift.id, returnTo));
  };

  return (
    <ExpandableSurfaceCard
      header={header}
      expanded={expanded}
      onToggleExpand={toggleExpanded}
      variant={embedded ? 'inner' : 'default'}
      accent={accent}
      cardStyle={[featuredCardStyle, selectedCardStyle]}>
      <ShiftPostDetailView
        shift={shift}
        variant="embedded"
        showStatusBadge={false}
        accent={accent}
        viewCount={viewCount}
        applicantCount={applicationCount}
      />
      <View style={styles.actions}>
        {applicationCount > 0 ? (
          <OnboardingButton
            label={reviewLabel}
            accent={accent}
            onPress={handleReviewApplicants}
          />
        ) : null}
        <View style={styles.actionsRow}>
          <OnboardingButton
            style={styles.actionButton}
            label="Edit fill-in"
            variant={applicationCount > 0 ? 'secondary' : 'primary'}
            accent={applicationCount > 0 ? 'primary' : accent}
            onPress={() => router.push(getEditShiftRoute(shift.id, returnTo))}
          />
          {clinicId ? (
            <ShiftPostManageMenu
              trigger={applicationCount > 0 ? 'icon' : 'button'}
              style={applicationCount > 0 ? undefined : styles.actionButton}
              clinicId={clinicId}
              shift={shift}
              returnTo={returnTo}
              onUpdated={onShiftUpdated ?? (() => undefined)}
              onDeleted={onShiftDeleted ?? (() => undefined)}
            />
          ) : null}
        </View>
      </View>
    </ExpandableSurfaceCard>
  );
}
