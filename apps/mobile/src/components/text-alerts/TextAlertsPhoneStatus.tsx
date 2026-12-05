import { Ionicons } from '@expo/vector-icons';
import { Text, View } from 'react-native';

import { tonePalette } from '@/components/worker/TextAlertsStatusBadge';
import { PillBadge } from '@/components/ui/PillBadge';
import type { FillInSmsBadgeTone } from '@/lib/fillInAvailabilitySummary';
import { fontSemibold, useTheme, useThemedStyles } from '@/theme';

export type TextAlertsPhoneStatusProps = {
  /** Formatted number, or null/empty when none is on file. */
  phoneDisplay: string | null;
  tone: FillInSmsBadgeTone;
  badgeLabel: string;
  emptyLabel?: string;
  verified?: boolean;
};

/** Icon + number + status badge for Text alerts phone identity. */
export function TextAlertsPhoneStatus({
  phoneDisplay,
  tone,
  badgeLabel,
  emptyLabel = 'No number added',
  verified = false,
}: TextAlertsPhoneStatusProps) {
  const { colors, isDark } = useTheme();
  const palette = tonePalette(tone, colors, isDark);

  const styles = useThemedStyles(({ colors, spacing }) => ({
    row: {
      flexDirection: 'row' as const,
      alignItems: 'center' as const,
      gap: spacing.md,
    },
    icon: {
      width: 44,
      height: 44,
      borderRadius: 14,
      alignItems: 'center' as const,
      justifyContent: 'center' as const,
      flexShrink: 0,
    },
    body: {
      flex: 1,
      minWidth: 0,
      gap: spacing.xs,
    },
    number: {
      fontSize: 22,
      lineHeight: 28,
      fontFamily: fontSemibold,
      fontWeight: '600' as const,
      color: colors.labelPrimary,
    },
  }));

  return (
    <View style={styles.row}>
      <View style={[styles.icon, { backgroundColor: palette.backgroundColor }]}>
        <Ionicons
          name={verified ? 'chatbubble-ellipses' : 'chatbubble-ellipses-outline'}
          size={22}
          color={palette.color}
        />
      </View>
      <View style={styles.body}>
        <Text style={styles.number} numberOfLines={1}>
          {phoneDisplay?.trim() || emptyLabel}
        </Text>
        <PillBadge
          label={badgeLabel}
          color={palette.color}
          backgroundColor={palette.backgroundColor}
          borderColor={palette.borderColor}
          showDot
          size="sm"
          style={{ alignSelf: 'flex-start' }}
        />
      </View>
    </View>
  );
}
