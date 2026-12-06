import { normalizePhoneToE164 } from '@chairside/config';
import type { Session, User } from '@supabase/supabase-js';

import { getSignupEmailRedirectUrl } from './authSignup';
import { getSupabaseClient } from './client';
import type { PersonNameParts } from './authDisplayName';
import { resolveFunctionErrorMessage } from './errors';
import { setClinicAccountType } from './clinicOrganization';
import { upsertClinicProfile } from './clinicProfile';
import { getProfile, updateProfileName, setProfileRole } from './profile';
import type { UserRole } from './types';
import { ensureWorkerProfileRow, upsertWorkerProfile } from './workerProfile';

export type OtpChannel = 'email' | 'phone';

export function normalizeAuthPhone(phone: string): string {
  const e164 = normalizePhoneToE164(phone);
  if (!e164) {
    throw new Error('Enter a valid 10-digit mobile number.');
  }
  return e164;
}

/** Digits-only NANP for worker_profiles.phone storage. */
export function authPhoneToStorageDigits(phoneE164: string): string | null {
  const digits = phoneE164.replace(/\D/g, '');
  if (digits.length === 11 && digits.startsWith('1')) return digits.slice(1);
  if (digits.length === 10) return digits;
  return null;
}

export async function signInWithEmailOtp(email: string, role?: UserRole) {
  const supabase = getSupabaseClient();
  const trimmed = email.trim();
  if (!trimmed) throw new Error('Enter your email.');

  const { error } = await supabase.auth.signInWithOtp({
    email: trimmed,
    options: {
      shouldCreateUser: true,
      emailRedirectTo: getSignupEmailRedirectUrl(),
      data: role ? { role } : undefined,
    },
  });

  if (error) throw error;
}

export async function verifyEmailOtp(email: string, token: string): Promise<Session> {
  const supabase = getSupabaseClient();
  const trimmedEmail = email.trim();
  const trimmedToken = token.trim();

  // New emails with "Confirm email" on use the signup template; returning users use magic-link/email.
  const types = ['email', 'signup', 'magiclink'] as const;
  let lastError: unknown = null;

  for (const type of types) {
    const { data, error } = await supabase.auth.verifyOtp({
      email: trimmedEmail,
      token: trimmedToken,
      type,
    });
    if (!error && data.session) {
      return data.session;
    }
    lastError = error;
  }

  if (lastError) throw lastError;
  throw new Error('Could not verify that code. Try again.');
}

export type SignInWithPhoneOtpOptions = {
  /**
   * When false (sign-in), never mint a new Auth user for an unknown number.
   * Sign-up keeps the default true.
   */
  createUser?: boolean;
};

export async function signInWithPhoneOtp(
  phone: string,
  role?: UserRole,
  options?: SignInWithPhoneOtpOptions,
) {
  const supabase = getSupabaseClient();
  const e164 = normalizeAuthPhone(phone);
  const createUser = options?.createUser ?? true;

  const { error } = await supabase.auth.signInWithOtp({
    phone: e164,
    options: {
      shouldCreateUser: createUser,
      data: role ? { role } : undefined,
    },
  });

  if (error) throw error;
  return e164;
}

export async function verifyPhoneOtp(phone: string, token: string): Promise<Session> {
  const supabase = getSupabaseClient();
  const e164 = normalizeAuthPhone(phone);
  const { data, error } = await supabase.auth.verifyOtp({
    phone: e164,
    token: token.trim(),
    type: 'sms',
  });

  if (error) throw error;
  if (!data.session) throw new Error('Could not verify that code. Try again.');
  return data.session;
}

function isPhoneTakenAuthError(error: unknown): boolean {
  const message =
    error && typeof error === 'object' && 'message' in error
      ? String((error as { message?: unknown }).message ?? '')
      : '';
  const lower = message.toLowerCase();
  return (
    (lower.includes('phone') &&
      (lower.includes('already') || lower.includes('registered') || lower.includes('exists'))) ||
    lower.includes('unique') ||
    lower.includes('duplicate')
  );
}

/**
 * Clears empty phone-only Auth shells that stole this number (pre-link bug),
 * or reports that the number is free / already ours.
 */
