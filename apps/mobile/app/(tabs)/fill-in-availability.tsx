import { router, useLocalSearchParams } from 'expo-router';

import { ProfileDetailScreen } from '@/components/profile/ProfileDetailScreen';
import { TextAlertsSettingsView } from '@/components/text-alerts/TextAlertsSettingsView';
import {
  navigateToWorkerProfileHub,
  WORKER_FILLINS,
} from '@/lib/routing';

export default function FillInAvailabilityScreen() {
  const { returnTo } = useLocalSearchParams<{ returnTo?: string }>();
  const fromProfile = returnTo === 'profile';

  return (
    <ProfileDetailScreen
      title="Text alerts"
      subtitle="We’ll text you when a fill-in opens nearby."
      accent="primary"
      onBack={() => {
        if (fromProfile) {
          navigateToWorkerProfileHub(router);
          return;
        }
        router.replace(WORKER_FILLINS);
      }}>
      <TextAlertsSettingsView role="worker" />
    </ProfileDetailScreen>
  );
}
