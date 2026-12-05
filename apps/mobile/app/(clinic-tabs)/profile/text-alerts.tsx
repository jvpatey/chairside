import { router } from 'expo-router';

import { ProfileDetailScreen } from '@/components/profile/ProfileDetailScreen';
import { TextAlertsSettingsView } from '@/components/text-alerts/TextAlertsSettingsView';
import { navigateToClinicProfileHub } from '@/lib/routing';

export default function ClinicTextAlertsScreen() {
  return (
    <ProfileDetailScreen
      title="Text alerts"
      subtitle="Get cover requests by text, and accept or decline from SMS."
      accent="secondary"
      onBack={() => navigateToClinicProfileHub(router)}>
      <TextAlertsSettingsView role="clinic" />
    </ProfileDetailScreen>
  );
}