export async function reclaimAuthPhone(phone: string): Promise<'available' | 'owned' | 'reclaimed'> {
  const supabase = getSupabaseClient();
  const e164 = normalizeAuthPhone(phone);
  const { data, error } = await supabase.functions.invoke('reclaim-auth-phone', {
    body: { phone: e164, action: 'reclaim' },
  });
  const status = (data as { status?: string; error?: string } | null)?.status;
  if (!error && (status === 'available' || status === 'owned' || status === 'reclaimed')) {
    return status;
  }
  const message =
    (await resolveFunctionErrorMessage(error, data)) ??
    (data as { error?: string } | null)?.error ??
    (error instanceof Error ? error.message : null) ??
    'That number is already linked to another account.';
  throw new Error(message);
}

/**
 * After phone OTP sign-in: if this session is an empty shell but worker_profiles
 * already owns the number, delete the shell and tell the client to use email.
 */
export async function resolvePhoneShellLogin(phone: string): Promise<void> {
  const supabase = getSupabaseClient();
  const e164 = normalizeAuthPhone(phone);
  const { data, error } = await supabase.functions.invoke('reclaim-auth-phone', {
    body: { phone: e164, action: 'resolve_shell_login' },
  });
  if (error) throw error;
  const payload = data as { status?: string; message?: string; error?: string } | null;
  if (payload?.status === 'conflict') {
    throw new Error(
      payload.message ??
        'That number belongs to an existing account. Sign in with email, then verify your mobile in Profile.',
    );
  }
  if (payload?.error) {
    throw new Error(payload.error);
  }
}

export type AuthPhoneBindResult = {
  e164: string;
  /** False when Auth already confirmed this phone (or project applies phone without OTP). */
  needsOtp: boolean;
};

/**
 * While signed in, start linking this mobile to the current Auth user (SMS OTP).
 * Always follows `updateUser` with a `phone_change` resend so a code is actually
 * delivered when confirmations are enabled. Does not update worker_profiles until
 * `verifyAuthPhoneBind` succeeds (unless the number was already confirmed).
 */
export async function requestAuthPhoneBind(phone: string): Promise<AuthPhoneBindResult> {
  const supabase = getSupabaseClient();
  const e164 = normalizeAuthPhone(phone);
  const digits = authPhoneToStorageDigits(e164) ?? '';

  const {
    data: { user: current },
  } = await supabase.auth.getUser();
  if (current && authUserHasVerifiedPhone(current, digits)) {
    return { e164, needsOtp: false };
  }

  const tryUpdate = async () => {
    const { error } = await supabase.auth.updateUser({ phone: e164 });
    if (error) throw error;
  };

  try {
    await tryUpdate();
  } catch (error) {
    if (!isPhoneTakenAuthError(error)) throw error;
    await reclaimAuthPhone(e164);
    await tryUpdate();
  }

  const {
    data: { user: afterUpdate },
  } = await supabase.auth.getUser();
  if (afterUpdate && authUserHasVerifiedPhone(afterUpdate, digits)) {
    // Confirmations are off — Auth applied the number with no SMS. Do not treat
    // that as a verified bind; callers would skip the code step incorrectly.
    throw new Error(
      'Phone was saved without an SMS code. In Supabase Auth → Phone, turn Enable phone confirmations On, then try again.',
    );
  }

  const { error: resendError } = await supabase.auth.resend({
    type: 'phone_change',
    phone: e164,
  });
  if (resendError) {
    const lower = resendError.message.toLowerCase();
    // updateUser may already have triggered the first SMS; rate limits are OK to surface.
    if (lower.includes('rate') || lower.includes('security') || lower.includes('60')) {
      throw resendError;
    }
    if (lower.includes('disabled') || lower.includes('provider') || lower.includes('hook')) {
      throw resendError;
    }
  }

  return { e164, needsOtp: true };
}

/**
 * Remove the signed-in user's Auth phone and clear it on the worker profile.
 * Turns off SMS opt-in (texts need a number). Phone sign-in will not work until
 * they verify a number again.
 */
