import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import {
  resolveAccentColor,
  resolveAccentOnColor,
  resolveAccentPressed,
  resolveAccentSubtle,
} from '@/lib/accentColors';
import { useResponsiveLayout } from '@/hooks/useResponsiveLayout';
import {
  colorWithAlpha,
  fontRegular,
  fontSemibold,
  useTheme,
  useThemedStyles,
} from '@/theme';
import { webListRowHoverStyles, webOnlyStyle, webPointer } from '@/lib/webPressableStyles';

export type DashboardQuickActionVariant = 'primary' | 'secondary';

type DashboardQuickActionTileProps = {
  label: string;
  description: string;
  icon: keyof typeof Ionicons.glyphMap;
  variant?: DashboardQuickActionVariant;
  compact?: boolean;
  disabled?: boolean;
  dimmed?: boolean;
  accessibilityHint?: string;
  /** Stacked icon-over-text layout (used for 2-column phone tiles and marketing preview). */
  stacked?: boolean;
  /** Stacked phone tile even when the window is tablet-sized (marketing preview). */
  forcePhoneLayout?: boolean;
  /**
   * Filled brand-color tile (white text) so the action stands out from the surface cards.
   * Falls back to the normal card while dimmed or disabled.
   */
  solid?: boolean;
  /**
   * Slim phone tile: icon + label on one line, description hidden. The label still feeds the
   * accessibility label, so screen readers keep the full text.
   */
  dense?: boolean;
  onPress: () => void;
};

export function DashboardQuickActionTile({
  label,
  description,
  icon,
  variant = 'primary',
  compact = false,
  disabled = false,
  dimmed = false,
  accessibilityHint,
  stacked = false,
  forcePhoneLayout = false,
  solid = false,
  dense = false,
  onPress,
}: DashboardQuickActionTileProps) {
  const { colors } = useTheme();
  const { isTablet } = useResponsiveLayout();
  const useStackedLayout = stacked || forcePhoneLayout;
  const showChevron = Platform.OS !== 'web' && isTablet && !useStackedLayout && !dense;
  const isVisuallyMuted = disabled || dimmed;
  const isSolid = solid && !isVisuallyMuted;
  const accent = variant === 'primary' ? 'primary' : 'secondary';
  const accentColor = resolveAccentColor(colors, accent);
  const accentSubtle = resolveAccentSubtle(colors, accent);
  const accentOnColor = resolveAccentOnColor(colors, accent);
  const accentPressed = resolveAccentPressed(colors, accent);
  const solidDescriptionStyle = { color: accentOnColor, opacity: 0.85 };

  const styles = useThemedStyles(({ colors, spacing, radii }) => ({
    tile: {
      flex: 1,
      width: '100%' as const,
      borderRadius: radii.lg,
      paddingHorizontal: dense ? spacing.sm + 2 : useStackedLayout ? spacing.sm + 4 : spacing.md,
      paddingVertical: dense ? spacing.sm : compact ? spacing.sm + 2 : spacing.md,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.separator,
      backgroundColor: colors.surface,
      minHeight: dense ? 52 : compact ? 72 : useStackedLayout ? 104 : 76,
      justifyContent: 'center',
      ...webPointer(),
      ...webOnlyStyle({
        transitionProperty: 'background-color, opacity',
        transitionDuration: '140ms',
      } as const),
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      minWidth: 0,
    },
    stacked: {
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.sm,
    },
    iconBadge: {
      width: dense ? 28 : 36,
      height: dense ? 28 : 36,
      borderRadius: dense ? 8 : 10,
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    },
    textBlock: {
      flex: 1,
      minWidth: 0,
      gap: 2,
    },
    stackedTextBlock: {
      alignItems: 'center',
      gap: 2,
      minWidth: 0,
    },
    tileHovered: webListRowHoverStyles(colors),
    tilePressed: {
      opacity: 0.88,
    },
    tileDisabled: {
      opacity: 0.52,
    },
    label: {
      fontSize: useStackedLayout || dense ? 14 : 15,
      lineHeight: useStackedLayout || dense ? 18 : 20,
      fontFamily: fontSemibold,
      fontWeight: '600',
      color: colors.labelPrimary,
      letterSpacing: -0.2,
      textAlign: useStackedLayout ? ('center' as const) : ('left' as const),
    },
    description: {
      fontSize: 12,
      lineHeight: 16,
      fontFamily: fontRegular,
      color: colors.labelSecondary,
      textAlign: useStackedLayout ? ('center' as const) : ('left' as const),
    },
    chevron: {
      flexShrink: 0,
      opacity: 0.45,
    },
  }));

  const handlePress = () => {
    if (disabled) return;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    onPress();
  };

  const isWeb = Platform.OS === 'web';
  const resolvedAccessibilityHint =
    accessibilityHint ??
    (isVisuallyMuted
      ? 'Posting limit reached. Remove an active ad or upgrade your plan.'
      : 'Opens this section of the app');

  const iconBadge = (
    <View
      style={[
        styles.iconBadge,
        { backgroundColor: isSolid ? colorWithAlpha(accentOnColor, 0.2) : accentSubtle },
      ]}>
      <Ionicons name={icon} size={18} color={isSolid ? accentOnColor : accentColor} />
    </View>
  );

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}. ${description}`}
      accessibilityHint={resolvedAccessibilityHint}
      accessibilityState={{ disabled: isVisuallyMuted }}
      disabled={disabled}
      onPress={handlePress}
      style={({ pressed, hovered }) => [
        styles.tile,
        isSolid && { backgroundColor: accentColor, borderColor: 'transparent' },
        isVisuallyMuted && styles.tileDisabled,
        isWeb &&
          hovered &&
          !pressed &&
          !disabled &&
          (isSolid ? { backgroundColor: accentPressed } : styles.tileHovered),
        pressed && !disabled && styles.tilePressed,
      ]}>
      {useStackedLayout ? (
        <View style={styles.stacked}>
          {iconBadge}
          <View style={styles.stackedTextBlock}>
            <Text style={[styles.label, isSolid && { color: accentOnColor }]} numberOfLines={2}>
              {label}
            </Text>
            <Text style={[styles.description, isSolid && solidDescriptionStyle]} numberOfLines={2}>
              {description}
            </Text>
          </View>
        </View>
      ) : (
        <View style={styles.row}>
          {iconBadge}
          <View style={styles.textBlock}>
            <Text style={[styles.label, isSolid && { color: accentOnColor }]} numberOfLines={1}>
              {label}
            </Text>
            {dense ? null : (
              <Text
                style={[styles.description, isSolid && solidDescriptionStyle]}
                numberOfLines={1}>
                {description}
              </Text>
            )}
          </View>
          {showChevron ? (
            <Ionicons
              name="chevron-forward"
              size={18}
              color={isSolid ? accentOnColor : colors.labelTertiary}
              style={styles.chevron}
            />
          ) : null}
        </View>
      )}
    </Pressable>
  );
}
