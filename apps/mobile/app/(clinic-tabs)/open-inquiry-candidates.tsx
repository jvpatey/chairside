import { Redirect } from 'expo-router';

import { CLINIC_HOME } from '@/lib/routing';

/** In-app messaging has been removed; keep old links from landing on a dead screen. */
export default function ClinicMessagingRemovedRedirect() {
  return <Redirect href={CLINIC_HOME} />;
}