export async function clearAuthPhoneBind(userId: string): Promise<void> {
  const supabase = getSupabaseClient();

  // Unlink the phone identity when possible, then always clear Auth phone fields
  // so the number is free for another account to verify.
  const { data: identityData, error: identitiesError } = await supabase.auth.getUserIdentities();
  if (identitiesError) throw identitiesError;

  const identities = identityData?.identities ?? [];
  const phoneIdentity = identities.find((identity) => identity.provider === 'phone');
  if (phoneIdentity && identities.length > 1) {
    const { error: unlinkError } = await supabase.auth.unlinkIdentity(phoneIdentity);
    if (unlinkError) throw unlinkError;
  }

  const { error: clearError } = await supabase.rpc('clear_own_auth_phone');
  if (clearError) throw clearError;

  await ensureWorkerProfileRow(userId);
  await upsertWorkerProfile(userId, {
    phone: null,
    fill_in_sms_opt_in: false,
  });

  await supabase.auth.refreshSession();
}

/**
 * Confirm the SMS from `requestAuthPhoneBind`, then write digits to worker_profiles.
 */
export async function verifyAuthPhoneBind(
  userId: string,
  phone: string,
  token: string,
): Promise<string> {
  const supabase = getSupabaseClient();
  const e164 = normalizeAuthPhone(phone);
  const { data, error } = await supabase.auth.verifyOtp({
    phone: e164,
    token: token.trim(),
    type: 'phone_change',
  });
  if (error) throw error;

  // Hosted Auth requires phone_change OTP; some local setups apply updateUser immediately.
  // Workers: persist the verified number on the worker profile for SMS alerts.
  // Clinics: worker_profiles requires the worker role (DB trigger), so skip it here;
  // the clinic caller saves the number to clinic_profiles after this resolves.
  const storagePhone = authPhoneToStorageDigits(e164);
  const profile = await getProfile(userId);
  if (storagePhone && profile?.role !== 'clinic') {
    await ensureWorkerProfileRow(userId);
    await upsertWorkerProfile(userId, { phone: storagePhone });
  }

  // Prefer session from verify when present; otherwise keep the existing signed-in session.
  if (!data.session) {
    const { data: sessionData } = await supabase.auth.getSession();
    if (!sessionData.session) {
      throw new Error('Could not verify that code. Try again.');
    }
  }

  return e164;
}

/** True when Auth already has this NANP number on the signed-in user. */
export function authUserHasPhone(authPhone: string | null | undefined, storageDigits: string): boolean {
  if (!authPhone?.trim() || !storageDigits.trim()) return false;
  try {
    return authPhoneToStorageDigits(normalizeAuthPhone(authPhone)) === storageDigits.replace(/\D/g, '');
  } catch {
    return false;
  }
}

/** True when Auth has this number and it is confirmed (safe to skip bind OTP). */
export function authUserHasVerifiedPhone(
  user: Pick<User, 'phone' | 'phone_confirmed_at'> | null | undefined,
  storageDigits: string,
): boolean {
  if (!user?.phone_confirmed_at) return false;
  return authUserHasPhone(user.phone, storageDigits);
}

type FinishWorkerOtpAuthInput = {
  userId: string;
  role: UserRole;
  name?: PersonNameParts | null;
  phoneE164?: string | null;
};

/**
 * After OTP verify: optional name, role, empty worker row, and verified phone on profile.
 */
export async function finishWorkerOtpAuth({
  userId,
  role,
  name,
  phoneE164,
}: FinishWorkerOtpAuthInput) {
  if (name && (name.firstName.trim() || name.lastName.trim())) {
    await updateProfileName(userId, name);
  }
  await setProfileRole(userId, role);

  if (role === 'worker') {
    await ensureWorkerProfileRow(userId);
    const storagePhone = phoneE164 ? authPhoneToStorageDigits(phoneE164) : null;
    if (storagePhone) {
      await upsertWorkerProfile(userId, { phone: storagePhone });
    }
  }
}

type FinishClinicOtpAuthInput = {
  userId: string;
  phoneE164?: string | null;
};

/**
 * After clinic OTP verify: set clinic role, bootstrap individual org, sync verified phone
 * onto clinic_profiles for cover-request SMS.
 */
export async function finishClinicOtpAuth({
  userId,
  phoneE164,
}: FinishClinicOtpAuthInput) {
  await setProfileRole(userId, 'clinic');
  await setClinicAccountType(userId, 'individual');

  const storagePhone = phoneE164 ? authPhoneToStorageDigits(phoneE164) : null;
  if (storagePhone) {
    await upsertClinicProfile(userId, {
      phone: storagePhone,
      account_type: 'individual',
      organization_id: userId,
    });
  }
}
