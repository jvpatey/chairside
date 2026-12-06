import { normalizeE164 } from './pingram.ts';

/**
 * Temporary SMS test allowlist, read from the `SMS_TEST_ALLOWLIST` edge secret.
 * When set, only listed numbers receive SMS from notify / pingram-sms-inbound.
 * Unset the secret for full production SMS.
 */
export const SMS_TEST_ALLOWLIST_ENV = 'SMS_TEST_ALLOWLIST';

/** Parse comma-separated phones into E.164. Null = no restriction. Empty set = fail closed. */
export function parseSmsAllowlist(raw: string | null | undefined): Set<string> | null {
  if (raw == null) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const allowed = new Set<string>();
  for (const part of trimmed.split(',')) {
    const normalized = normalizeE164(part);
    if (normalized) allowed.add(normalized);
  }
  return allowed;
}

export function isSmsAllowed(phone: string, allowlist: Set<string> | null): boolean {
  if (allowlist == null) return true;
  const normalized = normalizeE164(phone);
  if (!normalized) return false;
  return allowlist.has(normalized);
}
