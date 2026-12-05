import { getErrorMessage, isClinicBillingLimitError } from '@chairside/api';
import { FILL_IN_PRICE_CAD } from '@chairside/config';
import { useCallback, useRef, useState } from 'react';
import { Alert } from 'react-native';

import {
  ClinicUpgradePrompt,
  getClinicUpgradePromptMessage,
  getClinicUpgradePromptTitle,
  type ClinicUpgradeReason,
} from '@/components/billing/ClinicUpgradePrompt';
import { useClinicBilling } from '@/contexts/ClinicBillingContext';

/** Plan-gated upsells are retired — only fill-in credit purchase remains. */
const noop = () => {};

export function useClinicUpgradePrompt() {
  const {
    billing,
    isBillingReady,
    refreshBilling,
    isHealingSubscription,
    revenueCatPlan,
    fillInCreditPackage,
    purchaseFillInCredit,
    isPurchasing,
  } = useClinicBilling();
  const [reason, setReason] = useState<ClinicUpgradeReason | null>(null);
  /** Runs once after a fill-in credit purchase is granted (e.g. to post the fill-in the clinic was creating). */
  const onPurchasedRef = useRef<(() => void) | null>(null);

  const closeUpgradePrompt = useCallback(() => {
    onPurchasedRef.current = null;
    setReason(null);
  }, []);

  const showPublishUpgrade = useCallback(
    (publishType: 'role' | 'fill-in' = 'role', options?: { onPurchased?: () => void }) => {
      // Roles are free and unlimited; only fill-in credits prompt a purchase.
      if (publishType !== 'fill-in') return;
      onPurchasedRef.current = options?.onPurchased ?? null;
      setReason('publish_fill_in');
    },
    [],
  );

  const handleBillingError = useCallback((error: unknown): boolean => {
    const message = getErrorMessage(error, '');
    if (!message || !isClinicBillingLimitError(message)) return false;

    const normalized = message.toLowerCase();
    if (normalized.includes('fill-in limit') || normalized.includes('no fill-in credits left')) {
      setReason('publish_fill_in');
      return true;
    }
    // Other former plan gates are unlocked — surface the server message instead of a subscribe CTA.
    return false;
  }, []);

  /**
   * Buys one fill-in credit. Resolves true once the credit is granted, false if the purchase
   * went through but the grant has not shown up yet. Throws on cancel or failure.
   */
  const buyFillInCredit = useCallback(async (): Promise<boolean> => {
    return purchaseFillInCredit();
  }, [purchaseFillInCredit]);

  const plan = billing?.plan ?? 'free';
  const planFamily = billing?.planFamily ?? 'clinic';

  const promptTitle = reason ? getClinicUpgradePromptTitle(reason) : 'Upgrade';
  const promptMessage = reason
    ? getClinicUpgradePromptMessage(reason, {
        plan,
        planFamily,
        maxLocations: billing?.maxLocations,
      })
    : '';

  // Fill-ins are pay-per-post: the primary action buys one credit instead of opening plans.
  const fillInPrimaryAction =
    reason === 'publish_fill_in' && fillInCreditPackage
      ? {
          label: `Buy a fill-in (CA$${FILL_IN_PRICE_CAD})`,
          onPress: () => {
            void buyFillInCredit()
              .then((granted) => {
                const next = onPurchasedRef.current;
                onPurchasedRef.current = null;
                setReason(null);
                if (granted) {
                  next?.();
                } else {
                  Alert.alert(
                    'Purchase processing',
                    'Your purchase went through. The credit can take a moment to appear. Try posting again shortly.',
                  );
                }
              })
              .catch(() => {
                // Cancelled or failed: keep the prompt open. Errors surface through billingError.
              });
          },
        }
      : reason === 'publish_fill_in'
        ? {
            label: 'Got it',
            onPress: closeUpgradePrompt,
          }
        : undefined;

  const upgradePrompt = (
    <ClinicUpgradePrompt
      visible={reason != null}
      title={promptTitle}
      message={promptMessage}
      onClose={closeUpgradePrompt}
      primaryAction={fillInPrimaryAction}
    />
  );

  return {
    billing,
    isBillingReady,
    isHealingSubscription,
    revenueCatPlan,
    refreshBilling,
    upgradePrompt,
    closeUpgradePrompt,
    showPublishUpgrade,
    showOutreachUpgrade: noop,
    showSmsUpgrade: noop,
    showScreeningUpgrade: noop,
    showScreeningCapUpgrade: noop,
    showHiringInsightsUpgrade: noop,
    showBulkOutreachUpgrade: noop,
    showCrmUpgrade: noop,
    showPdfExportUpgrade: noop,
    showGeneralMessagingUpgrade: noop,
    showAddLocationUpgrade: noop,
    handleBillingError,
    fillInCreditPackage,
    buyFillInCredit,
    isPurchasingFillIn: isPurchasing,
  };
}
