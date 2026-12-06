import { Pressable, Text, View } from 'react-native';

import { webHover, webPointer } from '@/lib/webPressableStyles';
import { fontSemibold, useThemedStyles } from '@/theme';

export type TextAlertsPhoneActionsProps = {
  onChange?: () => void;
  changeLabel?: string;
  onRemove?: () => void;
  removeLabel?: string;
  onCancel?: () => void;
  cancelLabel?: string;
  disabled?: boolean;
};

/** Shared Change / Remove / Cancel link row for Text alerts phone flows. */
export function TextAlertsPhoneActions({
  onChange,
  changeLabel = 'Change',
  onRemove,
  removeLabel = 'Remove',
  onCancel,
  cancelLabel = 'Cancel',
  disabled = false,
}: TextAlertsPhoneActionsProps) {
  const styles = useThemedStyles(({ colors, spacing }) => ({
    row: {
      flexDirection: 'row' as const,
      flexWrap: 'wrap' as const,
      alignItems: 'center' as const,
      gap: spacing.md,
    },
    link: {
      alignSelf: 'flex-start' as const,
      minHeight: 44,
      justifyContent: 'center' as const,
      ...webPointer(),
    },
    changeText: {
      fontSize: 15,
      lineHeight: 20,
      fontFamily: fontSemibold,
      fontWeight: '600' as const,
      color: colors.primary,
    },
    removeText: {
      fontSize: 15,
      lineHeight: 20,
      fontFamily: fontSemibold,
      fontWeight: '600' as const,
      color: colors.destructive,
    },
    cancelText: {
      fontSize: 15,
      lineHeight: 20,
      fontFamily: fontSemibold,
      fontWeight: '600' as const,
      color: colors.labelSecondary,
    },
  }));

  if (!onChange && !onRemove && !onCancel) return null;

  return (
    <View style={styles.row}>
      {onChange ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={changeLabel}
          disabled={disabled}
          onPress={onChange}
          style={({ pressed, hovered }) => [
            styles.link,
            webHover(hovered, pressed, { opacity: 0.85 }),
            pressed && { opacity: 0.75 },
            disabled && { opacity: 0.5 },
          ]}>
          <Text style={styles.changeText}>{changeLabel}</Text>
        </Pressable>
      ) : null}
      {onRemove ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={removeLabel}
          disabled={disabled}
          onPress={onRemove}
          style={({ pressed, hovered }) => [
            styles.link,
            webHover(hovered, pressed, { opacity: 0.85 }),
            pressed && { opacity: 0.75 },
            disabled && { opacity: 0.5 },
          ]}>
          <Text style={styles.removeText}>{removeLabel}</Text>
        </Pressable>
      ) : null}
      {onCancel ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={cancelLabel}
          disabled={disabled}
          onPress={onCancel}
          style={({ pressed, hovered }) => [
            styles.link,
            webHover(hovered, pressed, { opacity: 0.85 }),
            pressed && { opacity: 0.75 },
            disabled && { opacity: 0.5 },
          ]}>
          <Text style={styles.cancelText}>{cancelLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}
