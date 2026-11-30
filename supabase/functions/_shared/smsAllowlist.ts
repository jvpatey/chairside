import { normalizeE164 } from './pingram.ts';

/**
 * Temporary SMS test allowlist, read from the `SMS_TEST_ALLOWLIST` edge secret.
 *
 * - Unset or blank: no restriction (normal production behavior).
 * - Set: only the listed numbers receive SMS from `notify`. Everything else is
 *   skipped, but in-app and push alerts still go out.
 * - Set but with no valid numbers: nothing receives SMS (fails closed).
 *
 * Numbers are comma-separated and normalized to E.164 (10-digit North American
 * numbers get a +1 prefix).
 */
export const SMS_TEST_ALLOWLIST_ENV = 'SMS_TEST_ALLOWLIST';

/** Returns null when there is no restriction, otherwise the set of allowed E.164 numbers. */
export function parseSmsAllowlist(raw: string | null | undefined): Set<string> | null {
  if (!raw?.trim()) return null;

  const allowed = new Set<string>();
  for (const part of raw.split(',')) {
    const e164 = normalizeE164(part);
    if (e164) allowed.add(e164);
  }
  return allowed;
}

export function isSmsAllowed(phone: string, allowlist: Set<string> | null): boolean {
  if (allowlist === null) return true;
  const e164 = normalizeE164(phone);
  return e164 !== null && allowlist.has(e164);
}
