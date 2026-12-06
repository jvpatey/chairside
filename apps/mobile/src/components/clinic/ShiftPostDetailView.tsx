import type { ShiftPost } from '@chairside/api';
import { isMatchableSoftware } from '@chairside/core';
import { Ionicons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { Text, View } from 'react-native';

import {
  DetailProse,
  DetailRow,
  RowDivider,
} from '@/components/clinic/DetailCard';
import { CardDetailSection } from '@/components/ui/CardDetailSection';
import { ShiftPostStatusBadge } from '@/components/clinic/ShiftPostStatusBadge';
import { PostEngagementStrip } from '@/components/clinic/ListingReachStat';
import { FadeInSection } from '@/components/dashboard/FadeInSection';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import { BadgeRow } from '@/components/ui/BadgeRow';
import { FeaturedListingBadge } from '@/components/worker/FeaturedListingBadge';
import { useFeaturedListingTreatment } from '@/components/worker/featuredListingTreatment';
import { FILL_IN_ICON } from '@/lib/fillInIcons';
import {
  formatShiftPostDateLabel,
  formatShiftPostRoleTitle,
  HOURS_TO_BE_DISCUSSED_LABEL,
} from '@/lib/shiftPostDisplay';
import { formatTimeRangePreview } from '@/lib/time';
import { fontBold, fontSemibold, useTheme, useThemedStyles, type GradientAccent } from '@/theme';

type ShiftPostDetailViewProps = {
  shift: ShiftPost;
  softwareUsed?: string[] | null;
  showStatusBadge?: boolean;
  /** Compact labeled rows for inline expandable cards (no hero). */
  variant?: 'full' | 'embedded';
  accent?: GradientAccent;
  /** Render only the role hero, only shift details, or both (default). */
  section?: 'full' | 'hero' | 'details';
  /** Optional badges rendered below the hero row (e.g. urgency). */
  heroAccessory?: ReactNode;
  /** Pro priority listing — Featured badge + hero treatment. */
  featured?: boolean;
  /** Site location for group postings (Shift details section). */
  locationLabel?: string | null;
  postedOnLabel?: string | null;
  /** Unique professional detail opens — clinic-facing only. */
  viewCount?: number | null;
  /** Optional cover-request / applicant count paired with views. */
  applicantCount?: number | null;
};

export function ShiftPostDetailView({
  shift,
  softwareUsed,
  showStatusBadge = true,
  variant = 'full',
  accent = 'secondary',
  section = 'full',
  heroAccessory,
  featured = false,
  locationLabel,
  postedOnLabel,
  viewCount = null,
  applicantCount = null,
}: ShiftPostDetailViewProps) {
  const { colors } = useTheme();
  const featuredTreatment = useFeaturedListingTreatment(accent);
  const brandColor = accent === 'secondary' ? colors.secondary : colors.primary;
  const brandSubtle =
    accent === 'secondary' ? colors.secondarySubtle : colors.primarySubtle;
  const dateLabel = formatShiftPostDateLabel(shift.shift_date);
  const roleTitle = formatShiftPostRoleTitle(shift.role_type);
  const hoursLabel = shift.hours_tbd
    ? HOURS_TO_BE_DISCUSSED_LABEL
    : (formatTimeRangePreview(shift.start_time, shift.end_time) ?? 'Hours TBD');
  const description = shift.description?.trim() || null;
  const matchableSoftware = (softwareUsed ?? []).filter(isMatchableSoftware);
  const softwareLabel =
    matchableSoftware.length > 0 ? matchableSoftware.join(' · ') : null;
  // When the when-first hero is shown, date lives there — skip the duplicate details row.
  const showDateInDetails = variant === 'embedded' || section === 'details';

  const styles = useThemedStyles(({ colors, spacing }) => ({
    wrap: {
      gap: spacing.lg,
    },
    embeddedWrap: {
      gap: spacing.md,
    },
    heroRow: {
      flexDirection: 'row' as const,
      alignItems: 'flex-start' as const,
      gap: spacing.md,
    },
    iconBadge: {
      width: 40,
      height: 40,
      borderRadius: 10,
      alignItems: 'center' as const,
      justifyContent: 'center' as const,
      backgroundColor: brandSubtle,
      flexShrink: 0,
    },
    heroText: {
      flex: 1,
      minWidth: 0,
      gap: spacing.xs,
    },
    overline: {
      fontSize: 11,
      lineHeight: 14,
      fontFamily: fontSemibold,
      fontWeight: '600' as const,
      letterSpacing: 0.6,
      textTransform: 'uppercase' as const,
      color: brandColor,
    },
    title: {
      fontSize: 24,
      lineHeight: 30,
      fontFamily: fontBold,
      fontWeight: '700' as const,
      letterSpacing: -0.35,
      color: colors.labelPrimary,
    },
    meta: {
      fontSize: 14,
      lineHeight: 20,
      color: colors.labelSecondary,
    },
    statusBadge: {
      flexShrink: 0,
      marginTop: 2,
    },
  }));

  const detailRows = (
    <CardDetailSection title={variant === 'embedded' ? 'Details' : 'Shift details'}>
      {locationLabel?.trim() ? (
        <>
          <DetailRow label="Location" value={locationLabel} />
          <RowDivider />
        </>
      ) : null}
      {showDateInDetails ? (
        <>
          <DetailRow label="Date" value={dateLabel} />
          <RowDivider />
        </>
      ) : null}
      <DetailRow label="Hours" value={hoursLabel} />
      <RowDivider />
      <DetailRow label="Compensation" value={shift.compensation} />
      {softwareLabel ? (
        <>
          <RowDivider />
          <DetailRow label="Software" value={softwareLabel} />
        </>
      ) : null}
    </CardDetailSection>
  );

  if (variant === 'embedded') {
    // The card header already shows date, hours, role, status and site, so the expanded
    // body only adds what isn't visible there — and skips rows that have no value.
    const embeddedFacts: { label: string; value: string }[] = [];
    if (shift.compensation?.trim()) {
      embeddedFacts.push({ label: 'Compensation', value: shift.compensation });
    }
    if (softwareLabel) {
      embeddedFacts.push({ label: 'Software', value: softwareLabel });
    }

    return (
      <View style={styles.embeddedWrap}>
        {viewCount != null ? (
          <FadeInSection delayMs={0}>
            <PostEngagementStrip
              viewCount={viewCount}
              applicantCount={applicantCount ?? undefined}
              applicantNoun="request"
            />
          </FadeInSection>
        ) : null}
        {embeddedFacts.length > 0 ? (
          <FadeInSection delayMs={viewCount != null ? 40 : 0}>
            <CardDetailSection title="Details">
              {embeddedFacts.map((fact, index) => (
                <View key={fact.label}>
                  {index > 0 ? <RowDivider /> : null}
                  <DetailRow label={fact.label} value={fact.value} />
                </View>
              ))}
            </CardDetailSection>
          </FadeInSection>
        ) : null}
        {description ? (
          <FadeInSection delayMs={80}>
            <CardDetailSection title="Notes">
              <DetailProse text={description} />
            </CardDetailSection>
          </FadeInSection>
        ) : null}
      </View>
    );
  }

  const showHero = section === 'full' || section === 'hero';
  const showDetails = section === 'full' || section === 'details';

  const heroSection = (
    <FadeInSection delayMs={0}>
      <SurfaceCard
        padding="lg"
        gap
        elevationLevel="subtle"
        cardStyle={featured ? featuredTreatment.cardStyle : undefined}
        accentRailColor={featured ? featuredTreatment.railColor : undefined}>
        <View style={styles.heroRow}>
          <View style={styles.iconBadge}>
            <Ionicons name={FILL_IN_ICON.outline} size={18} color={brandColor} />
          </View>
          <View style={styles.heroText}>
            <Text style={styles.overline}>Fill-in shift</Text>
            <Text style={styles.title}>{dateLabel}</Text>
            <Text style={styles.meta}>{roleTitle}</Text>
            {viewCount != null ? (
              <PostEngagementStrip
                viewCount={viewCount}
                applicantCount={applicantCount ?? undefined}
                applicantNoun="request"
              />
            ) : null}
          </View>
          {showStatusBadge ? (
            <ShiftPostStatusBadge
              status={shift.status}
              shiftDate={shift.shift_date}
              style={styles.statusBadge}
            />
          ) : null}
        </View>
        {featured || heroAccessory ? (
          <BadgeRow>
            {featured ? <FeaturedListingBadge accent={accent} /> : null}
            {heroAccessory}
          </BadgeRow>
        ) : null}
      </SurfaceCard>
    </FadeInSection>
  );

  const detailsSection = (
    <FadeInSection delayMs={showHero ? 80 : 0}>
      <SurfaceCard padding="lg" gap elevationLevel="subtle">
        {detailRows}
        {description ? (
          <CardDetailSection title="Notes" divided>
            <DetailProse text={description} />
          </CardDetailSection>
        ) : null}
        {postedOnLabel?.trim() ? (
          <CardDetailSection title="Posted on" divided>
            <DetailProse text={postedOnLabel} />
          </CardDetailSection>
        ) : null}
      </SurfaceCard>
    </FadeInSection>
  );

  return (
    <View style={styles.wrap}>
      {showHero ? heroSection : null}
      {showDetails ? detailsSection : null}
    </View>
  );
}
