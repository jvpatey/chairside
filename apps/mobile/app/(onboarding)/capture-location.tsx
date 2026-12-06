import {
  getAuthErrorMessage,
  getWorkerRoleTypes,
  parseMapboxPlace,
  searchPlaces,
  type ParsedPlace,
} from '@chairside/api';
import { ROLE_TYPE_OPTIONS, type RoleType } from '@chairside/config';
import { Redirect, router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Platform, Pressable, Text, View } from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';

import { ChipSelector } from '@/components/clinic/ChipSelector';
import { AuthField } from '@/components/onboarding/AuthField';
import { AuthScreenHeader } from '@/components/onboarding/AuthScreenHeader';
import { OnboardingButton } from '@/components/onboarding/OnboardingButton';
import { AUTH_STAGGER, enterFadeUp } from '@/components/onboarding/onboardingAnimations';
import { OnboardingShell } from '@/components/onboarding/OnboardingShell';
import { FormErrorBanner } from '@/components/ui/FormErrorBanner';
import { useAuth } from '@/contexts/AuthContext';
import { useOnboarding } from '@/contexts/OnboardingContext';
import { useWorkerProfile } from '@/contexts/WorkerProfileContext';
import { useWorkerSetupSave } from '@/hooks/useWorkerSetupSave';
import { handleAuthSuccess } from '@/lib/handleAuthSuccess';
import {
  clearWorkerPostAuthCaptureSkip,
  markWorkerPostAuthCaptureSkipped,
} from '@/lib/workerPostAuthCapture';
import { useTheme, useThemedStyles } from '@/theme';

const PROVINCE_OPTIONS = [
  { value: 'NS', label: 'Nova Scotia' },
  { value: 'NB', label: 'New Brunswick' },
  { value: 'PE', label: 'Prince Edward Island' },
  { value: 'NL', label: 'Newfoundland and Labrador' },
] as const;

type ProvinceCode = (typeof PROVINCE_OPTIONS)[number]['value'];

