import { Text, View } from 'react-native';

import { useThemedStyles } from '@/theme';

type FormErrorBannerProps = {
  message: string | null;
};

export function FormErrorBanner({ message }: FormErrorBannerProps) {
  const styles = useThemedStyles(({ colors, spacing }) => ({
    banner: {
      backgroundColor: `${colors.destructive}14`,
      borderRadius: 12,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
    },
    text: {
      fontSize: 14,
      lineHeight: 20,
      color: colors.destructive,
    },
  }));

  if (!message) return null;

  return (
    <View accessibilityRole="alert" style={styles.banner}>
      <Text style={styles.text}>{message}</Text>
    </View>
  );
}
