import { StyleSheet, Text, View } from 'react-native';

import { AdminDistributionBars } from '@/components/admin/AdminDistributionBars';
import { fontBold, fontSemibold, useTheme, useThemedStyles } from '@/theme';

type MixItem = {
  key: string;
  label: string;
  count: number;
  color: string;
};

type AdminProductMixCardProps = {
  accountItems: MixItem[];
  smsOptedIn: number;
  professionals: number;
  compact?: boolean;
};

export function AdminProductMixCard({
  accountItems,
  smsOptedIn,
  professionals,
  compact = false,
}: AdminProductMixCardProps) {
  const { colors, spacing } = useTheme();
  const optInRate =
    professionals > 0 ? Math.round((smsOptedIn / professionals) * 100) : 0;

  const styles = useThemedStyles(({ colors, spacing, radii }) => ({
    card: {
      flex: 1,
      backgroundColor: colors.surface,
      borderRadius: radii.lg,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.separator,
      gap: spacing.lg,
    },
    sectionTitle: {
      fontFamily: fontBold,
      fontSize: 16,
      color: colors.labelPrimary,
      marginBottom: spacing.sm,
    },
    statusTitle: {
      fontFamily: fontSemibold,
      fontSize: 13,
      color: colors.labelSecondary,
      marginBottom: spacing.sm,
    },
    statusRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.sm,
    },
    statusChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: radii.pill,
    },
    statusChipLabel: {
      fontFamily: fontSemibold,
      fontSize: 12,
    },
    statusChipValue: {
      fontFamily: fontBold,
      fontSize: 13,
      color: colors.labelPrimary,
    },
    hint: {
      fontFamily: fontSemibold,
      fontSize: 12,
      color: colors.labelTertiary,
      marginTop: spacing.xs,
    },
  }));

  return (
    <View
      style={[
        styles.card,
        {
          minWidth: compact ? 0 : 280,
          width: compact ? '100%' : undefined,
          padding: compact ? spacing.md : spacing.lg,
        },
      ]}>
      <View>
        <Text style={styles.sectionTitle}>Clinic accounts</Text>
        <AdminDistributionBars title="" items={accountItems} showPercent={false} variant="plain" />
      </View>
      <View>
        <Text style={styles.statusTitle}>SMS fill-in reach</Text>
        <View style={styles.statusRow}>
          <View style={[styles.statusChip, { backgroundColor: colors.tertiarySubtle }]}>
            <Text style={[styles.statusChipLabel, { color: colors.tertiary }]}>Opted in</Text>
            <Text style={styles.statusChipValue}>{smsOptedIn.toLocaleString()}</Text>
          </View>
          <View style={[styles.statusChip, { backgroundColor: colors.fillSubtle }]}>
            <Text style={[styles.statusChipLabel, { color: colors.labelSecondary }]}>
              Of professionals
            </Text>
            <Text style={styles.statusChipValue}>{optInRate}%</Text>
          </View>
        </View>
        <Text style={styles.hint}>
          Professionals who opted in to fill-in text alerts (CASL).
        </Text>
      </View>
    </View>
  );
}
