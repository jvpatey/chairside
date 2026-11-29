import { getFillInPricingState, type FillInPricingState } from '@chairside/api';
import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';

/**
 * Per-post fill-in pricing for the clinic (or one location of a group).
 * This is the source of truth for the posting gate. The legacy billing flag
 * `canPublishFillIn` is not used for fill-ins.
 *
 * Refreshes whenever the screen gains focus, so a post or purchase elsewhere shows up on return.
 */
export function useFillInPostingState(locationId: string | null, enabled = true) {
  const [state, setState] = useState<FillInPricingState | null>(null);
  const requestRef = useRef(0);

  const refresh = useCallback(async (): Promise<FillInPricingState | null> => {
    if (!enabled) {
      setState(null);
      return null;
    }

    const request = ++requestRef.current;
    try {
      const next = await getFillInPricingState(locationId);
      if (request === requestRef.current) setState(next);
      return next;
    } catch {
      // The database trigger still blocks an unpaid publish, so a failed read is not fatal.
      return null;
    }
  }, [enabled, locationId]);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  return { state, refresh };
}
