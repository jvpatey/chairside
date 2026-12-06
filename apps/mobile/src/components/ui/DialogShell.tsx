import { Ionicons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { Modal, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { SheetSurface } from '@/components/ui/SheetSurface';
import { useWebEscapeKey } from '@/hooks/useWebEscapeKey';
import { webHover, webIconButtonHoverStyles, webPointer } from '@/lib/webPressableStyles';
import { radii } from '@/theme/tokens';
import { useTheme, useThemedStyles } from '@/theme';

type DialogShellProps = {
  visible: boolean;
  onClose: () => void;
  children: ReactNode;
  maxWidth?: number;
  showCloseButton?: boolean;
  backdropLabel?: string;
  style?: StyleProp<ViewStyle>;
};

/** Centered dialog with dimmed backdrop. Works on web and native. */
export function DialogShell({
  visible,
  onClose,
  children,
  maxWidth = 420,
  showCloseButton = false,
  backdropLabel = 'Close dialog',
  style,
}: DialogShellProps) {
  const { colors } = useTheme();
  useWebEscapeKey(onClose, visible);

  const styles = useThemedStyles(({ colors, spacing, isDark }) => ({
    root: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.xl,
    },
    backdrop: {
      ...StyleSheet.absoluteFill,
      backgroundColor: isDark ? 'rgba(0,0,0,0.55)' : 'rgba(0,0,0,0.32)',
    },
    panelWrap: {
      width: '100%',
      maxWidth,
      zIndex: 1,
    },
    panel: {
      paddingHorizontal: spacing.lg,
      paddingTop: spacing.lg,
      paddingBottom: spacing.lg,
      gap: spacing.md,
    },
    panelWithClose: {
      paddingTop: spacing.sm,
      gap: spacing.xs,
    },
    topChrome: {
      flexDirection: 'row' as const,
      justifyContent: 'flex-end' as const,
      alignItems: 'center' as const,
      height: 32,
    },
    body: {
      gap: spacing.md,
      width: '100%' as const,
      alignItems: 'stretch' as const,
    },
    closeButton: {
      width: 32,
      height: 32,
      borderRadius: radii.pill,
      alignItems: 'center' as const,
      justifyContent: 'center' as const,
      ...webPointer(),
    },
    closeButtonHovered: webIconButtonHoverStyles(colors),
    closeButtonPressed: {
      opacity: 0.75,
    },
  }));

  return (
    <Modal visible={visible} animationType="fade" transparent onRequestClose={onClose}>
      <View style={styles.root}>
        <Pressable
          style={styles.backdrop}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={backdropLabel}
        />
        <View style={styles.panelWrap}>
          <SheetSurface borderRadius={radii.xxl} style={style}>
            <View style={[styles.panel, showCloseButton && styles.panelWithClose]}>
              {showCloseButton ? (
                <View style={styles.topChrome}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Close"
                    onPress={onClose}
                    style={({ pressed, hovered }) => [
                      styles.closeButton,
                      webHover(hovered, pressed, styles.closeButtonHovered),
                      pressed && styles.closeButtonPressed,
                    ]}
                  >
                    <Ionicons name="close" size={18} color={colors.labelSecondary} />
                  </Pressable>
                </View>
              ) : null}
              <View style={styles.body}>{children}</View>
            </View>
          </SheetSurface>
        </View>
      </View>
    </Modal>
  );
}
