import type { FillInPricingState } from '@chairside/api';
import { Ionicons } from '@expo/vector-icons';
import { Pressable, Text, View } from 'react-native';

import { OnboardingButton } from '@/components/onboarding/OnboardingButton';
import { FILL_IN_PRICE_LABEL, fillInNeedsPurchase, getFillInBalanceLine } from '@/lib/fillInPostingState';
import { useTheme, useThemedStyles } from '@/theme';

type FillInBalanceCardProps = {
  state: FillInPricingState;
  isOwner: boolean;
  /** False when credits cannot be bought on this device yet (e.g. store product not loaded). */
  canBuy: boolean;
  buying: boolean;
  onBuy: () => void;
  /** Optional dismiss handler for the alert banner. */
  onDismiss?: () => void;
  /**
   * Phone layout: while the clinic still has fill-ins to spend, show just a one-line caption
   * instead of a full banner. The full card returns when a purchase is needed.
   */
  compact?: boolean;
};

/**
 * Shows free fill-ins and credits. When nothing is left, owners get a one-tap buy action
 * and staff are told to ask the owner.
 */
export function FillInBalanceCard({
  state,
  isOwner,
  canBuy,
  buying,
  onBuy,
  onDismiss,
  compact = false,
}: FillInBalanceCardProps) {
  const { colors } = useTheme();
  const needsPurchase = fillInNeedsPurchase(state);

  const styles = useThemedStyles(({ colors, spacing, radii }) => ({
    caption: {
      flexDirection: 'row' as const,
      alignItems: 'center' as const,
      gap: spacing.xs,
    },
    captionText: {
      fontSize: 13,
      lineHeight: 18,
      color: colors.labelSecondary,
    },
    card: {
      backgroundColor: colors.secondarySubtle,
      borderRadius: radii.md,
      padding: spacing.md,
      gap: spacing.sm,
    },
    balanceRow: {
      flexDirection: 'row' as const,
      alignItems: 'center' as const,
      gap: spacing.sm,
    },
    balance: {
      flex: 1,
      fontSize: 14,
      fontWeight: '600' as const,
      color: colors.labelPrimary,
    },
    dismissButton: {
      padding: 4,
      marginRight: -4,
      marginTop: -2,
    },
    message: {
      fontSize: 14,
      lineHeight: 20,
      color: colors.labelSecondary,
    },
  }));

  if (compact && !needsPurchase) {
    return (
      <View style={styles.caption} accessibilityRole="summary">
        <Ionicons name="ticket-outline" size={14} color={colors.labelSecondary} />
        <Text style={styles.captionText}>{getFillInBalanceLine(state)}</Text>
      </View>
    );
  }

  return (
    <View style={styles.card} accessibilityRole="summary">
      <View style={styles.balanceRow}>
        <Ionicons name="ticket-outline" size={18} color={colors.secondary} />
        <Text style={styles.balance}>{getFillInBalanceLine(state)}</Text>
        {onDismiss ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Dismiss credits alert"
            hitSlop={8}
            onPress={onDismiss}
            style={({ pressed }) => [styles.dismissButton, pressed && { opacity: 0.6 }]}>
            <Ionicons name="close" size={18} color={colors.labelSecondary} />
          </Pressable>
        ) : null}
      </View>
      {needsPurchase ? (
        <>
          <Text style={styles.message}>
            {isOwner
              ? `No free fill-ins or credits left. Each fill-in is ${FILL_IN_PRICE_LABEL}, charged when it goes live.`
              : 'No free fill-ins or credits left. Ask your account owner to buy a fill-in.'}
          </Text>
          {isOwner && canBuy ? (
            <OnboardingButton
              label={buying ? 'Processing…' : `Buy a fill-in (${FILL_IN_PRICE_LABEL})`}
              disabled={buying}
              accent="secondary"
              onPress={onBuy}
            />
          ) : null}
        </>
      ) : null}
    </View>
  );
}
