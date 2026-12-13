import { getSupabaseClient } from './client';
import { getErrorMessage, getFunctionsHttpStatus, resolveFunctionErrorMessage } from './errors';

export type AdminStatsClinicLocation = {
  id: string;
  name: string;
  city: string | null;
  province: string | null;
  isActive: boolean;
  isPrimary: boolean;
  /** Purchased credits spent on this site's fill-ins (net of refunds). */
  creditsSpent: number;
  /** Free fill-ins used at this site (net of refunds). */
  freeFillInsUsed: number;
  freeAllowance: number;
};

export type AdminStatsClinicRow = {
  id: string;
  clinicName: string;
  email: string | null;
  accountType: 'individual' | 'group' | string;
  /** Current fill-in credit balance (purchases − spends + refunds). */
  creditBalance: number;
  /** Purchased credits granted (ledger `purchase` deltas). */
  creditsPurchased: number;
  /** Purchased credits used on fill-ins (spend − refund), org-wide. */
  creditsSpent: number;
  /** Free fill-ins used (net of refunds), org-wide. */
  freeFillInsUsed: number;
  freeAllowance: number;
  signedUpAt: string | null;
  lastSignInAt: string | null;
  /** Group sites (empty for individuals). */
  locations: AdminStatsClinicLocation[];
};

export type AdminStatsFilledPlacement = {
  id: string;
  kind: 'fill_in' | 'role';
  clinicId: string | null;
  locationId: string | null;
  clinicName: string;
  locationName: string | null;
  title: string;
  /** Coverage date for fill-ins; null for roles. */
  shiftDate: string | null;
  /** When the posting was marked filled. */
  filledAt: string;
  isSourced: boolean;
};

export type AdminStatsProfessionalRow = {
  id: string;
  name: string;
  email: string | null;
  roles: string[];
  smsOptIn: boolean;
  signedUpAt: string | null;
  lastSignInAt: string | null;
};

export type AdminStatsPayload = {
  generatedAt: string;
  product: {
    model: 'fill_in_credits';
    creditPriceCad: number;
    freeAllowance: number;
  };
  kpis: {
    professionals: number;
    clinics: number;
    signups7d: number;
    signups30d: number;
    liveClinicFillIns: number;
    liveSourcedFillIns: number;
    filledClinicFillIns: number;
    filledSourcedFillIns: number;
    openClinicRoles: number;
    openSourcedRoles: number;
    filledClinicRoles: number;
    filledSourcedRoles: number;
    creditsPurchased: number;
    creditsOutstanding: number;
    creditsSpent: number;
    freeFillInsUsed: number;
    smsOptedInProfessionals: number;
  };
  professionalsByRole: Array<{ role: string; count: number }>;
  accountTypeMix: Array<{ accountType: string; count: number }>;
  clinics: AdminStatsClinicRow[];
  professionals: AdminStatsProfessionalRow[];
  filledPlacements: AdminStatsFilledPlacement[];
};

export class AdminStatsForbiddenError extends Error {
  constructor(message = 'Forbidden') {
    super(message);
    this.name = 'AdminStatsForbiddenError';
  }
}

export async function fetchAdminStats(): Promise<AdminStatsPayload> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.functions.invoke('admin-stats');

  const status = getFunctionsHttpStatus(error);
  if (status === 403) {
    throw new AdminStatsForbiddenError(
      (await resolveFunctionErrorMessage(error, data)) ?? 'Forbidden',
    );
  }

  if (error) {
    throw new Error(
      (await resolveFunctionErrorMessage(error, data)) ??
        getErrorMessage(error, 'Could not load admin stats.'),
    );
  }

  if (data && typeof data === 'object' && 'error' in data && data.error) {
    const message = String(data.error);
    if (message.toLowerCase().includes('forbidden')) {
      throw new AdminStatsForbiddenError(message);
    }
    throw new Error(message);
  }

  return data as AdminStatsPayload;
}

/** Typed confirmation for accounts with no email on file. */
export const ADMIN_DELETE_NO_EMAIL_CONFIRMATION = 'DELETE';

/**
 * Platform admin only. `confirmation` must be the target account's email
 * (or `ADMIN_DELETE_NO_EMAIL_CONFIRMATION` when it has none); the server re-checks it.
 */
export async function adminDeleteAccount(params: {
  userId: string;
  confirmation: string;
}): Promise<void> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.functions.invoke('admin-delete-account', {
    body: { userId: params.userId, confirmation: params.confirmation },
  });

  if (getFunctionsHttpStatus(error) === 403) {
    throw new AdminStatsForbiddenError(
      (await resolveFunctionErrorMessage(error, data)) ?? 'Forbidden',
    );
  }

  if (error) {
    throw new Error(
      (await resolveFunctionErrorMessage(error, data)) ??
        getErrorMessage(error, 'Could not delete account.'),
    );
  }

  if (data && typeof data === 'object' && 'error' in data && data.error) {
    throw new Error(String(data.error));
  }
}
