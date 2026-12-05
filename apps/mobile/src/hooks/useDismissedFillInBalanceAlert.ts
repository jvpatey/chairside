import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState } from 'react';

const STORAGE_KEY_PREFIX = 'fill_in_balance_alert_dismissed:';

function storageKey(clinicId: string) {
  return `${STORAGE_KEY_PREFIX}${clinicId}`;
}

/**
 * Remembers when a clinic dismisses the "0 free left · 0 credits" banner.
 * Automatically clears the dismissal if they later gain credits or free fill-ins.
 */
export function useDismissedFillInBalanceAlert(
  clinicId: string | null | undefined,
  needsPurchase: boolean,
) {
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (!clinicId) {
      setDismissed(false);
      return;
    }

    let cancelled = false;
    const key = storageKey(clinicId);

    if (!needsPurchase) {
      setDismissed(false);
      void AsyncStorage.removeItem(key).catch(() => {});
      return;
    }

    void AsyncStorage.getItem(key)
      .then((value) => {
        if (!cancelled) setDismissed(value === 'true');
      })
      .catch(() => {
        if (!cancelled) setDismissed(false);
      });

    return () => {
      cancelled = true;
    };
  }, [clinicId, needsPurchase]);

  const dismiss = useCallback(() => {
    setDismissed(true);
    if (!clinicId) return;
    void AsyncStorage.setItem(storageKey(clinicId), 'true').catch(() => {});
  }, [clinicId]);

  return { dismissed, dismiss };
}
