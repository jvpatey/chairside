import { FILL_IN_FREE_POSTS_PER_CLINIC, FILL_IN_PRICE_CAD } from '@chairside/config';
import { Ionicons } from '@expo/vector-icons';
import { Text, View } from 'react-native';

import { WebPageEnter } from '@/components/ui/WebPageEnter';
import { useResponsiveLayout } from '@/hooks/useResponsiveLayout';
import { WebMarketingSection } from '@/components/web/marketing/WebMarketingSection.web';
import { WebMarketingSectionHeader } from '@/components/web/marketing/WebMarketingSnapshotShell.web';
import { webCardLiftBase, webOnlyStyle, useWebCardLift } from '@/lib/webPressableStyles';
import { useTheme, useThemedStyles } from '@/theme';
import { getWebShadow } from '@/theme/web';

const CREDIT_PRICE = FILL_IN_PRICE_CAD.toFixed(2);
const FREE_POSTS = FILL_IN_FREE_POSTS_PER_CLINIC;

const TRUST_POINTS = [
  { icon: 'leaf-outline' as const, label: 'No subscription' },
  { icon: 'briefcase-outline' as const, label: 'Roles always free' },
  { icon: 'refresh-outline' as const, label: '15-minute cancel returns credit' },
] as const;

const PROFESSIONAL_FEATURES = [
  'Get fill-in shifts by text',
  'Reply YES to request cover. The clinic confirms.',
  'Shift details, map, and status in the app',
  'Apply to permanent roles',
] as const;

const CLINIC_FEATURES = [
  'Post roles free, with no limits',
  'Same free fill-in allowance at each group location',
  'Drafts never use a fill-in',
  'Cancel within 15 minutes and the credit returns',
] as const;

function ProfessionalPricingCard() {
  const { colors, isDark } = useTheme();
  const { liftStyle, hoverHandlers } = useWebCardLift(isDark);

  const styles = useThemedStyles(({ colors, spacing, radii, isDark }) => ({
    cardWrap: {
      flex: 1,
      minWidth: 0,
    },
    card: {
      flex: 1,
      borderRadius: 20,
      padding: spacing.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.separator,
      gap: spacing.lg,
      ...webCardLiftBase(),
      ...webOnlyStyle({
        boxShadow: getWebShadow(isDark, 'subtle'),
      } as object),
    },
    header: {
      flexDirection: 'row' as const,
      alignItems: 'flex-start' as const,
      gap: spacing.md,
    },
    iconWrap: {
      width: 44,
      height: 44,
      borderRadius: radii.md,
      alignItems: 'center' as const,
      justifyContent: 'center' as const,
      backgroundColor: colors.primarySubtle,
    },
    headerText: {
      flex: 1,
      gap: 4,
    },
    title: {
      fontSize: 20,
      lineHeight: 26,
      fontWeight: '700' as const,
      color: colors.labelPrimary,
    },
    tagline: {
      fontSize: 14,
      lineHeight: 20,
      color: colors.labelSecondary,
    },
    offer: {
      gap: 4,
      minHeight: 72,
      justifyContent: 'center' as const,
    },
    offerHero: {
      fontSize: 36,
      lineHeight: 40,
      fontWeight: '700' as const,
      color: colors.labelPrimary,
      letterSpacing: -0.5,
    },
    offerDetail: {
      fontSize: 14,
      lineHeight: 20,
      color: colors.labelSecondary,
    },
    features: {
      gap: spacing.sm,
    },
    featureRow: {
      flexDirection: 'row' as const,
      gap: spacing.sm,
      alignItems: 'flex-start' as const,
    },
    feature: {
      flex: 1,
      fontSize: 14,
      lineHeight: 20,
      color: colors.labelSecondary,
    },
  }));

  return (
    <WebPageEnter style={styles.cardWrap} trigger="visible">
      <View style={[styles.card, liftStyle]} {...hoverHandlers}>
        <View style={styles.header}>
          <View style={styles.iconWrap}>
            <Ionicons name="person-outline" size={22} color={colors.primary} />
          </View>
          <View style={styles.headerText}>
            <Text style={styles.title}>Professionals</Text>
            <Text style={styles.tagline}>For dental professionals</Text>
          </View>
        </View>

        <View style={styles.offer}>
          <Text style={styles.offerHero}>Free</Text>
          <Text style={styles.offerDetail}>No subscription. No credit card.</Text>
        </View>

        <View style={styles.features}>
          {PROFESSIONAL_FEATURES.map((feature) => (
            <View key={feature} style={styles.featureRow}>
              <Ionicons
                name="checkmark-circle"
                size={17}
                color={colors.primary}
                style={{ marginTop: 1 }}
              />
              <Text style={styles.feature}>{feature}</Text>
            </View>
          ))}
        </View>
      </View>
    </WebPageEnter>
  );
}

