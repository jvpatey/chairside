import {
  authUserHasVerifiedPhone,
  getAuthErrorMessage,
  requestAuthPhoneBind,
  upsertClinicProfile,
  verifyAuthPhoneBind,
} from '@chairside/api';
import { normalizePhoneForStorage } from '@chairside/config';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { ProfileDetailScreen } from '@/components/profile/ProfileDetailScreen';
import { ProfileDetailStack, profileSettingsHintStyle } from '@/components/profile/ProfileDetailBlocks';
import { ProfileSettingsCard } from '@/components/profile/ProfileSettingsCard';
import { AuthField } from '@/components/onboarding/AuthField';
import { OnboardingButton } from '@/components/onboarding/OnboardingButton';
import { FormErrorBanner } from '@/components/ui/FormErrorBanner';
import { PillBadge } from '@/components/ui/PillBadge';
import { tonePalette } from '@/components/worker/TextAlertsStatusBadge';
import { useAuth } from '@/contexts/AuthContext';
import { useClinicProfile } from '@/contexts/ClinicProfileContext';
import { clearClinicPostAuthCaptureSkip } from '@/lib/clinicPostAuthCapture';
import { isClinicTextPhoneVerified } from '@/lib/clinicTextAlerts';
import { formatPhoneNumber, PHONE_NUMBER_PLACEHOLDER } from '@/lib/phone';
import { navigateToClinicProfileHub } from '@/lib/routing';
import { fontSemibold, useTheme, useThemedStyles } from '@/theme';

