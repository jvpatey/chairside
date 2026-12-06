import { getShiftPost } from '@chairside/api';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';

import { FillInCoveragePanel } from '@/components/clinic/FillInCoveragePanel';
import { HiringCelebrationModal } from '@/components/celebration/HiringCelebrationModal';
import { useClinicProfile } from '@/contexts/ClinicProfileContext';
import { useHiringCelebration } from '@/hooks/useHiringCelebration';
import { isPastShiftDate, type FillInsListMode } from '@/lib/fillInFilters';
import { navigateAfterFillInSave, type FillInReturnTarget } from '@/lib/routing';

export default function ClinicShiftApplicationsScreen() {
  const { clinicId } = useClinicProfile();
  const { shiftId, returnTo } = useLocalSearchParams<{
    shiftId?: string;
    returnTo?: FillInReturnTarget;
  }>();
  const resolvedShiftId = typeof shiftId === 'string' ? shiftId : '';
  const resolvedReturnTo = (
    typeof returnTo === 'string' ? returnTo : 'fill-ins-tab'
  ) as FillInReturnTarget;
  const [listMode, setListMode] = useState<FillInsListMode>('active');
  const {
    celebrationVisible,
    celebrationPayload,
    showCelebration,
    closeCelebration,
  } = useHiringCelebration();

  useEffect(() => {
    let cancelled = false;
    if (!clinicId || !resolvedShiftId) {
      setListMode('active');
      return;
    }
    void getShiftPost(clinicId, resolvedShiftId)
      .then((shift) => {
        if (cancelled || !shift) return;
        if (shift.status === 'draft') {
          setListMode('drafts');
          return;
        }
        if (
          shift.status === 'filled' ||
          shift.status === 'closed' ||
          isPastShiftDate(shift.shift_date)
        ) {
          setListMode('history');
          return;
        }
        setListMode('active');
      })
      .catch(() => {
        if (!cancelled) setListMode('active');
      });
    return () => {
      cancelled = true;
    };
  }, [clinicId, resolvedShiftId]);

  const goBack = useCallback(() => {
    navigateAfterFillInSave(router, resolvedReturnTo);
  }, [resolvedReturnTo]);

  if (!resolvedShiftId) {
    return null;
  }

  return (
    <>
      <FillInCoveragePanel
        shiftId={resolvedShiftId}
        listMode={listMode}
        returnTo={resolvedReturnTo}
        onBack={goBack}
        onConfirmed={(payload) => showCelebration(payload)}
      />
      <HiringCelebrationModal
        visible={celebrationVisible}
        payload={celebrationPayload}
        onClose={() => {
          void closeCelebration();
        }}
      />
    </>
  );
}
