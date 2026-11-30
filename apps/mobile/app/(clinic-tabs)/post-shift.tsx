import {
  createShiftPost,
  getShiftPost,
  updateShiftPost,
  type RoleType,
  type ShiftPost,
} from '@chairside/api';
import { ROLE_TYPE_OPTIONS } from '@chairside/config';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import {
  navigateAfterFillInSave,
  type FillInReturnTarget,
} from '@/lib/routing';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { ChipSelector } from '@/components/clinic/ChipSelector';
import { CompensationInput } from '@/components/clinic/CompensationInput';
import { ShiftDateInput } from '@/components/clinic/ShiftDateInput';
import { TimeRangeInput } from '@/components/clinic/TimeRangeInput';
import { AuthField } from '@/components/onboarding/AuthField';
import { OnboardingButton } from '@/components/onboarding/OnboardingButton';
import { FormScreen } from '@/components/ui/FormScreen';
import { PageLoadingDetail } from '@/components/ui/PageLoadingState';
import { FormErrorBanner } from '@/components/ui/FormErrorBanner';
import { FormSectionHeader } from '@/components/ui/FormSectionHeader';
import { SettingsToggleRow } from '@/components/ui/SettingsToggleRow';
import { FillInSmsPreview } from '@/components/worker/FillInSmsPreview';
import { useAuth } from '@/contexts/AuthContext';
import { useClinicProfile } from '@/contexts/ClinicProfileContext';
import { useClinicActingContext } from '@/hooks/useClinicActingContext';
import { resolveActiveLocationId } from '@/lib/clinicLocationScope';
import { useClinicUpgradePrompt } from '@/hooks/useClinicUpgradePrompt';
import { useFormSectionScroll } from '@/hooks/useFormSectionScroll';
import { getSetupEditRoute } from '@/hooks/useSetupEditMode';
import { usePostingFormScreenProps } from '@/hooks/usePostingFormScreenProps';
import { todayISO } from '@/lib/dates';
import { useFillInPostingState } from '@/hooks/useFillInPostingState';
import { fillInNeedsPurchase, getFillInCostLine } from '@/lib/fillInPostingState';
import { showFormError } from '@/lib/formErrors';
import { isValidTimeRange, normalizeTime24h, parseTime24h } from '@/lib/time';
import { webPointer } from '@/lib/webPressableStyles';
import { useTheme, useThemedStyles } from '@/theme';

const FILL_IN_ACCENT = 'secondary' as const;

function applyShiftToForm(shift: ShiftPost) {
  return {
    roleType: shift.role_type,
    shiftDate: shift.shift_date ?? '',
    hoursTbd: shift.hours_tbd === true,
    startTime: normalizeTime24h(shift.start_time),
    endTime: normalizeTime24h(shift.end_time),
    compensation: shift.compensation ?? '',
    description: shift.description ?? '',
  };
}

