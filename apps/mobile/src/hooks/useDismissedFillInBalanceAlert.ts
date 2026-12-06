import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState } from 'react';

const STORAGE_KEY_PREFIX = 'fill_in_balance_alert_dismissed:';

function storageKey(clinicId: string) {
  return `${STORAGE_KEY_PREFIX}${clinicId}`;
}

/** Stable key for the current free/credit balance — re-show the banner when it changes. */
export function fillInBalanceDismissKey(
  state: { freeRemaining: number; creditBalance: number } | null | undefined,
): string | null {
  if (!state) return null;
  return `${state.freeRemaining}:${state.creditBalance}`;
}

/**
 * Remembers when a clinic dismisses the fill-in balance banner.
 * Dismissal is tied to the current free/credit counts so the banner returns
 * after the balance changes (e.g. they use a free fill-in or buy a credit).
 */
export function useDismissedFillInBalanceAlert(
  clinicId: string | null | undefined,
  balanceKey: string | null,
) {
  const [dismissedKey, setDismissedKey] = useState<string | null>(null);

  useEffect(() => {
    if (!clinicId || !balanceKey) {
      setDismissedKey(null);
      return;
    }

    let cancelled = false;
    const key = storageKey(clinicId);

    void AsyncStorage.getItem(key)
      .then((value) => {
        if (!cancelled) setDismissedKey(value);
      })
      .catch(() => {
        if (!cancelled) setDismissedKey(null);
      });

    return () => {
      cancelled = true;
    };
  }, [balanceKey, clinicId]);

  const dismiss = useCallback(() => {
    if (!clinicId || !balanceKey) return;
    setDismissedKey(balanceKey);
    void AsyncStorage.setItem(storageKey(clinicId), balanceKey).catch(() => {});
  }, [balanceKey, clinicId]);

  const dismissed = Boolean(balanceKey && dismissedKey === balanceKey);

  return { dismissed, dismiss };
}
