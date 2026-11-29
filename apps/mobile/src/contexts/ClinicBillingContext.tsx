import {
  ensureClinicBillingSession,
  getClinicBillingState,
  getFillInPricingState,
  isAlreadySubscribedPurchaseError,
  isPaidClinicPlan,
  syncClinicSubscriptionFromRevenueCat,
  type ClinicBillingState,
  type FillInPricingState,
} from '@chairside/api';
import {
  CLINIC_PLAN_LABELS,
  type ClinicPlan,
} from '@chairside/config';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Platform } from 'react-native';

import type {
  BillingCycle,
  BillingOfferings,
  BillingPackage,
  FillInCreditPackage,
} from '@/lib/billingOfferings';
import { resolveActiveBillingDetails } from '@/lib/billingOfferings';
import { useAuth } from '@/contexts/AuthContext';
import { useClinicProfile } from '@/contexts/ClinicProfileContext';
import {
  configureRevenueCat,
  getActiveSubscriptionProductId,
  getBillingOfferings,
  getCurrentClinicPlan,
  getFillInCreditPackage,
  logOutRevenueCat,
  openSubscriptionManagement,
  purchaseBillingPackage,
  purchaseFillInCredit as purchaseFillInCreditPackage,
  restoreRevenueCatPurchases,
} from '@/lib/revenueCat';
import { isRevenueCatConfigured, isWebRevenueCatConfigured } from '@/lib/revenueCatEnv';

type ClinicBillingContextValue = {
  billing: ClinicBillingState | null;
  isBillingReady: boolean;
  isRefreshing: boolean;
  isHealingSubscription: boolean;
  offerings: BillingOfferings | null;
  revenueCatPlan: ClinicPlan | null;
  activeBillingCycle: BillingCycle | null;
  activePriceLabel: string | null;
  refreshBilling: (options?: { forceSubscriptionSync?: boolean }) => Promise<void>;
  purchasePackage: (purchasePackage: BillingPackage) => Promise<ClinicPlan | null>;
  /** Per-post fill-in state: free posts left and paid credit balance. Owners only. */
  fillInPricing: FillInPricingState | null;
  fillInCreditPackage: FillInCreditPackage | null;
  refreshFillInPricing: () => Promise<FillInPricingState | null>;
  /** Buys one fill-in credit and waits (briefly) for the webhook to grant it. */
  /** Resolves true only once the webhook has granted the credit to the balance. */
  purchaseFillInCredit: () => Promise<boolean>;
  restorePurchases: () => Promise<void>;
  manageSubscription: () => Promise<void>;
  isPurchasing: boolean;
  isRestoring: boolean;
  isManagingSubscription: boolean;
  billingError: string | null;
  isNativeBillingAvailable: boolean;
  isWebBillingAvailable: boolean;
  isPurchaseBillingAvailable: boolean;
  canManageSubscription: boolean;
};

const ClinicBillingContext = createContext<ClinicBillingContextValue | null>(null);

/**
 * Fallback when billing cannot be loaded. Plans/limits are unlimited for now (see migration
 * 143_unlimited_plans_interim), so the fallback must not re-impose free-tier limits.
 */
const DEFAULT_BILLING: ClinicBillingState = {
  plan: 'free',
  planFamily: 'clinic',
  accountType: 'individual',
  status: 'active',
  activeRoleCount: 0,
  activeRoleLimit: null,
  activeFillInCount: 0,
  activeFillInLimit: null,
  canPublishRole: true,
  canPublishFillIn: true,
  activeOpportunityCount: 0,
  activeOpportunityLimit: null,
  canPublishOpportunity: true,
  canUseFillInOutreach: true,
  canUseFillInSms: true,
  hasPriorityListing: false,
  canUseScreeningQuestions: true,
  canUseCrmFollowups: true,
  canUseApplicationPdfExport: true,
  canUseClinicDiscover: true,
  canUseGeneralCandidateMessaging: true,
  canUseBulkOutreach: true,
  canUseHiringInsights: true,
  customScreeningLimit: null,
  locationCount: 0,
  maxLocations: null,
  canAddLocation: true,
  currentPeriodEnd: null,
};