export default function PostShiftScreen() {
  const { user } = useAuth();
  const {
    clinicId,
    accessibleLocations,
    locationScope,
    isGroup,
  } = useClinicActingContext();
  const { clinicProfile } = useClinicProfile();
  const { upgradePrompt, showPublishUpgrade, handleBillingError } = useClinicUpgradePrompt();
  const { colors } = useTheme();
  const brandColor = colors.secondary;
  const brandSubtle = colors.secondarySubtle;
  const { id, returnTo } = useLocalSearchParams<{ id?: string; returnTo?: FillInReturnTarget }>();
  const shiftId = typeof id === 'string' ? id : undefined;
  const isEditing = Boolean(shiftId);
  const resolvedReturnTo = (typeof returnTo === 'string' ? returnTo : 'fill-ins-tab') as FillInReturnTarget;
  const { setSectionRef, scrollToFirstSection } = useFormSectionScroll();
  const postingFormProps = usePostingFormScreenProps();

  const handleBack = useCallback(() => {
    navigateAfterFillInSave(router, resolvedReturnTo);
  }, [resolvedReturnTo]);

  const [roleType, setRoleType] = useState<RoleType>('hygienist');
  const [shiftDate, setShiftDate] = useState(todayISO());
  const [hoursTbd, setHoursTbd] = useState(false);
  const [startTime, setStartTime] = useState('');
  const [endTime, setEndTime] = useState('');
  const [compensation, setCompensation] = useState('');
  const [description, setDescription] = useState('');
  const [showOptionalDetails, setShowOptionalDetails] = useState(false);
  const [locationId, setLocationId] = useState<string | null>(
    resolveActiveLocationId(locationScope, accessibleLocations),
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isLoading, setIsLoading] = useState(isEditing);
  const [formKey, setFormKey] = useState(0);
  const [formError, setFormError] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  // New fill-ins dated today or later use a free post or a credit when they go live.
  const chargesFillIn = !isEditing && shiftDate.trim() >= todayISO();
  // Per-post pricing (not the legacy billing flag) decides whether this post needs a purchase.
  const { state: fillInState, refresh: refreshFillInState } = useFillInPostingState(
    locationId,
    !isEditing,
  );
  const hasClinicPhone = Boolean(clinicProfile?.phone?.trim());
  const needsLocationPicker = accessibleLocations.length > 1;
  const phoneSettingsHref = useMemo(
    () =>
      getSetupEditRoute(
        '/(clinic-setup)/basics',
        isGroup ? 'clinic-group' : 'clinic-practice',
      ),
    [isGroup],
  );

  const handleCompensationChange = useCallback((value: string) => {
    setCompensation(value);
    setFormError(null);
  }, []);

  const styles = useThemedStyles(({ spacing, typography, colors }) => ({
    form: { gap: spacing.lg },
    section: { gap: spacing.sm },
    loading: typography.subtitle,
    notice: {
      backgroundColor: brandSubtle,
      borderRadius: 16,
      padding: spacing.lg,
      gap: spacing.sm,
    },
    noticeRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.md,
    },
    noticeIconWrap: {
      width: 36,
      height: 36,
      borderRadius: 18,
      backgroundColor: brandColor,
      alignItems: 'center',
      justifyContent: 'center',
    },
    noticeTextBlock: {
      flex: 1,
      gap: spacing.xs,
    },
    noticeTitle: {
      ...typography.body,
      fontWeight: '600',
      color: colors.labelPrimary,
    },
    noticeBody: {
      ...typography.subtitle,
      fontSize: 14,
      lineHeight: 20,
    },
    noticeLink: {
      ...typography.subtitle,
      fontSize: 14,
      lineHeight: 20,
      fontWeight: '600' as const,
      color: brandColor,
      marginTop: spacing.xs,
    },
    optionalToggle: {
      flexDirection: 'row' as const,
      alignItems: 'center' as const,
      justifyContent: 'space-between' as const,
      paddingVertical: spacing.sm,
    },
    optionalToggleLabel: {
      ...typography.body,
      fontWeight: '600' as const,
      color: colors.labelPrimary,
      flex: 1,
      paddingRight: spacing.sm,
    },
    optionalBlock: {
      gap: spacing.md,
    },
    footer: {
      gap: spacing.md,
    },
    costLine: {
      ...typography.subtitle,
      fontSize: 14,
      lineHeight: 20,
      color: colors.labelSecondary,
      textAlign: 'center' as const,
    },
  }));

  const loadShift = useCallback(async () => {
    if (!shiftId || !user?.id) {
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    try {
      const shift = await getShiftPost(clinicId ?? user.id, shiftId);
      if (!shift) {
        const message = 'This shift may have been removed.';
        setFormError(showFormError(message, { title: 'Fill-in not found' }));
        handleBack();
        return;
      }

      const form = applyShiftToForm(shift);
      setRoleType(form.roleType);
      setShiftDate(form.shiftDate);
      setHoursTbd(form.hoursTbd);
      setStartTime(form.startTime);
      setEndTime(form.endTime);
      setCompensation(form.compensation);
      setDescription(form.description);
      setShowOptionalDetails(Boolean(form.compensation.trim() || form.description.trim()));
      setLocationId(shift.location_id ?? null);
      setFormKey((current) => current + 1);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Please try again.';
      setFormError(showFormError(message, { title: 'Could not load fill-in' }));
      handleBack();
    } finally {
      setIsLoading(false);
    }
  }, [clinicId, handleBack, shiftId, user?.id]);

  useEffect(() => {
    void loadShift();
  }, [loadShift]);

  const submitInFlightRef = useRef(false);

  const handleSubmit = async (mode: 'live' | 'draft') => {
    if (submitInFlightRef.current) return;
    if (!user?.id || !clinicId || !shiftDate.trim()) {
      const message = 'Select a shift date to continue.';
      setFormError(showFormError(message));
      scrollToFirstSection(['date']);
      return;
    }

    if (needsLocationPicker && !locationId) {
      const message = 'Choose which clinic this fill-in is for.';
      setFormError(showFormError(message));
      scrollToFirstSection(['location']);
      return;
    }

    if (!hoursTbd) {
      if (!parseTime24h(startTime) || !parseTime24h(endTime)) {
        const message = 'Choose a valid start and end time.';
        setFormError(showFormError(message, { title: 'Invalid times' }));
        scrollToFirstSection(['hours']);
        return;
      }

      if (!isValidTimeRange(startTime, endTime)) {
        const message = 'End time must be after start time.';
        setFormError(showFormError(message, { title: 'Invalid times' }));
        scrollToFirstSection(['hours']);
        return;
      }
    }

    submitInFlightRef.current = true;
    setIsSubmitting(true);
    setFormError(null);
    try {
      // Re-check per-post pricing right before going live. Drafts are free and skip this.
      // If the clinic has to buy, the prompt re-submits this post once the credit is granted.
      if (mode === 'live' && chargesFillIn) {
        const fresh = await refreshFillInState();
        if (fresh && fillInNeedsPurchase(fresh)) {
          showPublishUpgrade('fill-in', {
            onPurchased: () => {
              void submitRef.current('live');
            },
          });
          return;
        }
      }

      const payload = {
        role_type: roleType,
        shift_date: shiftDate.trim(),
        hours_tbd: hoursTbd,
        start_time: hoursTbd ? null : startTime.trim(),
        end_time: hoursTbd ? null : endTime.trim(),
        compensation: compensation.trim() || undefined,
        description: description.trim() || undefined,
        ...(needsLocationPicker || locationId ? { location_id: locationId } : {}),
      };

      if (isEditing && shiftId) {
        await updateShiftPost(clinicId, shiftId, payload);
        navigateAfterFillInSave(router, resolvedReturnTo);
      } else {
        await createShiftPost(clinicId, {
          ...payload,
          status: mode === 'draft' ? 'draft' : 'live',
          organization_id: clinicId,
          location_id: locationId ?? accessibleLocations[0]?.id ?? null,
        });
        if (mode === 'draft') {
          navigateAfterFillInSave(router, resolvedReturnTo);
        } else {
          navigateAfterFillInSave(router, resolvedReturnTo, { posted: true });
        }
      }
    } catch (error) {
      if (handleBillingError(error)) {
        return;
      }
      const message = error instanceof Error ? error.message : 'Please try again.';
      setFormError(
        showFormError(message, {
          title: isEditing ? 'Could not save changes' : 'Could not publish',
        }),
      );
    } finally {
      submitInFlightRef.current = false;
      setIsSubmitting(false);
    }
  };

  // The prompt's auto-post calls this through a ref so it always uses the latest form values.
  const submitRef = useRef<(mode: 'live' | 'draft') => Promise<void>>(async () => {});
  useEffect(() => {
    submitRef.current = handleSubmit;
  });

  const needsPurchase = chargesFillIn && fillInNeedsPurchase(fillInState);
  const costLine = chargesFillIn && fillInState ? getFillInCostLine(fillInState) : null;

  const submitButton = (
    <OnboardingButton
      label={
        isSubmitting
          ? isEditing
            ? 'Saving…'
            : 'Publishing…'
          : isEditing
            ? 'Save changes'
            : needsPurchase
              ? 'Buy a fill-in to post'
              : 'Post & text matching professionals'
      }
      disabled={isSubmitting || pickerOpen}
      accent={FILL_IN_ACCENT}
      onPress={() => void handleSubmit('live')}
    />
  );

  const draftButton = isEditing ? null : (
    <OnboardingButton
      label="Save as draft"
      variant="secondary"
      disabled={isSubmitting || pickerOpen}
      accent={FILL_IN_ACCENT}
      onPress={() => void handleSubmit('draft')}
    />
  );

  const footer = (
    <View style={styles.footer}>
      {costLine ? <Text style={styles.costLine}>{costLine}</Text> : null}
      {submitButton}
      {draftButton}
    </View>
  );

  if (isLoading) {
    return (
      <FormScreen
        {...postingFormProps}
        title={isEditing ? 'Edit fill-in' : 'Post a fill-in'}
        accent={FILL_IN_ACCENT}
        onBack={handleBack}
      >
        <PageLoadingDetail />
      </FormScreen>
    );
  }

  return (
    <>
      {upgradePrompt}
      <FormScreen
        {...postingFormProps}
        title={isEditing ? 'Edit fill-in' : 'Post a fill-in'}
        subtitle={
          isEditing
            ? 'Update your fill-in shift details.'
            : 'We’ll text matching professionals as soon as you publish.'
        }
        accent={FILL_IN_ACCENT}
        onBack={handleBack}
        footer={footer}
      >
        <View style={styles.form}>
        <FormErrorBanner message={formError} />
        {!isEditing ? (
          <View style={styles.section}>
            <FormSectionHeader
              icon="chatbubble-ellipses-outline"
              label="What professionals will get"
              accent="secondary"
            />
            <FillInSmsPreview />
          </View>
        ) : null}

        {needsLocationPicker ? (
          <View ref={setSectionRef('location')} style={styles.section} collapsable={false}>
            <FormSectionHeader icon="location-outline" label="Clinic" required accent="secondary" />
            <ChipSelector
              options={accessibleLocations.map((location) => ({
                value: location.id,
                label: location.name,
              }))}
              selected={locationId}
              onChange={(value) => {
                setLocationId(value as string);
                setFormError(null);
              }}
              accent={FILL_IN_ACCENT}
            />
          </View>
        ) : null}

        <View style={styles.section}>
          <FormSectionHeader icon="person-outline" label="Role type" accent="secondary" />
          <ChipSelector
            options={ROLE_TYPE_OPTIONS}
            selected={roleType}
            onChange={(value) => setRoleType(value as RoleType)}
            accent={FILL_IN_ACCENT}
          />
        </View>

        <View ref={setSectionRef('date')} style={styles.section} collapsable={false}>
          <FormSectionHeader icon="calendar-outline" label="Shift date" required accent="secondary" />
          <ShiftDateInput
            key={`date-${formKey}`}
            value={shiftDate}
            onChange={(value) => {
              setShiftDate(value);
              setFormError(null);
            }}
            accent={FILL_IN_ACCENT}
            required
            embedded
            onPickerOpenChange={setPickerOpen}
          />
        </View>

        <View ref={setSectionRef('hours')} style={styles.section} collapsable={false}>
          <FormSectionHeader icon="time-outline" label="Shift hours" required={!hoursTbd} accent="secondary" />
          <SettingsToggleRow
            title="Hours to be discussed"
            hint="Hide start and end times. Candidates see that hours are open for discussion."
            value={hoursTbd}
            accentColor={brandColor}
            onValueChange={(next) => {
              setHoursTbd(next);
              setFormError(null);
            }}
          />
          {hoursTbd ? null : (
            <TimeRangeInput
              schedule={{ startTime, endTime }}
              onChange={({ startTime: nextStart, endTime: nextEnd }) => {
                setStartTime(nextStart);
                setEndTime(nextEnd);
                setFormError(null);
              }}
              showPreview
              required
              accent={FILL_IN_ACCENT}
              embedded
              onPickerOpenChange={setPickerOpen}
            />
          )}
        </View>

        <View style={styles.section}>
          <Pressable
            onPress={() => setShowOptionalDetails((open) => !open)}
            accessibilityRole="button"
            accessibilityLabel={
              showOptionalDetails ? 'Hide optional details' : 'Add optional pay and description'
            }
            style={[styles.optionalToggle, webPointer()]}>
            <Text style={styles.optionalToggleLabel}>
              {showOptionalDetails ? 'Hide optional details' : 'Add pay or description (optional)'}
            </Text>
            <Ionicons
              name={showOptionalDetails ? 'chevron-up' : 'chevron-down'}
              size={18}
              color={colors.labelSecondary}
            />
          </Pressable>
          {showOptionalDetails ? (
            <View style={styles.optionalBlock}>
              <FormSectionHeader icon="cash-outline" label="Compensation" accent="secondary" />
              <CompensationInput
                key={`comp-${formKey}`}
                initialValue={compensation}
                onChange={handleCompensationChange}
                embedded
              />
              <AuthField
                label="Description"
                placeholder="Shift details"
                value={description}
                onChangeText={setDescription}
                multiline
                autoCapitalize="sentences"
                accent={FILL_IN_ACCENT}
                icon="document-text-outline"
              />
            </View>
          ) : null}
        </View>

        {!isEditing && !hasClinicPhone ? (
          <View style={styles.notice}>
            <View style={styles.noticeRow}>
              <View style={styles.noticeIconWrap}>
                <Ionicons name="call" size={18} color={colors.secondaryOnSecondary} />
              </View>
              <View style={styles.noticeTextBlock}>
                <Text style={styles.noticeTitle}>Add a clinic phone for cover texts</Text>
                <Text style={styles.noticeBody}>
                  Professionals will still get texted. Add your clinic phone so you get a text when someone
                  requests cover — you can accept from that message.
                </Text>
                <Pressable
                  onPress={() => router.push(phoneSettingsHref as never)}
                  accessibilityRole="link"
                  style={webPointer()}>
                  <Text style={styles.noticeLink}>Add clinic phone</Text>
                </Pressable>
              </View>
            </View>
          </View>
        ) : null}

        {!isEditing ? (
          <View style={styles.notice}>
            <View style={styles.noticeRow}>
              <View style={styles.noticeIconWrap}>
                <Ionicons name="chatbubbles" size={18} color={colors.secondaryOnSecondary} />
              </View>
              <View style={styles.noticeTextBlock}>
                <Text style={styles.noticeTitle}>Texts go out on publish</Text>
                <Text style={styles.noticeBody}>
                  Matching professionals in your area get a text right away. When someone requests
                  cover, you’ll get a text to accept or decline.
                </Text>
              </View>
            </View>
          </View>
        ) : null}

        </View>
      </FormScreen>
    </>
  );
}
