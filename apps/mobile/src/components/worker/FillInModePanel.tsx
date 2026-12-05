import {
  authUserHasVerifiedPhone,
  clearAuthPhoneBind,
  getAuthErrorMessage,
  requestAuthPhoneBind,
  verifyAuthPhoneBind,
} from '@chairside/api';
import { normalizePhoneForStorage, type FillInNotificationMode } from '@chairside/config';
import { useEffect, useState, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { TextAlertsPhoneActions } from '@/components/text-alerts/TextAlertsPhoneActions';
import { TextAlertsPhoneEditor } from '@/components/text-alerts/TextAlertsPhoneEditor';
import { TextAlertsPhoneStatus } from '@/components/text-alerts/TextAlertsPhoneStatus';
import { FadeSwap } from '@/components/ui/FadeSwap';
import { SettingsToggleRow } from '@/components/ui/SettingsToggleRow';
import { useAuth } from '@/contexts/AuthContext';
import { useWorkerProfile } from '@/contexts/WorkerProfileContext';
import { useWorkerSetupSave } from '@/hooks/useWorkerSetupSave';
import { showConfirmActionSheet } from '@/lib/confirmActionSheet';
import {
  getFillInTextAlertsHint,
  getFillInTextAlertsState,
  isFillInTextAlertsSwitchOn,
} from '@/lib/fillInTextAlerts';
import { formatPhoneNumber } from '@/lib/phone';
import { radii, spacing, useTheme, useThemedStyles } from '@/theme';

type FillInModePanelProps = {
  showNotificationOptions?: boolean;
  hidePrimaryToggle?: boolean;
  variant?: 'card' | 'grouped';
  /**
   * textAlerts — single Text alerts hero + phone (settings hub).
   * default — available toggle + SMS (onboarding).
   */
  layout?: 'default' | 'textAlerts';
};

type PersistParams = {
  available: boolean;
  mode: FillInNotificationMode;
  sms: boolean;
  /** Normalized phone to save alongside the change. */
  phone?: string;
};

function SettingsSection({
  title,
  children,
  nested = false,
  embedded = false,
}: {
  title?: string;
  children: ReactNode;
  nested?: boolean;
  embedded?: boolean;
}) {
  const styles = useThemedStyles(({ colors, spacing }) => ({
    wrap: embedded
      ? {
          gap: spacing.xs,
        }
      : nested
        ? {
            marginBottom: spacing.sm,
          }
        : {
            paddingHorizontal: spacing.md,
            paddingTop: spacing.sm,
            paddingBottom: spacing.md,
            gap: spacing.xs,
          },
    panel: nested
      ? {
          backgroundColor: colors.fillSubtle,
          borderRadius: 12,
          paddingHorizontal: spacing.md,
          paddingTop: spacing.md,
          paddingBottom: spacing.sm,
          gap: spacing.xs,
          overflow: 'visible',
        }
      : {
          gap: spacing.xs,
        },
    title: {
      fontSize: 12,
      fontWeight: '600',
      letterSpacing: 0.6,
      textTransform: 'uppercase',
      color: colors.labelTertiary,
      paddingBottom: spacing.xs,
    },
    body: {
      gap: spacing.xs,
    },
  }));

  return (
    <View style={styles.wrap}>
      <View style={styles.panel}>
        {title ? <Text style={styles.title}>{title}</Text> : null}
        <View style={styles.body}>{children}</View>
      </View>
    </View>
  );
}

export function FillInModePanel({
  showNotificationOptions = true,
  hidePrimaryToggle = false,
  variant = 'card',
  layout = 'default',
}: FillInModePanelProps) {
  const { colors } = useTheme();
  const { user } = useAuth();
  const { workerProfile, refreshWorkerProfile } = useWorkerProfile();
  const { save } = useWorkerSetupSave();
  const [shortNoticeAvailable, setShortNoticeAvailable] = useState(false);
  const [notificationMode, setNotificationMode] = useState<FillInNotificationMode>('off');
  const [smsOptIn, setSmsOptIn] = useState(false);
  const [phone, setPhone] = useState('');
  const [isFinishingTexts, setIsFinishingTexts] = useState(false);
  const [isChangingNumber, setIsChangingNumber] = useState(false);
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [phoneBindE164, setPhoneBindE164] = useState<string | null>(null);
  const [phoneBindCode, setPhoneBindCode] = useState('');
  const isGrouped = variant === 'grouped';
  const useNestedSections = !isGrouped;

  const styles = useThemedStyles(({ colors, spacing, typography }) => ({
    card: {
      backgroundColor: colors.surface,
      borderRadius: radii.lg,
      borderWidth: 1,
      borderColor: colors.separator,
      overflow: 'hidden',
    },
    grouped: {
      gap: spacing.md,
    },
    primarySection: {
      paddingHorizontal: isGrouped ? 0 : spacing.md,
      paddingVertical: isGrouped ? 0 : spacing.md,
    },
    phoneBlock: {
      gap: spacing.md,
      paddingTop: spacing.xs,
    },
    helper: {
      ...typography.subtitle,
      fontSize: 12,
      lineHeight: 17,
      color: colors.labelTertiary,
    },
    sectionDivider: {
      height: StyleSheet.hairlineWidth,
      backgroundColor: colors.separator,
      opacity: 0.7,
    },
    saveError: {
      fontSize: 13,
      lineHeight: 18,
      fontWeight: '600',
      color: colors.destructive,
      paddingTop: spacing.xs,
    },
  }));

  useEffect(() => {
    if (!workerProfile) return;
    setShortNoticeAvailable(workerProfile.short_notice_available ?? false);
    setNotificationMode(
      (workerProfile.fill_in_notification_mode as FillInNotificationMode) ?? 'off',
    );
    setSmsOptIn(workerProfile.fill_in_sms_opt_in ?? false);
  }, [workerProfile]);

  const savedPhone = workerProfile?.phone?.trim() || null;
  const hasPhone = Boolean(savedPhone);
  const showExpandedSettings = showNotificationOptions && shortNoticeAvailable;
  const pendingPhone = normalizePhoneForStorage(phone);
  const textState = getFillInTextAlertsState({
    smsOptIn,
    savedPhone,
    // On the Text alerts page, fill-ins on with no number means the number is the next step.
    isFinishing:
      isFinishingTexts || (layout === 'textAlerts' && shortNoticeAvailable && !hasPhone),
    isChangingNumber,
  });
  const phoneEntryOpen = textState === 'finishing' || textState === 'changing_number';

  const closePhoneEntry = () => {
    setIsFinishingTexts(false);
    setIsChangingNumber(false);
    setPhone('');
    setPhoneError(null);
    setPhoneBindE164(null);
    setPhoneBindCode('');
  };

  const persist = async ({ available, mode, sms, phone: phoneToSave }: PersistParams) => {
    // SMS requires a saved number: the one being saved now, or the one already on file.
    const phoneForSms = phoneToSave ?? savedPhone;
    setIsSaving(true);
    setSaveError(null);
    try {
      await save({
        short_notice_available: available,
        fill_in_notification_mode: available ? mode : 'off',
        fill_in_sms_opt_in: available && sms && Boolean(phoneForSms),
        // Outreach stays on with fill-ins — no separate toggle in the SMS-first UI.
        accepts_clinic_fill_in_outreach: available,
        ...(phoneToSave ? { phone: phoneToSave } : {}),
      });
      await refreshWorkerProfile();
      return true;
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Could not save. Please try again.');
      return false;
    } finally {
      setIsSaving(false);
    }
  };

  const currentSettings = (): PersistParams => ({
    available: shortNoticeAvailable,
    mode: notificationMode,
    sms: smsOptIn,
  });

  const handleToggle = async (value: boolean) => {
    // Outreach-first: text alerts always use province-wide matching (`all`), not schedule days.
    const mode: FillInNotificationMode =
      layout === 'textAlerts'
        ? value
          ? 'all'
          : 'off'
        : value && notificationMode === 'off'
          ? 'all'
          : notificationMode;
    const smsWhenOn = value && (smsOptIn || hasPhone);
    setShortNoticeAvailable(value);
    if (value) {
      setNotificationMode(mode === 'off' ? 'all' : mode);
      if (hasPhone) {
        setSmsOptIn(true);
      } else if (layout === 'textAlerts') {
        setIsFinishingTexts(true);
      }
    }
    if (!value) {
      setSmsOptIn(false);
      closePhoneEntry();
    }
    // Without a phone, wait for Save number before persisting SMS on.
    if (value && !hasPhone && layout === 'textAlerts') {
      await persist({
        available: true,
        mode: 'all',
        sms: false,
      });
      return;
    }
    await persist({
      available: value,
      mode: value ? (mode === 'off' ? 'all' : mode) : 'off',
      sms: smsWhenOn,
    });
  };

  const handleSmsToggle = async (value: boolean) => {
    setPhoneError(null);
    if (!value) {
      closePhoneEntry();
      if (smsOptIn) {
        setSmsOptIn(false);
        await persist({ ...currentSettings(), sms: false });
      }
      return;
    }

    if (hasPhone) {
      setIsChangingNumber(false);
      setSmsOptIn(true);
      const ok = await persist({ ...currentSettings(), sms: true });
      if (!ok) setSmsOptIn(false);
      return;
    }

    setIsFinishingTexts(true);
  };

  const handleSubmitPhone = async () => {
    if (!pendingPhone) {
      setPhoneError('Enter a 10-digit mobile number.');
      return;
    }
    setPhoneError(null);
    setSaveError(null);

    try {
      if (user?.id && !authUserHasVerifiedPhone(user, pendingPhone)) {
        if (!phoneBindE164) {
          const bind = await requestAuthPhoneBind(pendingPhone);
          if (bind.needsOtp) {
            setPhoneBindE164(bind.e164);
            setPhoneBindCode('');
            return;
          }
        } else {
          if (phoneBindCode.trim().length < 6) {
            setPhoneError('Enter the 6-digit code we texted you.');
            return;
          }
          await verifyAuthPhoneBind(user.id, phoneBindE164, phoneBindCode);
          setPhoneBindE164(null);
          setPhoneBindCode('');
        }
      }
    } catch (error) {
      setPhoneError(getAuthErrorMessage(error));
      return;
    }

    if (textState === 'finishing') {
      const ok = await persist({
        ...currentSettings(),
        available: true,
        mode: layout === 'textAlerts' ? 'all' : currentSettings().mode,
        sms: true,
        phone: pendingPhone,
      });
      if (ok) {
        setSmsOptIn(true);
        setShortNoticeAvailable(true);
        if (layout === 'textAlerts') {
          setNotificationMode('all');
        }
        closePhoneEntry();
      }
      return;
    }

    const ok = await persist({ ...currentSettings(), phone: pendingPhone });
    if (ok) closePhoneEntry();
  };

  const startChangingNumber = () => {
    setPhone(savedPhone ? formatPhoneNumber(savedPhone) : '');
    setPhoneError(null);
    setIsChangingNumber(true);
  };

  const runRemovePhone = async () => {
    if (!user?.id) return;
    setIsSaving(true);
    setPhoneError(null);
    setSaveError(null);
    try {
      await clearAuthPhoneBind(user.id);
      setPhone('');
      setPhoneBindE164(null);
      setPhoneBindCode('');
      setSmsOptIn(false);
      setIsChangingNumber(false);
      // Keep the add-number form open so the section doesn’t go blank.
      setIsFinishingTexts(true);
      await refreshWorkerProfile();
    } catch (error) {
      setPhoneError(getAuthErrorMessage(error));
    } finally {
      setIsSaving(false);
    }
  };

  const handleRemovePhone = () => {
    if (isSaving || !user?.id) return;
    showConfirmActionSheet({
      title: 'Remove mobile number?',
      message:
        'Text alerts and phone sign-in will stop until you add and verify a number again.',
      confirmLabel: 'Remove number',
      destructive: true,
      onConfirm: () => {
        void runRemovePhone();
      },
    });
  };

  const needsAuthCode =
    Boolean(user?.id && pendingPhone && !authUserHasVerifiedPhone(user, pendingPhone));
  const editorPrimaryLabel = isSaving
    ? phoneBindE164
      ? 'Verifying…'
      : 'Saving…'
    : phoneBindE164
      ? 'Verify and save'
      : needsAuthCode
        ? 'Send code'
        : 'Save number';

  const phoneEntry = phoneEntryOpen ? (
    <View style={styles.phoneBlock}>
      <TextAlertsPhoneEditor
        step={phoneBindE164 ? 'code' : 'phone'}
        phone={phone}
        onPhoneChange={(text) => {
          setPhone(formatPhoneNumber(text));
          setPhoneBindE164(null);
          setPhoneBindCode('');
          if (phoneError) setPhoneError(null);
        }}
        otpCode={phoneBindCode}
        onOtpChange={setPhoneBindCode}
        error={phoneError}
        isSubmitting={isSaving}
        canSubmitPhone={Boolean(pendingPhone)}
        canSubmitCode={phoneBindCode.trim().length >= 6}
        primaryLabel={editorPrimaryLabel}
        onPrimaryPress={() => void handleSubmitPhone()}
        onCancel={textState === 'changing_number' ? closePhoneEntry : undefined}
        helper="Message and data rates may apply."
        accent="primary"
      />
    </View>
  ) : hasPhone ? (
    <View style={styles.phoneBlock}>
      <TextAlertsPhoneStatus
        phoneDisplay={formatPhoneNumber(savedPhone!)}
        tone={smsOptIn ? 'on' : 'off'}
        badgeLabel={smsOptIn ? 'Verified' : 'Saved'}
        verified={smsOptIn}
      />
      <TextAlertsPhoneActions
        onChange={startChangingNumber}
        changeLabel="Change"
        onRemove={handleRemovePhone}
        removeLabel="Remove"
        disabled={isSaving}
      />
    </View>
  ) : null;

  const textAlertsSection =
    showExpandedSettings && layout === 'default' ? (
      <>
        {hidePrimaryToggle ? null : <View style={styles.sectionDivider} />}
        <SettingsSection title="Text alerts" nested={useNestedSections} embedded={isGrouped}>
          <SettingsToggleRow
            prominence="primary"
            title="Fill-in text alerts"
            hint={getFillInTextAlertsHint(textState, savedPhone)}
            value={isFillInTextAlertsSwitchOn(textState, smsOptIn)}
            disabled={isSaving}
            bleedPadding={useNestedSections ? spacing.md : undefined}
            accentColor={colors.primary}
            onValueChange={(value) => void handleSmsToggle(value)}
          />
          <FadeSwap swapKey={phoneEntryOpen ? 'entry' : 'summary'} durationMs={220}>
            {phoneEntry}
          </FadeSwap>
        </SettingsSection>
      </>
    ) : null;

  const textAlertsPhoneOnly =
    layout === 'textAlerts' && shortNoticeAvailable ? (
      <SettingsSection nested={useNestedSections} embedded={isGrouped}>
        {textState !== 'on' ? (
          <Text style={styles.helper}>{getFillInTextAlertsHint(textState, savedPhone)}</Text>
        ) : null}
        <FadeSwap swapKey={phoneEntryOpen ? 'entry' : 'summary'} durationMs={220}>
          {phoneEntry}
        </FadeSwap>
      </SettingsSection>
    ) : null;

  const primaryTitle = layout === 'textAlerts' ? 'Text alerts' : 'Available for fill-ins';
  const primaryHint =
    layout === 'textAlerts'
      ? shortNoticeAvailable
        ? 'We’ll text you when a fill-in opens nearby.'
        : 'Turn on to get fill-in opportunities by text.'
      : shortNoticeAvailable
        ? 'You appear open to short-notice fill-in opportunities.'
        : 'Turn on when you can cover urgent shifts.';

  return (
    <View style={isGrouped ? styles.grouped : styles.card}>
      {hidePrimaryToggle ? null : (
        <View style={styles.primarySection}>
          <SettingsToggleRow
            prominence="primary"
            title={primaryTitle}
            hint={primaryHint}
            value={shortNoticeAvailable}
            disabled={isSaving}
            accentColor={colors.primary}
            bleedPadding={isGrouped ? undefined : spacing.md}
            onValueChange={(value) => void handleToggle(value)}
          />
        </View>
      )}
      {layout === 'textAlerts' ? textAlertsPhoneOnly : null}
      {layout === 'default' ? (
        <FadeSwap
          swapKey={showExpandedSettings ? 'expanded' : 'collapsed'}
          style={isGrouped ? styles.grouped : undefined}>
          {textAlertsSection}
        </FadeSwap>
      ) : null}
      {saveError ? <Text style={styles.saveError}>{saveError}</Text> : null}
    </View>
  );
}