function isPaidBillingState(state: ClinicBillingState | null | undefined): boolean {
  return Boolean(state && isPaidClinicPlan(state.plan) && state.status !== 'expired');
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function ClinicBillingProvider({ children }: { children: ReactNode }) {
  const { profile } = useAuth();
  const { clinicId: organizationClinicId, isClinicProfileReady, isOwner } = useClinicProfile();
  const isClinic = profile?.role === 'clinic';
  /** Billing attaches to the organization id (one login per clinic or group). */
  const clinicId = isClinic ? organizationClinicId ?? undefined : undefined;

  const [billing, setBilling] = useState<ClinicBillingState | null>(null);
  const [offerings, setOfferings] = useState<BillingOfferings | null>(null);
  const [revenueCatPlan, setRevenueCatPlan] = useState<ClinicPlan | null>(null);
  const [activeBillingCycle, setActiveBillingCycle] = useState<BillingCycle | null>(null);
  const [activePriceLabel, setActivePriceLabel] = useState<string | null>(null);
  const [isBillingReady, setIsBillingReady] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isHealingSubscription, setIsHealingSubscription] = useState(false);
  const [isPurchasing, setIsPurchasing] = useState(false);
  const [isRestoring, setIsRestoring] = useState(false);
  const [isManagingSubscription, setIsManagingSubscription] = useState(false);
  const [billingError, setBillingError] = useState<string | null>(null);
  const [canManageSubscription, setCanManageSubscription] = useState(false);
  const [fillInPricing, setFillInPricing] = useState<FillInPricingState | null>(null);
  const [fillInCreditPackage, setFillInCreditPackage] = useState<FillInCreditPackage | null>(null);
  const refreshGenerationRef = useRef(0);
  const billingRef = useRef<ClinicBillingState | null>(null);
  /** Avoid hammering revenuecat-sync on every visibility refresh for the same desync. */
  const healedDesyncKeyRef = useRef<string | null>(null);

  const isNativeBillingAvailable = Platform.OS !== 'web' && isRevenueCatConfigured();
  const isWebBillingAvailable = Platform.OS === 'web' && isWebRevenueCatConfigured();
  const isPurchaseBillingAvailable = isNativeBillingAvailable || isWebBillingAvailable;

  const refreshFillInPricing = useCallback(async (): Promise<FillInPricingState | null> => {
    if (!clinicId || !isOwner) {
      setFillInPricing(null);
      setFillInCreditPackage(null);
      return null;
    }

    try {
      const [pricing, creditPackage] = await Promise.all([
        getFillInPricingState(),
        isPurchaseBillingAvailable ? getFillInCreditPackage() : Promise.resolve(null),
      ]);
      setFillInPricing(pricing);
      setFillInCreditPackage(creditPackage);
      return pricing;
    } catch (error) {
      setBillingError(error instanceof Error ? error.message : 'Could not load fill-in pricing.');
      return null;
    }
  }, [clinicId, isOwner, isPurchaseBillingAvailable]);

  useEffect(() => {
    billingRef.current = billing;
  }, [billing]);

  const refreshBilling = useCallback(async (options?: { forceSubscriptionSync?: boolean }) => {
    if (!clinicId) {
      setBilling(null);
      setOfferings(null);
      setRevenueCatPlan(null);
      setActiveBillingCycle(null);
      setActivePriceLabel(null);
      setCanManageSubscription(false);
      setIsHealingSubscription(false);
      healedDesyncKeyRef.current = null;
      setIsBillingReady(true);
      return;
    }

    const generation = ++refreshGenerationRef.current;
    setIsRefreshing(true);
    setBillingError(null);

    const isStale = () => generation !== refreshGenerationRef.current;

    try {
      if (isPurchaseBillingAvailable) {
        await configureRevenueCat(clinicId);

        let nextBilling: ClinicBillingState;
        try {
          nextBilling = await getClinicBillingState(clinicId);
        } catch (error) {
          if (isStale()) return;
          setBillingError(error instanceof Error ? error.message : 'Could not load billing.');
          if (!isPaidBillingState(billingRef.current)) {
            setBilling(DEFAULT_BILLING);
          }
          return;
        }

        if (isStale()) return;

        let nextOfferings: BillingOfferings | null = null;
        let nextRevenueCatPlan: ClinicPlan | null = null;
        let nextActiveBillingCycle: BillingCycle | null = null;
        let nextActivePriceLabel: string | null = null;
        let revenueCatLoadFailed = false;

        try {
          const [offeringsResult, planResult, productIdResult] = await Promise.all([
            getBillingOfferings(),
            getCurrentClinicPlan(),
            getActiveSubscriptionProductId(),
          ]);
          nextOfferings = offeringsResult;
          nextRevenueCatPlan = planResult;
          const activeDetails = resolveActiveBillingDetails(productIdResult, offeringsResult);
          nextActiveBillingCycle = activeDetails?.billingCycle ?? null;
          nextActivePriceLabel = activeDetails?.priceLabel ?? null;
        } catch (error) {
          revenueCatLoadFailed = true;
          if (isStale()) return;
          setBillingError(
            error instanceof Error ? error.message : 'Could not load subscription offerings.',
          );
        }

        if (isStale()) return;

        const desyncKey =
          nextRevenueCatPlan != null && isPaidClinicPlan(nextRevenueCatPlan)
            ? `${clinicId}:${nextRevenueCatPlan}`
            : null;
        const shouldHealDesync =
          isOwner &&
          desyncKey != null &&
          nextBilling.plan === 'free' &&
          (options?.forceSubscriptionSync || healedDesyncKeyRef.current !== desyncKey);

        if (shouldHealDesync && desyncKey) {
          setIsHealingSubscription(true);
          healedDesyncKeyRef.current = desyncKey;
          try {
            await syncClinicSubscriptionFromRevenueCat();
            if (isStale()) return;
            nextBilling = await getClinicBillingState(clinicId);
            if (isPaidClinicPlan(nextBilling.plan)) {
              healedDesyncKeyRef.current = null;
            }
          } catch (error) {
            if (isStale()) return;
            setBillingError(
              error instanceof Error ? error.message : 'Could not sync subscription.',
            );
          } finally {
            if (!isStale()) {
              setIsHealingSubscription(false);
            }
          }
        } else if (
          isOwner &&
          desyncKey != null &&
          nextBilling.plan === 'free' &&
          healedDesyncKeyRef.current === desyncKey
        ) {
          setIsHealingSubscription(false);
        }

        if (isStale()) return;

        setBilling(nextBilling);
        if (!revenueCatLoadFailed) {
          setOfferings(nextOfferings);
          setRevenueCatPlan(nextRevenueCatPlan);
          setActiveBillingCycle(nextActiveBillingCycle);
          setActivePriceLabel(nextActivePriceLabel);
        }
        setCanManageSubscription(
          isOwner &&
            isWebBillingAvailable &&
            nextBilling.plan !== 'free' &&
            nextBilling.status !== 'expired',
        );
      } else {
        const nextBilling = await getClinicBillingState(clinicId);
        if (isStale()) return;
        setBilling(nextBilling);
        setOfferings(null);
        setRevenueCatPlan(null);
        setActiveBillingCycle(null);
        setActivePriceLabel(null);
        setCanManageSubscription(false);
      }
    } catch (error) {
      if (isStale()) return;
      setBillingError(error instanceof Error ? error.message : 'Could not load billing.');
      if (!isPaidBillingState(billingRef.current)) {
        setBilling(DEFAULT_BILLING);
      }
    } finally {
      if (!isStale()) {
        setIsRefreshing(false);
        setIsBillingReady(true);
      }
    }
  }, [clinicId, isOwner, isPurchaseBillingAvailable, isWebBillingAvailable]);

  useEffect(() => {
    if (isClinic && !isClinicProfileReady) {
      setIsBillingReady(false);
      return;
    }
    setIsBillingReady(false);
    void refreshBilling();
    void refreshFillInPricing();
  }, [isClinic, isClinicProfileReady, refreshBilling, refreshFillInPricing]);

  const purchaseFillInCredit = useCallback(async (): Promise<boolean> => {
    if (!clinicId || !isOwner || !isPurchaseBillingAvailable || !fillInCreditPackage) return false;

    setIsPurchasing(true);
    setBillingError(null);
    try {
      await ensureClinicBillingSession();
      const balanceBefore = fillInPricing?.creditBalance ?? 0;
      await purchaseFillInCreditPackage(fillInCreditPackage);

      // The RevenueCat webhook grants the credit asynchronously, so poll briefly.
      let granted = false;
      for (let attempt = 0; attempt < 10; attempt += 1) {
        const latest = await refreshFillInPricing();
        if (latest && latest.creditBalance > balanceBefore) {
          granted = true;
          break;
        }
        await sleep(1500);
      }
      return granted;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Purchase failed.';
      if (!message.toLowerCase().includes('cancel')) {
        setBillingError(message);
      }
      throw error;
    } finally {
      setIsPurchasing(false);
    }
  }, [
    clinicId,
    fillInCreditPackage,
    fillInPricing?.creditBalance,
    isOwner,
    isPurchaseBillingAvailable,
    refreshFillInPricing,
  ]);

  useEffect(() => {
    if (!clinicId) {
      void logOutRevenueCat();
    }
  }, [clinicId]);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void refreshBilling();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [refreshBilling]);

  const purchasePackage = useCallback(
    async (purchasePackageArg: BillingPackage): Promise<ClinicPlan | null> => {
      if (!clinicId || !isPurchaseBillingAvailable || !isOwner) return null;

      setIsPurchasing(true);
      setBillingError(null);
      try {
        await ensureClinicBillingSession();
        const nextPlan = await purchaseBillingPackage(purchasePackageArg);
        setRevenueCatPlan(nextPlan);
        await syncClinicSubscriptionFromRevenueCat();
        await refreshBilling();
        return nextPlan;
      } catch (error) {
        if (isAlreadySubscribedPurchaseError(error)) {
          try {
            setIsHealingSubscription(true);
            healedDesyncKeyRef.current = null;
            const synced = await syncClinicSubscriptionFromRevenueCat();
            setRevenueCatPlan(synced.plan);
            await refreshBilling({ forceSubscriptionSync: true });
            setBillingError(null);
            return synced.plan;
          } catch (syncError) {
            setBillingError(
              syncError instanceof Error ? syncError.message : 'Could not sync subscription.',
            );
            throw syncError;
          } finally {
            setIsHealingSubscription(false);
          }
        }

        const message = error instanceof Error ? error.message : 'Purchase failed.';
        if (!message.toLowerCase().includes('cancel')) {
          setBillingError(message);
        }
        throw error;
      } finally {
        setIsPurchasing(false);
      }
    },
    [clinicId, isOwner, isPurchaseBillingAvailable, refreshBilling],
  );

  const restorePurchases = useCallback(async () => {
    if (!clinicId || !isPurchaseBillingAvailable || !isOwner) return;

    setIsRestoring(true);
    setBillingError(null);
    try {
      await ensureClinicBillingSession();
      await configureRevenueCat(clinicId);
      const nextPlan = await restoreRevenueCatPurchases();
      setRevenueCatPlan(nextPlan);
      healedDesyncKeyRef.current = null;
      await syncClinicSubscriptionFromRevenueCat();
      await refreshBilling({ forceSubscriptionSync: true });
    } catch (error) {
      setBillingError(error instanceof Error ? error.message : 'Could not restore purchases.');
      throw error;
    } finally {
      setIsRestoring(false);
    }
  }, [clinicId, isOwner, isPurchaseBillingAvailable, refreshBilling]);

  const manageSubscription = useCallback(async () => {
    if (!clinicId || !isWebBillingAvailable || !isOwner) return;

    setIsManagingSubscription(true);
    setBillingError(null);
    try {
      await ensureClinicBillingSession();
      const opened = await openSubscriptionManagement();
      if (!opened) {
        setBillingError('Subscription management is not available for this account yet.');
        return;
      }

      // Portal opens in another tab; sync current RC state now and again on visibility return.
      try {
        healedDesyncKeyRef.current = null;
        await syncClinicSubscriptionFromRevenueCat();
        await refreshBilling({ forceSubscriptionSync: true });
      } catch (syncError) {
        setBillingError(
          syncError instanceof Error ? syncError.message : 'Could not sync subscription.',
        );
      }
    } catch (error) {
      setBillingError(
        error instanceof Error ? error.message : 'Could not open subscription management.',
      );
      throw error;
    } finally {
      setIsManagingSubscription(false);
    }
  }, [clinicId, isOwner, isWebBillingAvailable, refreshBilling]);

  const value = useMemo<ClinicBillingContextValue>(
    () => ({
      billing,
      isBillingReady,
      isRefreshing,
      isHealingSubscription,
      offerings: isOwner ? offerings : null,
      revenueCatPlan,
      activeBillingCycle: isOwner ? activeBillingCycle : null,
      activePriceLabel: isOwner ? activePriceLabel : null,
      refreshBilling,
      purchasePackage,
      fillInPricing: isOwner ? fillInPricing : null,
      fillInCreditPackage: isOwner ? fillInCreditPackage : null,
      refreshFillInPricing,
      purchaseFillInCredit,
      restorePurchases,
      manageSubscription,
      isPurchasing,
      isRestoring,
      isManagingSubscription,
      billingError,
      isNativeBillingAvailable: isOwner && isNativeBillingAvailable,
      isWebBillingAvailable: isOwner && isWebBillingAvailable,
      isPurchaseBillingAvailable: isOwner && isPurchaseBillingAvailable,
      canManageSubscription,
    }),
    [
      activeBillingCycle,
      activePriceLabel,
      billing,
      billingError,
      canManageSubscription,
      fillInCreditPackage,
      fillInPricing,
      isBillingReady,
      isHealingSubscription,
      isManagingSubscription,
      isNativeBillingAvailable,
      isOwner,
      isPurchaseBillingAvailable,
      isPurchasing,
      isRefreshing,
      isRestoring,
      isWebBillingAvailable,
      manageSubscription,
      offerings,
      purchaseFillInCredit,
      purchasePackage,
      refreshBilling,
      refreshFillInPricing,
      restorePurchases,
      revenueCatPlan,
    ],
  );

  return <ClinicBillingContext.Provider value={value}>{children}</ClinicBillingContext.Provider>;
}

export function useClinicBilling() {
  const context = useContext(ClinicBillingContext);
  if (!context) {
    throw new Error('useClinicBilling must be used within ClinicBillingProvider');
  }
  return context;
}

export function getClinicPlanLabel(plan: ClinicPlan): string {
  return CLINIC_PLAN_LABELS[plan];
}