export default function CaptureLocationScreen() {
  const { colors } = useTheme();
  const { user, profile, refreshProfile, isAuthReady } = useAuth();
  const { workerProfile, refreshWorkerProfile } = useWorkerProfile();
  const { save } = useWorkerSetupSave();
  const { completeOnboarding } = useOnboarding();
  const reducedMotion = useReducedMotion();
  const [roleTypes, setRoleTypes] = useState<RoleType[]>(() => getWorkerRoleTypes(workerProfile));
  const [cityQuery, setCityQuery] = useState(workerProfile?.city?.trim() ?? '');
  const [pickedPlace, setPickedPlace] = useState<ParsedPlace | null>(null);
  const [placeSuggestions, setPlaceSuggestions] = useState<
    { id: string; label: string; parsed: ParsedPlace }[]
  >([]);
  const [isSearchingPlaces, setIsSearchingPlaces] = useState(false);
  const [province, setProvince] = useState<ProvinceCode>(
    (workerProfile?.province as ProvinceCode | undefined) ?? 'NS',
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const canContinue = roleTypes.length > 0 && Boolean(cityQuery.trim());

  const styles = useThemedStyles(({ colors, spacing }) => ({
    form: {
      gap: spacing.md,
    },
    sectionLabel: {
      fontSize: 14,
      fontWeight: '600' as const,
      color: colors.labelSecondary,
      paddingHorizontal: spacing.xs,
    },
    footer: {
      gap: spacing.sm,
    },
    footnote: {
      fontSize: 13,
      lineHeight: 18,
      color: colors.labelSecondary,
      textAlign: 'center' as const,
    },
    suggestions: {
      backgroundColor: colors.surface,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.separator,
      overflow: 'hidden' as const,
    },
    suggestion: {
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
      borderBottomWidth: 1,
      borderBottomColor: colors.separator,
    },
    suggestionPressed: {
      opacity: 0.88,
    },
    suggestionText: {
      fontSize: 15,
      color: colors.labelPrimary,
    },
  }));

  useEffect(() => {
    setRoleTypes(getWorkerRoleTypes(workerProfile));
    if (workerProfile?.city) setCityQuery(workerProfile.city.trim());
    if (workerProfile?.province) {
      setProvince(workerProfile.province as ProvinceCode);
    }
  }, [workerProfile]);

  // City suggestions (Mapbox places). Picking one normalizes the city name,
  // sets the province, and keeps matching consistent across workers.
  useEffect(() => {
    if (pickedPlace || cityQuery.trim().length < 3) {
      setPlaceSuggestions([]);
      return;
    }

    const timer = setTimeout(() => {
      setIsSearchingPlaces(true);
      void searchPlaces(cityQuery)
        .then((results) =>
          setPlaceSuggestions(
            results.map((item) => ({
              id: item.id,
              label: item.label,
              parsed: parseMapboxPlace(item.feature),
            })),
          ),
        )
        .catch(() => setPlaceSuggestions([]))
        .finally(() => setIsSearchingPlaces(false));
    }, 300);

    return () => clearTimeout(timer);
  }, [cityQuery, pickedPlace]);

  const handleCityQueryChange = (text: string) => {
    setCityQuery(text);
    if (pickedPlace && text.trim() !== pickedPlace.city) {
      setPickedPlace(null);
    }
  };

  const handlePickPlace = (place: ParsedPlace) => {
    setPickedPlace(place);
    setCityQuery(place.city);
    setPlaceSuggestions([]);
    if ((PROVINCE_OPTIONS as readonly { value: string }[]).some((o) => o.value === place.province)) {
      setProvince(place.province as ProvinceCode);
    }
  };

  if (isAuthReady && !user) {
    return <Redirect href="/(onboarding)/welcome" />;
  }

  if (isAuthReady && profile?.role && profile.role !== 'worker') {
    return <Redirect href="/(onboarding)/role" />;
  }

  const continueAfter = async () => {
    await refreshProfile(user!.id);
    await refreshWorkerProfile();
    await handleAuthSuccess(refreshProfile, completeOnboarding, user!.id);
  };

  const handleContinue = async () => {
    if (!user?.id || isSubmitting) return;
    if (roleTypes.length === 0) {
      setFormError('Pick at least one role so we can match the right openings.');
      return;
    }
    if (!cityQuery.trim()) {
      setFormError('Add your city so we can show nearby openings.');
      return;
    }

    setIsSubmitting(true);
    setFormError(null);
    try {
      await save({
        role_types: roleTypes,
        city: pickedPlace?.city ?? cityQuery.trim(),
        province: pickedPlace?.province ?? province,
        // Coordinates from the picked place enable distance-based matching later;
        // manual entries leave whatever coordinates were already on file.
        ...(pickedPlace
          ? { latitude: pickedPlace.latitude, longitude: pickedPlace.longitude }
          : {}),
      });
      await clearWorkerPostAuthCaptureSkip(user.id, 'location');
      await continueAfter();
    } catch (error) {
      const message = getAuthErrorMessage(error);
      setFormError(message);
      if (Platform.OS !== 'web') {
        Alert.alert('Could not save', message);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSkip = async () => {
    if (!user?.id || isSubmitting) return;
    setIsSubmitting(true);
    setFormError(null);
    try {
      await markWorkerPostAuthCaptureSkipped(user.id, 'location');
      await continueAfter();
    } catch (error) {
      const message = getAuthErrorMessage(error);
      setFormError(message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <OnboardingShell
      webLayout="centeredDecision"
      footer={
        <View style={styles.footer}>
          <OnboardingButton
            label={isSubmitting ? 'Saving…' : 'Continue'}
            disabled={isSubmitting || !canContinue}
            onPress={() => void handleContinue()}
          />
          <OnboardingButton
            label="Skip for now"
            variant="ghost"
            disabled={isSubmitting}
            onPress={() => void handleSkip()}
          />
          <Text style={styles.footnote}>You can update this anytime in Profile.</Text>
        </View>
      }>
      <Animated.View entering={enterFadeUp(AUTH_STAGGER.header, reducedMotion)}>
        <AuthScreenHeader
          title="Your role and area"
          subtitle="Tell us what you do and where you’re based so we show matching jobs and fill-ins."
          onBack={() => router.back()}
        />
      </Animated.View>
      <Animated.View entering={enterFadeUp(AUTH_STAGGER.form, reducedMotion)} style={styles.form}>
        <FormErrorBanner message={formError} />
        <Text style={styles.sectionLabel}>Role</Text>
        <ChipSelector
          options={[...ROLE_TYPE_OPTIONS]}
          selected={roleTypes}
          multiple
          onChange={(value) => setRoleTypes(value as RoleType[])}
          accent="secondary"
        />
        <Text style={styles.sectionLabel}>Area</Text>
        <AuthField
          label="City"
          placeholder="Start typing your city"
          autoCapitalize="words"
          value={cityQuery}
          onChangeText={handleCityQueryChange}
          editable={!isSubmitting}
          validated={Boolean(pickedPlace)}
        />
        {isSearchingPlaces ? <ActivityIndicator color={colors.primary} /> : null}
        {placeSuggestions.length > 0 ? (
          <View style={styles.suggestions}>
            {placeSuggestions.map((item) => (
              <Pressable
                key={item.id}
                accessibilityRole="button"
                accessibilityLabel={item.label}
                onPress={() => handlePickPlace(item.parsed)}
                style={({ pressed }) => [
                  styles.suggestion,
                  pressed && styles.suggestionPressed,
                ]}>
                <Text style={styles.suggestionText}>{item.label}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
        <ChipSelector
          options={[...PROVINCE_OPTIONS]}
          selected={province}
          multiple={false}
          onChange={(value) => setProvince(value as ProvinceCode)}
          accent="secondary"
        />
      </Animated.View>
    </OnboardingShell>
  );
}
