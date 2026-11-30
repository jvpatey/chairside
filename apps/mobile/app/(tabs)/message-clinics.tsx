import { Redirect } from 'expo-router';

import { WORKER_HOME } from '@/lib/routing';

/** In-app messaging has been removed; keep old links from landing on a dead screen. */
export default function WorkerMessagingRemovedRedirect() {
  return <Redirect href={WORKER_HOME} />;
}
