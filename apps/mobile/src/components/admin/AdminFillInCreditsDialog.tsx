import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View, type TextStyle } from 'react-native';

import {
  adminAdjustFillInCredits,
  type AdminFillInCreditAction,
} from '@chairside/api';

import { OnboardingButton } from '@/components/onboarding/OnboardingButton';
import { DialogShell } from '@/components/ui/DialogShell';
import { radii } from '@/theme/tokens';
import { fontBold, fontRegular, fontSemibold, useTheme, useThemedStyles } from '@/theme';

export type AdminFillInCreditsTarget = {
  clinicId: string;
  locationId?: string | null;
  name: string;
  detail: string;
  /** Free posts currently used in this scope (restore is capped at this). */
  freeUsed: number;
  creditBalance: number;
  /** Site rows only allow restore_free; clinic rows allow both. */
  allowGrantCredits: boolean;
};

type AdminFillInCreditsDialogProps = {
  target: AdminFillInCreditsTarget | null;
  onClose: () => void;
  onAdjusted: () => void;
};

const MAX_QUANTITY = 50;

export function AdminFillInCreditsDialog({
  target,
  onClose,
  onAdjusted,
}: AdminFillInCreditsDialogProps) {
  const { colors } = useTheme();
  const [action, setAction] = useState<AdminFillInCreditAction>('restore_free');
  const [quantityText, setQuantityText] = useState('1');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!target) return;
    const defaultAction: AdminFillInCreditAction =
      target.allowGrantCredits && target.freeUsed < 1 ? 'grant_credits' : 'restore_free';
    setAction(defaultAction);
    setQuantityText(
      defaultAction === 'restore_free'
        ? String(Math.max(1, Math.min(target.freeUsed || 1, MAX_QUANTITY)))
        : '5',
    );
    setError(null);
    setIsSaving(false);
  }, [target?.clinicId, target?.locationId, target?.freeUsed, target?.allowGrantCredits]);

  const styles = useThemedStyles(({ colors, spacing }) => ({
    header: { gap: spacing.sm },
    iconWrap: {
      width: 44,
      height: 44,
      borderRadius: radii.pill,
      alignItems: 'center' as const,
      justifyContent: 'center' as const,
      backgroundColor: colors.primarySubtle,
    },
    title: {
      fontFamily: fontBold,
      fontSize: 20,
      lineHeight: 26,
      letterSpacing: -0.35,
      color: colors.labelPrimary,
    },
    message: {
      fontFamily: fontRegular,
      fontSize: 14,
      lineHeight: 20,
      color: colors.labelSecondary,
    },
    accountCard: {
      gap: 2,
      padding: spacing.md,
      borderRadius: radii.md,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.separator,
      backgroundColor: colors.backgroundGrouped,
    },
    accountName: {
      fontFamily: fontSemibold,
      fontSize: 15,
      color: colors.labelPrimary,
    },
    accountLine: {
      fontFamily: fontRegular,
      fontSize: 13,
      color: colors.labelSecondary,
    },
    segmentRow: {
      flexDirection: 'row' as const,
      gap: spacing.sm,
    },
    segment: {
      flex: 1,
      paddingVertical: 10,
      paddingHorizontal: spacing.sm,
      borderRadius: radii.md,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.separator,
      backgroundColor: colors.surface,
      alignItems: 'center' as const,
    },
    segmentActive: {
      borderColor: colors.primary,
      backgroundColor: colors.primarySubtle,
    },
    segmentLabel: {
      fontFamily: fontSemibold,
      fontSize: 13,
      color: colors.labelSecondary,
      textAlign: 'center' as const,
    },
    segmentLabelActive: {
      color: colors.primary,
    },
    label: {
      fontFamily: fontRegular,
      fontSize: 13,
      lineHeight: 18,
      color: colors.labelSecondary,
    },
    quantityRow: {
      flexDirection: 'row' as const,
      alignItems: 'center' as const,
      gap: spacing.sm,
    },
    stepBtn: {
      width: 40,
      height: 40,
      borderRadius: radii.md,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.separator,
      alignItems: 'center' as const,
      justifyContent: 'center' as const,
      backgroundColor: colors.surface,
    },
    input: {
      flex: 1,
      borderWidth: 1,
      borderColor: colors.separator,
      backgroundColor: colors.surface,
      borderRadius: radii.md,
      paddingHorizontal: spacing.md,
      paddingVertical: 10,
      fontFamily: fontRegular,
      fontSize: 16,
      color: colors.labelPrimary,
      textAlign: 'center' as const,
    } satisfies TextStyle,
    hint: {
      fontFamily: fontRegular,
      fontSize: 12,
      lineHeight: 17,
      color: colors.labelTertiary,
    },
    error: {
      fontFamily: fontSemibold,
      fontSize: 13,
      color: colors.destructive,
    },
    actions: {
      flexDirection: 'row' as const,
      gap: spacing.sm,
      marginTop: spacing.xs,
    },
    buttonDisabled: { opacity: 0.45 },
  }));

  if (!target) return null;

  const quantity = Number.parseInt(quantityText.trim(), 10);
  const maxForAction =
    action === 'restore_free'
      ? Math.max(0, Math.min(target.freeUsed, MAX_QUANTITY))
      : MAX_QUANTITY;
  const quantityValid =
    Number.isInteger(quantity) && quantity >= 1 && quantity <= maxForAction;
  const canSubmit =
    quantityValid &&
    !isSaving &&
    (action === 'grant_credits' ? target.allowGrantCredits : target.freeUsed > 0);

  const handleClose = () => {
    if (isSaving) return;
    onClose();
  };

  const bumpQuantity = (delta: number) => {
    const current = Number.parseInt(quantityText.trim(), 10);
    const base = Number.isInteger(current) ? current : 1;
    const next = Math.min(maxForAction, Math.max(1, base + delta));
    setQuantityText(String(next));
    if (error) setError(null);
  };

  const handleSubmit = async () => {
    if (!canSubmit) return;
    setIsSaving(true);
    setError(null);
    try {
      await adminAdjustFillInCredits({
        clinicId: target.clinicId,
        locationId: target.locationId,
        action,
        quantity,
      });
      onAdjusted();
    } catch (adjustError) {
      setError(
        adjustError instanceof Error ? adjustError.message : 'Could not adjust credits.',
      );
      setIsSaving(false);
    }
  };

  const selectAction = (next: AdminFillInCreditAction) => {
    if (!target.allowGrantCredits && next === 'grant_credits') return;
    setAction(next);
    setError(null);
    if (next === 'restore_free') {
      setQuantityText(String(Math.max(1, Math.min(target.freeUsed || 1, MAX_QUANTITY))));
    } else if (!Number.isInteger(Number.parseInt(quantityText.trim(), 10))) {
      setQuantityText('5');
    }
  };

  return (
    <DialogShell
      visible
      onClose={handleClose}
      maxWidth={480}
      backdropLabel="Cancel credit adjustment">
      <View style={styles.header}>
        <View style={styles.iconWrap}>
          <Ionicons name="ticket-outline" size={22} color={colors.primary} />
        </View>
        <Text style={styles.title}>Adjust fill-in credits</Text>
        <Text style={styles.message}>
          Restore free posts used by this clinic, or grant paid credits to their balance.
        </Text>
      </View>

      <View style={styles.accountCard}>
        <Text style={styles.accountName} numberOfLines={2}>
          {target.name}
        </Text>
        {target.detail ? (
          <Text style={styles.accountLine} numberOfLines={2}>
            {target.detail}
          </Text>
        ) : null}
        <Text style={styles.accountLine}>
          {target.freeUsed} free used · {target.creditBalance} credit
          {target.creditBalance === 1 ? '' : 's'} on balance
        </Text>
      </View>

      {target.allowGrantCredits ? (
        <View style={styles.segmentRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected: action === 'restore_free' }}
            onPress={() => selectAction('restore_free')}
            style={[styles.segment, action === 'restore_free' && styles.segmentActive]}>
            <Text
              style={[
                styles.segmentLabel,
                action === 'restore_free' && styles.segmentLabelActive,
              ]}>
              Restore free
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected: action === 'grant_credits' }}
            onPress={() => selectAction('grant_credits')}
            style={[styles.segment, action === 'grant_credits' && styles.segmentActive]}>
            <Text
              style={[
                styles.segmentLabel,
                action === 'grant_credits' && styles.segmentLabelActive,
              ]}>
              Add credits
            </Text>
          </Pressable>
        </View>
      ) : (
        <Text style={styles.label}>Restore free posts for this site.</Text>
      )}

      <Text style={styles.label}>Quantity</Text>
      <View style={styles.quantityRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Decrease quantity"
          onPress={() => bumpQuantity(-1)}
          disabled={isSaving || maxForAction < 1}
          style={styles.stepBtn}>
          <Ionicons name="remove" size={18} color={colors.labelPrimary} />
        </Pressable>
        <TextInput
          value={quantityText}
          onChangeText={(text) => {
            setQuantityText(text.replace(/[^\d]/g, ''));
            if (error) setError(null);
          }}
          keyboardType="number-pad"
          style={styles.input}
          editable={!isSaving && maxForAction >= 1}
          accessibilityLabel="Quantity"
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Increase quantity"
          onPress={() => bumpQuantity(1)}
          disabled={isSaving || maxForAction < 1}
          style={styles.stepBtn}>
          <Ionicons name="add" size={18} color={colors.labelPrimary} />
        </Pressable>
      </View>
      <Text style={styles.hint}>
        {action === 'restore_free'
          ? target.freeUsed < 1
            ? 'No free posts to restore in this scope.'
            : `Can restore up to ${target.freeUsed} free post${target.freeUsed === 1 ? '' : 's'}.`
          : 'Paid credits are clinic-wide (1 credit = 1 live fill-in).'}
      </Text>
      {error ? <Text style={styles.error}>{error}</Text> : null}

      <View style={styles.actions}>
        <OnboardingButton
          label="Cancel"
          variant="secondary"
          split
          disabled={isSaving}
          onPress={handleClose}
        />
        <OnboardingButton
          label={
            isSaving
              ? 'Saving…'
              : action === 'restore_free'
                ? 'Restore free'
                : 'Add credits'
          }
          variant="primary"
          split
          disabled={!canSubmit}
          style={!canSubmit ? styles.buttonDisabled : undefined}
          onPress={() => void handleSubmit()}
        />
      </View>
    </DialogShell>
  );
}
