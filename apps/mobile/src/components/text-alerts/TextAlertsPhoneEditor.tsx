import { Text, View } from 'react-native';

import { AuthField } from '@/components/onboarding/AuthField';
import { OnboardingButton } from '@/components/onboarding/OnboardingButton';
import { FormErrorBanner } from '@/components/ui/FormErrorBanner';
import { PHONE_NUMBER_PLACEHOLDER } from '@/lib/phone';
import { profileSettingsHintStyle } from '@/components/profile/ProfileDetailBlocks';
import type { GradientAccent } from '@/theme';
import { useThemedStyles } from '@/theme';

export type TextAlertsPhoneEditorStep = 'phone' | 'code';

export type TextAlertsPhoneEditorProps = {
  step: TextAlertsPhoneEditorStep;
  phone: string;
  onPhoneChange: (value: string) => void;
  otpCode?: string;
  onOtpChange?: (value: string) => void;
  phoneLabel?: string;
  error?: string | null;
  success?: string | null;
  helper?: string | null;
  isSubmitting?: boolean;
  canSubmitPhone?: boolean;
  canSubmitCode?: boolean;
  primaryLabel?: string;
  onPrimaryPress: () => void;
  onCancel?: () => void;
  cancelLabel?: string;
  accent?: GradientAccent;
};

/** Phone / OTP fields + primary actions for Text alerts number flows. */
export function TextAlertsPhoneEditor({
  step,
  phone,
  onPhoneChange,
  otpCode = '',
  onOtpChange,
  phoneLabel = 'Mobile phone',
  error,
  success,
  helper,
  isSubmitting = false,
  canSubmitPhone = true,
  canSubmitCode = true,
  primaryLabel,
  onPrimaryPress,
  onCancel,
  cancelLabel = 'Cancel',
  accent = 'primary',
}: TextAlertsPhoneEditorProps) {
  const styles = useThemedStyles(({ colors, spacing, typography }) => ({
    form: {
      gap: spacing.md,
    },
    actions: {
      gap: spacing.sm,
    },
    hint: profileSettingsHintStyle({ typography, colors }),
  }));

  const resolvedPrimaryLabel =
    primaryLabel ??
    (isSubmitting
      ? step === 'code'
        ? 'Verifying…'
        : 'Sending…'
      : step === 'code'
        ? 'Verify and save'
        : 'Send code');

  const primaryDisabled =
    isSubmitting || (step === 'phone' ? !canSubmitPhone : !canSubmitCode);

  return (
    <View style={styles.form}>
      <FormErrorBanner message={error ?? null} />
      {success ? <Text style={styles.hint}>{success}</Text> : null}
      {step === 'phone' ? (
        <AuthField
          label={phoneLabel}
          placeholder={PHONE_NUMBER_PLACEHOLDER}
          keyboardType="phone-pad"
          value={phone}
          onChangeText={onPhoneChange}
          editable={!isSubmitting}
          icon="call-outline"
          required
          accent={accent}
        />
      ) : (
        <AuthField
          label="Verification code"
          placeholder="6-digit code"
          keyboardType="number-pad"
          value={otpCode}
          onChangeText={onOtpChange ?? (() => {})}
          editable={!isSubmitting}
          icon="keypad-outline"
          required
          accent={accent}
        />
      )}
      <View style={styles.actions}>
        <OnboardingButton
          label={resolvedPrimaryLabel}
          disabled={primaryDisabled}
          accent={accent}
          onPress={onPrimaryPress}
        />
        {onCancel ? (
          <OnboardingButton
            label={cancelLabel}
            variant="ghost"
            disabled={isSubmitting}
            accent={accent}
            onPress={onCancel}
          />
        ) : null}
      </View>
      {helper ? <Text style={styles.hint}>{helper}</Text> : null}
    </View>
  );
}
