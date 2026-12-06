import { getErrorMessage } from '@chairside/api';
import { useEffect, useState } from 'react';
import {
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';

import { OnboardingButton } from '@/components/onboarding/OnboardingButton';
import {
  adaptiveSheetFooter,
  adaptiveSheetHeader,
  adaptiveSheetRoot,
  adaptiveSheetScroll,
  adaptiveSheetScrollContent,
  adaptiveSheetTitle,
} from '@/lib/adaptiveSheetBodyStyles';
import { useTheme, useThemedStyles } from '@/theme';

const MAX_NOTE_LENGTH = 240;
const OTHER_REASON = 'Other';

export type CancelFillInSheetMode = 'cancel' | 'delete' | 'worker_cancel';

const COPY: Record<
  CancelFillInSheetMode,
  {
    title: string;
    subtitle: (counterpartName: string) => string;
    reasons: readonly string[];
    notePlaceholder: string;
    otherPlaceholder: string;
    submitLabel: string;
    submittingLabel: string;
    keepLabel: string;
    reasonRequiredError: string;
    otherRequiredError: string;
    submitError: string;
  }
> = {
  cancel: {
    title: 'Cancel fill-in?',
    subtitle: (workerName) =>
      `Pick a reason to cancel ${workerName}'s confirmed fill-in. We'll notify them by text and notification, and the shift will reopen.`,
    reasons: [
      'Schedule changed',
      'No longer needed',
      'Covered internally',
      'Clinic closed',
      OTHER_REASON,
    ],
    notePlaceholder: 'Add a short note (optional)...',
    otherPlaceholder: 'Briefly explain why the fill-in is being cancelled...',
    submitLabel: 'Cancel fill-in',
    submittingLabel: 'Cancelling…',
    keepLabel: 'Keep fill-in',
    reasonRequiredError: 'Select a reason before cancelling.',
    otherRequiredError: 'Add a short reason before cancelling.',
    submitError: 'Could not cancel fill-in.',
  },
  delete: {
    title: 'Delete fill-in?',
    subtitle: (workerName) =>
      `Pick a reason to remove ${workerName}'s confirmed fill-in. We'll notify them by text and notification.`,
    reasons: [
      'No longer needed',
      'Schedule changed',
      'Covered internally',
      'Clinic closed',
      OTHER_REASON,
    ],
    notePlaceholder: 'Add a short note (optional)...',
    otherPlaceholder: 'Briefly explain why the fill-in is being removed...',
    submitLabel: 'Delete fill-in',
    submittingLabel: 'Deleting…',
    keepLabel: 'Keep fill-in',
    reasonRequiredError: 'Select a reason before deleting.',
    otherRequiredError: 'Add a short reason before deleting.',
    submitError: 'Could not delete fill-in.',
  },
  worker_cancel: {
    title: 'Cancel confirmed shift?',
    subtitle: (clinicName) =>
      `Let ${clinicName} know why you can't make it. We'll notify them by text and notification, and the shift will reopen.`,
    reasons: [
      'Schedule conflict',
      'Feeling unwell',
      'Family emergency',
      'Travel issue',
      OTHER_REASON,
    ],
    notePlaceholder: 'Add a short note (optional)...',
    otherPlaceholder: "Briefly explain why you can't make this shift...",
    submitLabel: 'Cancel shift',
    submittingLabel: 'Cancelling…',
    keepLabel: 'Keep shift',
    reasonRequiredError: 'Select a reason before cancelling.',
    otherRequiredError: 'Add a short reason before cancelling.',
    submitError: 'Could not cancel shift.',
  },
};

export type CancelFillInSheetProps = {
  visible: boolean;
  /** Candidate name (clinic modes) or clinic name (worker_cancel mode). */
  workerName: string;
  mode?: CancelFillInSheetMode;
  onClose: () => void;
  onSubmit: (reason: string) => Promise<void>;
  variant?: 'sheet' | 'dialog';
};

export function CancelFillInSheetBody({
  visible,
  workerName,
  mode = 'cancel',
  onClose,
  onSubmit,
  variant = 'sheet',
}: CancelFillInSheetProps) {
  const { colors } = useTheme();
  const isDialog = variant === 'dialog';
  const [selectedReason, setSelectedReason] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) {
      setSelectedReason(null);
      setNote('');
      setError(null);
      setIsSubmitting(false);
    }
  }, [visible]);

  const styles = useThemedStyles(({ colors, spacing, typography }) => ({
    root: {
      gap: spacing.md,
      ...adaptiveSheetRoot(isDialog),
    },
    header: {
      gap: spacing.sm,
      paddingBottom: isDialog ? spacing.md : 0,
      ...adaptiveSheetHeader(isDialog, colors),
    },
    title: adaptiveSheetTitle(isDialog, colors, {
      ...typography.body,
      fontSize: 17,
      fontWeight: '600',
      color: colors.labelPrimary,
    }),
    subtitle: {
      ...typography.subtitle,
      fontSize: 14,
      lineHeight: 21,
      color: colors.labelSecondary,
    },
    scroll: adaptiveSheetScroll(isDialog, 440),
    scrollContent: adaptiveSheetScrollContent(isDialog, { gap: spacing.lg }),
    label: {
      fontSize: 13,
      fontWeight: '600' as const,
      color: colors.labelSecondary,
    },
    chips: {
      flexDirection: 'row' as const,
      flexWrap: 'wrap' as const,
      gap: spacing.sm,
    },
    chip: {
      paddingHorizontal: 14,
      paddingVertical: 9,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: colors.fieldBorder,
      backgroundColor: colors.surfaceElevated,
    },
    chipSelected: {
      borderColor: colors.primary,
      backgroundColor: colors.primarySubtle,
    },
    chipText: {
      fontSize: 14,
      fontWeight: '500' as const,
      color: colors.labelPrimary,
    },
    chipTextSelected: {
      color: colors.primary,
      fontWeight: '600' as const,
    },
    input: {
      fontSize: typography.body.fontSize,
      backgroundColor: colors.surfaceElevated,
      borderWidth: 1,
      borderColor: colors.fieldBorder,
      borderRadius: 12,
      paddingHorizontal: spacing.md,
      paddingVertical: 12,
      color: colors.labelPrimary,
      minHeight: 88,
      textAlignVertical: 'top' as const,
    },
    section: {
      gap: spacing.sm,
    },
    error: {
      fontSize: 13,
      color: colors.destructive,
    },
    footer: {
      gap: spacing.sm,
      paddingTop: isDialog ? spacing.sm : 0,
      ...adaptiveSheetFooter(isDialog, colors),
    },
  }));

  const copy = COPY[mode];
  const isOtherSelected = selectedReason === OTHER_REASON;

  const handleSubmit = async () => {
    const trimmedNote = note.trim();
    if (!selectedReason) {
      setError(copy.reasonRequiredError);
      return;
    }
    if (isOtherSelected && !trimmedNote) {
      setError(copy.otherRequiredError);
      return;
    }

    const formattedReason = isOtherSelected
      ? trimmedNote
      : trimmedNote
        ? `${selectedReason} — ${trimmedNote}`
        : selectedReason;

    setError(null);
    setIsSubmitting(true);
    try {
      await onSubmit(formattedReason);
      onClose();
    } catch (submitError) {
      setError(getErrorMessage(submitError, copy.submitError));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <Text style={styles.title}>{copy.title}</Text>
        <Text style={styles.subtitle}>{copy.subtitle(workerName)}</Text>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}>
        <View style={styles.section}>
          <Text style={styles.label}>Reason</Text>
          <View style={styles.chips}>
            {copy.reasons.map((reason) => {
              const selected = selectedReason === reason;
              return (
                <Pressable
                  key={reason}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  disabled={isSubmitting}
                  onPress={() => {
                    setSelectedReason(reason);
                    if (error) setError(null);
                  }}
                  style={[styles.chip, selected && styles.chipSelected]}>
                  <Text style={[styles.chipText, selected && styles.chipTextSelected]}>
                    {reason}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {selectedReason ? (
          <View style={styles.section}>
            <Text style={styles.label}>
              {isOtherSelected ? 'Details' : 'Additional note (optional)'}
            </Text>
            <TextInput
              style={styles.input}
              value={note}
              onChangeText={(value) => {
                setNote(value.slice(0, MAX_NOTE_LENGTH));
                if (error) setError(null);
              }}
              placeholder={isOtherSelected ? copy.otherPlaceholder : copy.notePlaceholder}
              placeholderTextColor={colors.labelTertiary}
              multiline
              editable={!isSubmitting}
            />
          </View>
        ) : null}

        {error ? <Text style={styles.error}>{error}</Text> : null}
      </ScrollView>

      <View style={styles.footer}>
        <OnboardingButton
          label={isSubmitting ? copy.submittingLabel : copy.submitLabel}
          variant="destructive"
          disabled={isSubmitting}
          onPress={() => void handleSubmit()}
        />
        <OnboardingButton
          label={copy.keepLabel}
          variant="secondary"
          disabled={isSubmitting}
          onPress={onClose}
        />
      </View>
    </View>
  );
}
