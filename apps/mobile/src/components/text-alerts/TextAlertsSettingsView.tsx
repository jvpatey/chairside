import {
  authUserHasVerifiedPhone,
  getAuthErrorMessage,
  requestAuthPhoneBind,
  upsertClinicProfile,
  verifyAuthPhoneBind,
} from '@chairside/api';
import { normalizePhoneForStorage } from '@chairside/config';
import { useState } from 'react';
import { Text, View } from 'react-native';

import {
  ProfileDetailStack,
  profileSettingsHintStyle,
} from '@/components/profile/ProfileDetailBlocks';
import { ProfileSettingsCard } from '@/components/profile/ProfileSettingsCard';
import { TextAlertsPhoneActions } from '@/components/text-alerts/TextAlertsPhoneActions';
import { TextAlertsPhoneEditor } from '@/components/text-alerts/TextAlertsPhoneEditor';
import { TextAlertsPhoneStatus } from '@/components/text-alerts/TextAlertsPhoneStatus';
import { FillInAvailabilityManageView } from '@/components/worker/FillInAvailabilityManageView';
import { FillInSmsPreview } from '@/components/worker/FillInSmsPreview';
import { useAuth } from '@/contexts/AuthContext';
import { useClinicProfile } from '@/contexts/ClinicProfileContext';
import { clearClinicPostAuthCaptureSkip } from '@/lib/clinicPostAuthCapture';
import { buildClinicCoverRequestSmsPreviewBody } from '@/lib/clinicSmsPreview';
import { isClinicTextPhoneVerified } from '@/lib/clinicTextAlerts';
import { formatPhoneNumber } from '@/lib/phone';
import { fontSemibold, useThemedStyles } from '@/theme';

type TextAlertsSettingsViewProps = {
  role: 'worker' | 'clinic';
};

/** Shared Text alerts body for candidate and clinic settings. */
export function TextAlertsSettingsView({ role }: TextAlertsSettingsViewProps) {
  if (role === 'worker') {
    return <FillInAvailabilityManageView />;
  }
  return <ClinicTextAlertsSettingsBody />;
}

function ClinicTextAlertsSettingsBody() {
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

  const styles = useThemedStyles(({ spacing, typography, colors }) => ({
    stack: {
      gap: spacing.md,
    },
    previewCard: {
      gap: spacing.sm,
    },
    previewLabel: {
      fontSize: 13,
      lineHeight: 18,
      fontFamily: fontSemibold,
      fontWeight: '600' as const,
      color: colors.labelTertiary,
    },
    hint: profileSettingsHintStyle({ typography, colors }),
    ownerHint: {
      paddingTop: spacing.xs,
    },
  }));

  const showForm = isOwner && (!verified || editing);
  const canSend = phone.replace(/\D/g, '').length === 10;
  const canVerify = otpCode.trim().length >= 6;
  const tone = !storedPhone ? 'off' : verified ? 'on' : 'needs_phone';
  const badgeLabel = !storedPhone ? 'Not set up' : verified ? 'Verified' : 'Not verified';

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

  return (
    <ProfileDetailStack>
      <ProfileSettingsCard
        title="Clinic phone"
        icon="chatbubble-ellipses-outline"
        iconAccent="secondary">
        <View style={styles.stack}>
          <TextAlertsPhoneStatus
            phoneDisplay={storedPhone ? formatPhoneNumber(storedPhone) : null}
            tone={tone}
            badgeLabel={badgeLabel}
            verified={verified}
          />

          {!isOwner ? (
            <Text style={[styles.hint, styles.ownerHint]}>
              Only the clinic owner can change this number.
            </Text>
          ) : null}

          {isOwner && verified && !editing ? (
            <TextAlertsPhoneActions
              onChange={() => {
                setEditing(true);
                setFormError(null);
                setFormSuccess(null);
              }}
              changeLabel="Change number"
            />
          ) : null}

          {showForm ? (
            <TextAlertsPhoneEditor
              step={otpStep}
              phone={phone}
              onPhoneChange={(text) => setPhone(formatPhoneNumber(text))}
              otpCode={otpCode}
              onOtpChange={setOtpCode}
              phoneLabel="Clinic phone"
              error={formError}
              success={formSuccess}
              isSubmitting={isSubmitting}
              canSubmitPhone={canSend}
              canSubmitCode={canVerify}
              primaryLabel={
                isSubmitting
                  ? otpStep === 'code'
                    ? 'Verifying…'
                    : 'Sending…'
                  : otpStep === 'code'
                    ? 'Verify and save'
                    : 'Send code'
              }
              onPrimaryPress={() =>
                void (otpStep === 'phone' ? handleSendCode() : handleVerifyCode())
              }
              onCancel={editing || otpStep === 'code' ? resetForm : undefined}
              accent="secondary"
            />
          ) : null}

          {!storedPhone && !isOwner ? (
            <Text style={styles.hint}>Ask the clinic owner to add a number.</Text>
          ) : null}

          {verified ? (
            <View style={styles.previewCard}>
              <Text style={styles.previewLabel}>Example text</Text>
              <FillInSmsPreview body={buildClinicCoverRequestSmsPreviewBody()} />
            </View>
          ) : null}
        </View>
      </ProfileSettingsCard>

      <Text style={styles.hint}>
        Cover-request texts go to this number. Verifying confirms it belongs to your clinic.
      </Text>
    </ProfileDetailStack>
  );
}
