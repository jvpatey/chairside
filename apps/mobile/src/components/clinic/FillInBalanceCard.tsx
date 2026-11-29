import type { FillInPricingState } from '@chairside/api';
import { Ionicons } from '@expo/vector-icons';
import { Text, View } from 'react-native';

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
};

/**
 * Shows free fill-ins and credits. When nothing is left, owners get a one-tap buy action
 * and staff are told to ask the owner.
 */
export function FillInBalanceCard({ state, isOwner, canBuy, buying, onBuy }: FillInBalanceCardProps) {
  const { colors } = useTheme();
  const needsPurchase = fillInNeedsPurchase(state);

  const styles = useThemedStyles(({ colors, spacing, radii }) => ({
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
    message: {
      fontSize: 14,
      lineHeight: 20,
      color: colors.labelSecondary,
    },
  }));

  return (
    <View style={styles.card} accessibilityRole="summary">
      <View style={styles.balanceRow}>
        <Ionicons name="ticket-outline" size={18} color={colors.secondary} />
        <Text style={styles.balance}>{getFillInBalanceLine(state)}</Text>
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
