/**
 * Client mirror of the production fill-in SMS (`buildFillInSms` in
 * supabase/functions/_shared/sms.ts) for the live preview in the post form.
 * Keep wording in sync with the server template; the YES code and listing URL
 * are illustrative — the real code/link are assigned when the text is sent.
 */

export type FillInSmsPreviewInput = {
  clinicName?: string | null;
  city?: string | null;
  province?: string | null;
  shiftDate?: string | null;
  startTime?: string | null;
  endTime?: string | null;
  hoursTbd?: boolean;
  compensation?: string | null;
};

/** Prefer the selected group site so the preview matches the live SMS and `/f/` listing. */
export function resolveFillInSmsPreviewClinic(input: {
  clinicName?: string | null;
  city?: string | null;
  province?: string | null;
  location?: {
    name?: string | null;
    city?: string | null;
    province?: string | null;
  } | null;
}): Pick<FillInSmsPreviewInput, 'clinicName' | 'city' | 'province'> {
  return {
    clinicName: input.location?.name?.trim() || input.clinicName?.trim() || null,
    city: input.location?.city?.trim() || input.city?.trim() || null,
    province: input.location?.province?.trim() || input.province?.trim() || null,
  };
}

/** e.g. `8 AM`, `8:30 AM` — mirrors server `formatTime12h`. */
export function formatSmsPreviewTime(time: string | null | undefined): string | null {
  if (!time) return null;
  const match = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(time.trim());
  if (!match) return null;

  const hours24 = Number(match[1]);
  const minutes = match[2];
  if (hours24 < 0 || hours24 > 23) return null;

  const period = hours24 >= 12 ? 'PM' : 'AM';
  const hours12 = hours24 % 12 || 12;
  return minutes === '00' ? `${hours12} ${period}` : `${hours12}:${minutes} ${period}`;
}

/** e.g. `8 AM-5 PM` — mirrors server `formatSmsTimeRange`. */
export function formatSmsPreviewTimeRange(
  startTime: string | null | undefined,
  endTime: string | null | undefined,
): string | null {
  const start = formatSmsPreviewTime(startTime);
  const end = formatSmsPreviewTime(endTime);
  if (!start || !end) return null;
  return `${start}-${end}`;
}

/** e.g. `Dec 4` — mirrors server `formatSmsDate`. */
export function formatSmsPreviewDate(isoDate: string | null | undefined): string | null {
  if (!isoDate?.trim()) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) return isoDate;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

/** Builds the preview body with the same sentence shape as the real alert text. */
export function buildFillInSmsPreviewBody(input: FillInSmsPreviewInput): string {
  const clinicName = input.clinicName?.trim() || 'Your clinic';
  const city = input.city?.trim();
  const province = input.province?.trim();
  const location =
    city && province ? `${city}, ${province}` : city || province || '';
  const locationPart = location ? ` (${location})` : '';

  const date = formatSmsPreviewDate(input.shiftDate);
  const range = input.hoursTbd
    ? 'hours to be discussed'
    : formatSmsPreviewTimeRange(input.startTime, input.endTime);
  const details = [date, range].filter(Boolean).join(', ') || 'schedule TBD';

  const compensation = input.compensation?.trim();
  const payPart = compensation ? ` Pay: ${compensation}.` : '';

  return `Chairside: New fill-in at ${clinicName}${locationPart} for ${details}.${payPart} Reply YES 4821 to request. Details: chairsidedental.app/f/… Reply STOP to opt out.`;
}
