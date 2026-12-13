import { StyleSheet, Text, View } from 'react-native';

import type { AdminStatsFilledPlacement } from '@chairside/api';
import { getRoleTypeLabel } from '@chairside/config';

import { formatAdminPeriodEnd } from '@/components/admin/adminLabels';
import { fontRegular, fontSemibold, useThemedStyles } from '@/theme';

function placementTitle(item: AdminStatsFilledPlacement): string {
  if (item.kind === 'role') return item.title;
  return getRoleTypeLabel(item.title) || item.title;
}

function placementDateLine(item: AdminStatsFilledPlacement): string {
  const filled = formatAdminPeriodEnd(item.filledAt);
  if (item.kind === 'fill_in' && item.shiftDate) {
    return `For ${formatAdminPeriodEnd(item.shiftDate)} · filled ${filled}`;
  }
  return `Filled ${filled}`;
}

export function AdminFilledPlacementList({
  items,
  emptyLabel = 'No filled roles or fill-ins yet',
}: {
  items: AdminStatsFilledPlacement[];
  emptyLabel?: string;
}) {
  const styles = useThemedStyles(({ colors, spacing }) => ({
    empty: {
      paddingVertical: spacing.md,
    },
    emptyText: {
      fontFamily: fontSemibold,
      fontSize: 13,
      color: colors.labelTertiary,
    },
    row: {
      gap: 2,
      paddingVertical: 8,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.separator,
    },
    kind: {
      fontFamily: fontSemibold,
      fontSize: 11,
      letterSpacing: 0.3,
      textTransform: 'uppercase' as const,
      color: colors.labelTertiary,
    },
    title: {
      fontFamily: fontSemibold,
      fontSize: 14,
      color: colors.labelPrimary,
    },
    clinic: {
      fontFamily: fontRegular,
      fontSize: 13,
      color: colors.labelSecondary,
    },
    date: {
      fontFamily: fontRegular,
      fontSize: 12,
      color: colors.labelTertiary,
    },
  }));

  if (items.length === 0) {
    if (!emptyLabel) return null;
    return (
      <View style={styles.empty}>
        <Text style={styles.emptyText}>{emptyLabel}</Text>
      </View>
    );
  }

  return (
    <View>
      {items.map((item) => {
        const clinicLine = [item.clinicName, item.locationName].filter(Boolean).join(' · ');
        return (
          <View key={`${item.kind}-${item.id}`} style={styles.row}>
            <Text style={styles.kind}>{item.kind === 'fill_in' ? 'Fill-in' : 'Role'}</Text>
            <Text style={styles.title} numberOfLines={1}>
              {placementTitle(item)}
            </Text>
            <Text style={styles.clinic} numberOfLines={1}>
              {clinicLine}
              {item.isSourced ? ' · Sourced' : ''}
            </Text>
            <Text style={styles.date}>{placementDateLine(item)}</Text>
          </View>
        );
      })}
    </View>
  );
}
