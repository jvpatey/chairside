import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo } from 'react';

import { WorkerShiftDetailPanel } from '@/components/worker/WorkerShiftDetailPanel';
import {
  getWorkerClinicProfileBackLabel,
  navigateAfterWorkerShift,
  parseWorkerPostingReturnParams,
} from '@/lib/routing';

export default function WorkerShiftDetailScreen() {
  const { id, returnTo, applicationId, applicationReturnTo: postingApplicationReturnTo } =
    useLocalSearchParams<{
      id?: string;
      returnTo?: string;
      applicationId?: string;
      applicationReturnTo?: string;
    }>();
  const shiftId = typeof id === 'string' ? id : '';
  const returnContext = useMemo(
    () =>
      parseWorkerPostingReturnParams({
        returnTo,
        applicationId,
        applicationReturnTo: postingApplicationReturnTo,
      }),
    [applicationId, postingApplicationReturnTo, returnTo],
  );
  const resolvedReturnTo = typeof returnTo === 'string' ? returnTo : undefined;
  const backLabel = getWorkerClinicProfileBackLabel(returnContext);

  const goBack = useCallback(() => {
    if (returnContext?.returnTo === 'application-detail') {
      navigateAfterWorkerShift(router, returnContext.returnTo, returnContext);
      return;
    }
    navigateAfterWorkerShift(router, resolvedReturnTo);
  }, [resolvedReturnTo, returnContext]);

  if (!shiftId) {
    return null;
  }

  return (
    <WorkerShiftDetailPanel
      shiftId={shiftId}
      returnTo={resolvedReturnTo}
      backLabel={backLabel}
      onBack={goBack}
    />
  );
}
