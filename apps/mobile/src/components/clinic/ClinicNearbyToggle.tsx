import * as Haptics from 'expo-haptics';
import { Platform, Pressable, Text, View } from 'react-native';

import { SlidingSegmentIndicator } from '@/components/ui/SlidingSegmentIndicator';
import { useTabAtmosphereAccent } from '@/contexts/TabAtmosphereContext';
import { useSlidingSegmentIndicator } from '@/hooks/useSlidingSegmentIndicator';
import { webPointer } from '@/lib/webPressableStyles';
import {
  colorWithAlpha,
  fontSemibold,
  useTheme,
  useThemedStyles,
  type GradientAccent,
} from '@/theme';

export type ClinicListingScope = 'mine' | 'nearby';

type ClinicNearbyToggleProps = {
  selected: ClinicListingScope;
  onChange: (value: ClinicListingScope) => void;
  /** Label for the clinic's own posts, e.g. "Your fill-ins". */
  mineLabel: string;
  /** Label for live posts from other clinics. */
  otherLabel: string;
  accent?: GradientAccent;
  /** Stretch the control across its container (phone segmented-control style). */
  fullWidth?: boolean;
};

/** Two-way switch between a clinic's own posts and live posts from other clinics. */
export function ClinicNearbyToggle({
  selected,
  onChange,
  mineLabel,
  otherLabel,
  accent,
  fullWidth = false,
}: ClinicNearbyToggleProps) {
  const { colors, isDark } = useTheme();
  const tabAccent = useTabAtmosphereAccent();
  const resolvedAccent = accent ?? (tabAccent === 'secondary' ? 'secondary' : 'primary');
  const brandColor = resolvedAccent === 'secondary' ? colors.secondary : colors.primary;
  const brandSubtle =
    resolvedAccent === 'secondary' ? colors.secondarySubtle : colors.primarySubtle;
  const isWeb = Platform.OS === 'web';

  const scopeOptions: { value: ClinicListingScope; label: string }[] = [
    { value: 'mine', label: mineLabel },
    { value: 'nearby', label: otherLabel },
  ];
  const selectedIndex = Math.max(
    0,
    scopeOptions.findIndex((option) => option.value === selected),
  );

  // The highlight glides between segments with the same spring as PageTabBar and the tab dock.
  const { animatedStyle: indicatorStyle, onSegmentLayout } = useSlidingSegmentIndicator(
    selectedIndex,
    'horizontal',
  );

  const styles = useThemedStyles(({ colors, radii, spacing }) => ({
    group: {
      alignSelf: 'flex-start' as const,
      borderRadius: radii.pill,
      borderWidth: 1,
      borderColor: colors.separator,
      backgroundColor: colors.surface,
      padding: 3,
    },
    row: {
      flexDirection: 'row' as const,
      alignItems: 'stretch' as const,
      position: 'relative' as const,
      gap: 3,
    },
    segment: {
      minHeight: 44,
      justifyContent: 'center' as const,
      paddingHorizontal: spacing.md,
      borderRadius: radii.pill,
      ...webPointer(),
    },
    indicator: {
      position: 'absolute' as const,
      top: 0,
      left: 0,
      borderRadius: radii.pill,
      borderWidth: 1,
    },
    segmentHovered: {
      backgroundColor: colors.backgroundGrouped,
    },
    segmentPressed: {
      opacity: 0.85,
    },
    label: {
      fontFamily: fontSemibold,
      fontSize: 14,
      color: colors.labelSecondary,
      textAlign: 'center' as const,
    },
    labelSelected: {
      color: brandColor,
    },
  }));

  const indicatorAccentStyle = {
    backgroundColor: brandSubtle,
    borderColor: colorWithAlpha(brandColor, isDark ? 0.45 : 0.35),
  };

  const handleSelect = (value: ClinicListingScope) => {
    if (value === selected) return;
    void Haptics.selectionAsync();
    onChange(value);
  };

  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel="Show listings"
      style={[styles.group, fullWidth && { alignSelf: 'stretch' as const }]}>
      <View style={styles.row}>
        <SlidingSegmentIndicator
          animatedStyle={indicatorStyle}
          style={[styles.indicator, indicatorAccentStyle]}
        />
        {scopeOptions.map((option, index) => {
          const isSelected = selected === option.value;

          return (
            <Pressable
              key={option.value}
              accessibilityRole="tab"
              accessibilityLabel={option.label}
              accessibilityState={{ selected: isSelected }}
              onLayout={(event) => onSegmentLayout(index, event.nativeEvent.layout)}
              onPress={() => handleSelect(option.value)}
              style={({ pressed, hovered }) => [
                styles.segment,
                fullWidth && { flex: 1 },
                isWeb && hovered && !pressed && !isSelected && styles.segmentHovered,
                pressed && styles.segmentPressed,
              ]}>
              <Text style={[styles.label, isSelected && styles.labelSelected]}>
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