function ClinicPricingCard() {
  const { colors, isDark } = useTheme();
  const { liftStyle, hoverHandlers } = useWebCardLift(isDark);

  const styles = useThemedStyles(({ colors, spacing, radii, isDark }) => ({
    cardWrap: {
      flex: 1,
      minWidth: 0,
    },
    card: {
      flex: 1,
      borderRadius: 20,
      padding: spacing.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.primary,
      gap: spacing.lg,
      ...webCardLiftBase(),
      ...webOnlyStyle({
        boxShadow: getWebShadow(isDark, 'subtle'),
      } as object),
    },
    header: {
      flexDirection: 'row' as const,
      alignItems: 'flex-start' as const,
      gap: spacing.md,
    },
    iconWrap: {
      width: 44,
      height: 44,
      borderRadius: radii.md,
      alignItems: 'center' as const,
      justifyContent: 'center' as const,
      backgroundColor: colors.primarySubtle,
    },
    headerText: {
      flex: 1,
      gap: 4,
    },
    title: {
      fontSize: 20,
      lineHeight: 26,
      fontWeight: '700' as const,
      color: colors.labelPrimary,
    },
    tagline: {
      fontSize: 14,
      lineHeight: 20,
      color: colors.labelSecondary,
    },
    ladder: {
      borderRadius: 14,
      borderWidth: 1,
      borderColor: colors.separator,
      backgroundColor: colors.backgroundGrouped,
      overflow: 'hidden' as const,
      minHeight: 72,
    },
    ladderRow: {
      flexDirection: 'row' as const,
      alignItems: 'center' as const,
      justifyContent: 'space-between' as const,
      gap: spacing.md,
      paddingVertical: spacing.md,
      paddingHorizontal: spacing.md,
    },
    ladderRowDivider: {
      borderTopWidth: 1,
      borderTopColor: colors.separator,
    },
    ladderLabel: {
      flex: 1,
      fontSize: 14,
      lineHeight: 20,
      color: colors.labelSecondary,
    },
    ladderValue: {
      fontSize: 16,
      lineHeight: 22,
      fontWeight: '700' as const,
      color: colors.labelPrimary,
    },
    ladderValueAccent: {
      fontSize: 16,
      lineHeight: 22,
      fontWeight: '700' as const,
      color: colors.primary,
    },
    features: {
      gap: spacing.sm,
    },
    featureRow: {
      flexDirection: 'row' as const,
      gap: spacing.sm,
      alignItems: 'flex-start' as const,
    },
    feature: {
      flex: 1,
      fontSize: 14,
      lineHeight: 20,
      color: colors.labelSecondary,
    },
  }));

  return (
    <WebPageEnter style={styles.cardWrap} trigger="visible">
      <View style={[styles.card, liftStyle]} {...hoverHandlers}>
        <View style={styles.header}>
          <View style={styles.iconWrap}>
            <Ionicons name="business-outline" size={22} color={colors.primary} />
          </View>
          <View style={styles.headerText}>
            <Text style={styles.title}>Clinics</Text>
            <Text style={styles.tagline}>No subscription. Pay per fill-in.</Text>
          </View>
        </View>

        <View style={styles.ladder}>
          <View style={styles.ladderRow}>
            <Text style={styles.ladderLabel}>First {FREE_POSTS} fill-ins</Text>
            <Text style={styles.ladderValueAccent}>Free</Text>
          </View>
          <View style={[styles.ladderRow, styles.ladderRowDivider]}>
            <Text style={styles.ladderLabel}>Each fill-in after that</Text>
            <Text style={styles.ladderValue}>CA${CREDIT_PRICE}</Text>
          </View>
        </View>

        <View style={styles.features}>
          {CLINIC_FEATURES.map((feature) => (
            <View key={feature} style={styles.featureRow}>
              <Ionicons
                name="checkmark-circle"
                size={17}
                color={colors.primary}
                style={{ marginTop: 1 }}
              />
              <Text style={styles.feature}>{feature}</Text>
            </View>
          ))}
        </View>
      </View>
    </WebPageEnter>
  );
}

function PricingTrustStrip() {
  const { colors } = useTheme();

  const styles = useThemedStyles(({ colors, spacing }) => ({
    strip: {
      flexDirection: 'row' as const,
      flexWrap: 'wrap' as const,
      justifyContent: 'center' as const,
      gap: spacing.lg,
      marginTop: spacing.xl,
    },
    item: {
      flexDirection: 'row' as const,
      alignItems: 'center' as const,
      gap: 6,
    },
    label: {
      fontSize: 14,
      lineHeight: 20,
      fontWeight: '500' as const,
      color: colors.labelSecondary,
    },
  }));

  return (
    <WebPageEnter delayMs={320}>
      <View style={styles.strip}>
        {TRUST_POINTS.map((point) => (
          <View key={point.label} style={styles.item}>
            <Ionicons name={point.icon} size={16} color={colors.tertiary} />
            <Text style={styles.label}>{point.label}</Text>
          </View>
        ))}
      </View>
    </WebPageEnter>
  );
}

export function WebLandingPricing() {
  const { isWide } = useResponsiveLayout();

  const styles = useThemedStyles(({ spacing }) => ({
    bleed: {
      paddingTop: spacing.xl * 1.25,
      paddingBottom: spacing.xl * 2.5,
      overflow: 'hidden' as const,
    },
    cards: {
      flexDirection: isWide ? ('row' as const) : ('column' as const),
      gap: spacing.lg,
      alignItems: 'stretch' as const,
    },
  }));

  return (
    <WebMarketingSection style={styles.bleed} sectionId="pricing">
      <WebPageEnter>
        <WebMarketingSectionHeader
          eyebrow="Pricing"
          title="No subscription. Pay per fill-in."
          subtitle="Professionals are free. Clinics start with free fill-ins, then pay only for what they publish."
          align="center"
        />
      </WebPageEnter>

      <WebPageEnter delayMs={180}>
        <View style={styles.cards}>
          <ProfessionalPricingCard />
          <ClinicPricingCard />
        </View>
      </WebPageEnter>

      <PricingTrustStrip />
    </WebMarketingSection>
  );
}