export default function ClinicTextAlertsScreen() {
  const { user } = useAuth();
  const { clinicId, clinicProfile, isOwner, refreshClinicProfile } = useClinicProfile();

  const storedPhone = clinicProfile?.phone?.trim() ?? '';
  const verified = isClinicTextPhoneVerified(user, storedPhone);

  const [editing, setEditing] = useState(false);
  const [phone, setPhone] = useState(storedPhone ? formatPhoneNumber(storedPhone) : '');
  const [otpStep, setOtpStep] = useState<'phone' | 'code'>('phone');
  const [otpCode, setOtpCode] = useState('');
  const [pendingStorage, setPendingStorage] = useState<string | null>(null);
  const [pendingE164, setPendingE164] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);

  const { colors: themeColors, isDark } = useTheme();

  const styles = useThemedStyles(({ spacing, typography, colors }) => ({
    statusHero: {
      flexDirection: 'row' as const,
      alignItems: 'center' as const,
      gap: spacing.md,
    },
    statusIcon: {
      width: 44,
      height: 44,
      borderRadius: 14,
      alignItems: 'center' as const,
      justifyContent: 'center' as const,
      flexShrink: 0,
    },
    statusBody: {
      flex: 1,
      minWidth: 0,
      gap: spacing.xs,
    },
    statusNumber: {
      fontSize: 22,
      lineHeight: 28,
      fontFamily: fontSemibold,
      fontWeight: '600' as const,
      color: colors.labelPrimary,
    },
    changeLink: {
      alignSelf: 'flex-start' as const,
      minHeight: 44,
      justifyContent: 'center' as const,
    },
    changeLinkText: {
      fontSize: 15,
      fontFamily: fontSemibold,
      fontWeight: '600' as const,
      color: colors.primary,
    },
    ownerHint: {
      paddingTop: spacing.xs,
    },
    form: {
      gap: spacing.md,
    },
    actions: {
      gap: spacing.sm,
    },
    hint: profileSettingsHintStyle({ typography, colors }),
  }));

  const showForm = isOwner && (!verified || editing);
  const canSend = phone.replace(/\D/g, '').length === 10;
  const canVerify = otpCode.trim().length >= 6;

  const resetForm = () => {
    setEditing(false);
    setOtpStep('phone');
    setOtpCode('');
    setPendingStorage(null);
    setPendingE164(null);
    setFormError(null);
    setFormSuccess(null);
    setPhone(storedPhone ? formatPhoneNumber(storedPhone) : '');
  };

  const finishWithPhone = async (storage: string) => {
    if (!user?.id) return;
    await upsertClinicProfile(user.id, {
      phone: storage,
      account_type: clinicProfile?.account_type ?? 'individual',
      organization_id: clinicId ?? user.id,
    });
    await clearClinicPostAuthCaptureSkip(user.id, 'phone');
    await refreshClinicProfile();
    resetForm();
  };

  const handleSendCode = async () => {
    if (!user?.id || isSubmitting) return;
    const storage = normalizePhoneForStorage(phone);
    if (!storage) {
      setFormError('Enter a valid 10-digit phone number.');
      return;
    }

    setIsSubmitting(true);
    setFormError(null);
    setFormSuccess(null);
    try {
      if (authUserHasVerifiedPhone(user, storage)) {
        await finishWithPhone(storage);
        return;
      }
      const bind = await requestAuthPhoneBind(storage);
      if (!bind.needsOtp) {
        await finishWithPhone(storage);
        return;
      }
      setPendingStorage(storage);
      setPendingE164(bind.e164);
      setOtpStep('code');
      setOtpCode('');
      setFormSuccess('We sent a text with your code.');
    } catch (error) {
      setFormError(getAuthErrorMessage(error));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleVerifyCode = async () => {
    if (!user?.id || isSubmitting || !canVerify || !pendingStorage) return;
    setIsSubmitting(true);
    setFormError(null);
    try {
      await verifyAuthPhoneBind(user.id, pendingE164 ?? phone, otpCode);
      await finishWithPhone(pendingStorage);
    } catch (error) {
      setFormError(getAuthErrorMessage(error));
    } finally {
      setIsSubmitting(false);
    }
  };

  // Same status palette as worker text alerts: green on, amber needs action, grey off.
  const tone = !storedPhone ? 'off' : verified ? 'on' : 'needs_phone';
  const palette = tonePalette(tone, themeColors, isDark);
  const badgeLabel = !storedPhone ? 'Not set up' : verified ? 'Verified' : 'Not verified';

  return (
    <ProfileDetailScreen
      title="Text alerts"
      subtitle="Get cover requests by text, and accept or decline from SMS."
      onBack={() => navigateToClinicProfileHub(router)}>
      <ProfileDetailStack>
        <ProfileSettingsCard title="Clinic phone" icon="chatbubble-ellipses-outline" iconAccent="secondary">
          <View style={styles.form}>
            <View style={styles.statusHero}>
              <View style={[styles.statusIcon, { backgroundColor: palette.backgroundColor }]}>
                <Ionicons
                  name={verified ? 'chatbubble-ellipses' : 'chatbubble-ellipses-outline'}
                  size={22}
                  color={palette.color}
                />
              </View>
              <View style={styles.statusBody}>
                <Text style={styles.statusNumber} numberOfLines={1}>
                  {storedPhone ? formatPhoneNumber(storedPhone) : 'No number added'}
                </Text>
                <PillBadge
                  label={badgeLabel}
                  color={palette.color}
                  backgroundColor={palette.backgroundColor}
                  borderColor={palette.borderColor}
                  showDot
                  size="sm"
                  style={{ alignSelf: 'flex-start' }}
                />
              </View>
            </View>

            {!isOwner ? (
              <Text style={[styles.hint, styles.ownerHint]}>
                Only the clinic owner can change this number.
              </Text>
            ) : null}

            {isOwner && verified && !editing ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Change number"
                onPress={() => {
                  setEditing(true);
                  setFormError(null);
                  setFormSuccess(null);
                }}
                style={({ pressed }) => [styles.changeLink, pressed && { opacity: 0.75 }]}>
                <Text style={styles.changeLinkText}>Change number</Text>
              </Pressable>
            ) : null}

            {showForm ? (
              <View style={styles.form}>
                <FormErrorBanner message={formError} />
                {formSuccess ? <Text style={styles.hint}>{formSuccess}</Text> : null}
                {otpStep === 'phone' ? (
                  <AuthField
                    label="Clinic phone"
                    placeholder={PHONE_NUMBER_PLACEHOLDER}
                    keyboardType="phone-pad"
                    value={phone}
                    onChangeText={(text) => setPhone(formatPhoneNumber(text))}
                    editable={!isSubmitting}
                    icon="call-outline"
                    required
                  />
                ) : (
                  <AuthField
                    label="Verification code"
                    placeholder="6-digit code"
                    keyboardType="number-pad"
                    value={otpCode}
                    onChangeText={setOtpCode}
                    editable={!isSubmitting}
                    icon="keypad-outline"
                    required
                  />
                )}
                <View style={styles.actions}>
                  {otpStep === 'phone' ? (
                    <OnboardingButton
                      label={isSubmitting ? 'Sending…' : 'Send code'}
                      disabled={isSubmitting || !canSend}
                      onPress={() => void handleSendCode()}
                    />
                  ) : (
                    <OnboardingButton
                      label={isSubmitting ? 'Verifying…' : 'Verify and save'}
                      disabled={isSubmitting || !canVerify}
                      onPress={() => void handleVerifyCode()}
                    />
                  )}
                  {editing || otpStep === 'code' ? (
                    <OnboardingButton
                      label="Cancel"
                      variant="ghost"
                      disabled={isSubmitting}
                      onPress={resetForm}
                    />
                  ) : null}
                </View>
              </View>
            ) : null}

            {!storedPhone && !isOwner ? (
              <Text style={styles.hint}>Ask the clinic owner to add a number.</Text>
            ) : null}
          </View>
        </ProfileSettingsCard>

        <Text style={styles.hint}>
          Cover-request texts go to this number. Verifying confirms it belongs to your clinic.
        </Text>
      </ProfileDetailStack>
    </ProfileDetailScreen>
  );
}
