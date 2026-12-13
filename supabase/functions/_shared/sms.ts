/** Max characters in one GSM-7 SMS segment. Any non-GSM character switches to UCS-2 (70/segment). */
export const SMS_SEGMENT_LIMIT = 160;
/** Two-segment budget when a listing URL is included (Pingram bills per segment). */
export const SMS_TWO_SEGMENT_LIMIT = SMS_SEGMENT_LIMIT * 2;

const SMS_CLINIC_NAME_MAX = 40;

const GSM_BASIC_CHARS =
  '@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&\'()*+,-./0123456789:;<=>?' +
  '¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà';
/** Extension-table characters cost two septets each. */
const GSM_EXTENSION_CHARS = '^{}\\[~]|€';

const GSM_CHARS = new Set([...GSM_BASIC_CHARS, ...GSM_EXTENSION_CHARS]);
const GSM_EXTENSION = new Set([...GSM_EXTENSION_CHARS]);

const GSM_REPLACEMENTS: Array<[RegExp, string]> = [
  [/[\u2018\u2019\u201A\u201B\u2032]/g, "'"],
  [/[\u201C\u201D\u201E\u201F\u2033]/g, '"'],
  [/[\u2010-\u2015\u2212]/g, '-'],
  [/[\u00B7\u2022\u2027]/g, '-'],
  [/\u2026/g, '...'],
  [/[\u00A0\u2000-\u200A\u202F\u205F\u3000]/g, ' '],
];

/** Rewrites text so it only contains GSM-7 characters (keeps each SMS at 160 chars/segment). */
export function toGsmSafeSms(text: string): string {
  let out = text;
  for (const [pattern, replacement] of GSM_REPLACEMENTS) {
    out = out.replace(pattern, replacement);
  }
  out = out.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  out = Array.from(out)
    .filter((char) => GSM_CHARS.has(char))
    .join('');
  return out.replace(/ {2,}/g, ' ').trim();
}

/** Length in GSM-7 septets (extension characters count double). */
export function gsmLength(text: string): number {
  let length = 0;
  for (const char of text) {
    length += GSM_EXTENSION.has(char) ? 2 : 1;
  }
  return length;
}

/** Segments Pingram bills for a GSM-7 message: 1 up to 160 septets, then 153 per segment. */
export function smsSegmentCount(text: string): number {
  const length = gsmLength(text);
  if (length <= SMS_SEGMENT_LIMIT) return 1;
  return Math.ceil(length / 153);
}

/** First candidate that fits within maxLength after sanitizing; otherwise the last (shortest) one. */
export function fitSms(candidates: string[], maxLength = SMS_SEGMENT_LIMIT): string {
  const safe = candidates.map(toGsmSafeSms);
  return safe.find((text) => gsmLength(text) <= maxLength) ?? safe[safe.length - 1] ?? '';
}

export function formatTime12h(time: string): string | null {
  const match = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(time.trim());
  if (!match) return null;

  const hours24 = Number(match[1]);
  const minutes = match[2];
  if (hours24 < 0 || hours24 > 23) return null;

  const period = hours24 >= 12 ? 'PM' : 'AM';
  const hours12 = hours24 % 12 || 12;
  return minutes === '00' ? `${hours12} ${period}` : `${hours12}:${minutes} ${period}`;
}

/** e.g. `8 AM-4 PM` (ASCII hyphen so the SMS stays GSM-7). */
export function formatSmsTimeRange(
  startTime: string | null | undefined,
  endTime: string | null | undefined,
): string | null {
  if (!startTime || !endTime) return null;
  const start = formatTime12h(startTime);
  const end = formatTime12h(endTime);
  if (!start || !end) return null;
  return `${start}-${end}`;
}

/** e.g. `Sep 27` from `2026-09-27`. */
export function formatSmsDate(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) return isoDate;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function truncateName(name: string, max = SMS_CLINIC_NAME_MAX): string {
  const trimmed = name.trim();
  if (trimmed.length <= max) return trimmed;
  return `${trimmed.slice(0, max - 3).trimEnd()}...`;
}

export function formatSmsClinicLocation(clinic: {
  city?: string | null;
  province?: string | null;
}): string {
  const city = clinic.city?.trim();
  const province = clinic.province?.trim();
  if (city && province) return `${city}, ${province}`;
  if (city) return city;
  if (province) return province;
  return '';
}

/**
 * Group fill-ins are posted against a site (`clinic_locations`). SMS copy must
 * use that site name and city so it matches the `/f/` listing, not the parent group.
 */
export function resolveFillInClinicSmsDisplay(input: {
  clinicName?: string | null;
  city?: string | null;
  province?: string | null;
  location?: {
    name?: string | null;
    city?: string | null;
    province?: string | null;
  } | null;
}): { clinicName: string; locationLabel: string } {
  const clinicName =
    input.location?.name?.trim() || input.clinicName?.trim() || 'A clinic';
  return {
    clinicName,
    locationLabel: formatSmsClinicLocation({
      city: input.location?.city?.trim() || input.city?.trim() || null,
      province: input.location?.province?.trim() || input.province?.trim() || null,
    }),
  };
}

function formatReasonForSms(reason: string | null | undefined, max = 60): string | null {
  const cleaned = reason?.replace(/\s+/g, ' ').trim().replace(/[.!?]+$/, '');
  if (!cleaned) return null;
  return truncateName(cleaned, max);
}

export function formatShiftDetailsForSms(input: {
  shiftDate?: string | null;
  startTime?: string | null;
  endTime?: string | null;
  /** Clinic chose "hours to be discussed" (times are null). */
  hoursTbd?: boolean | null;
}): string {
  const date = input.shiftDate?.trim() ? formatSmsDate(input.shiftDate) : null;
  const range = input.hoursTbd
    ? 'hours to be discussed'
    : formatSmsTimeRange(input.startTime, input.endTime);
  const parts = [date, range].filter(Boolean);
  return parts.length > 0 ? parts.join(', ') : 'schedule TBD';
}

const shiftDetails = formatShiftDetailsForSms;

/**
 * Fill-in alert SMS. Leads with "New fill-in" / "Fill-in updated", then facts + CTA.
 * Drops location, then compensation, then shortens the clinic name to fit.
 * Never drops the brand prefix, clinic, date, call to action, or opt-out text.
 * A listing URL alone targets one GSM-7 segment; YES code plus link allows two.
 */
export function buildFillInSms(input: {
  clinicName: string;
  locationLabel: string;
  shiftDate?: string | null;
  startTime?: string | null;
  endTime?: string | null;
  hoursTbd?: boolean | null;
  compensation?: string | null;
  isUpdate?: boolean;
  /** When set, include "Reply YES {code} to request." */
  replyCode?: string | null;
  /** Public listing URL (e.g. https://chairsidedental.app/f/{id}). Kept alongside replyCode when both set. */
  listingUrl?: string | null;
  /**
   * CTA verb when listingUrl is set without a reply code. Default "Apply".
   * With a reply code, the link label is always "Details".
   */
  listingCta?: 'Apply' | 'Details' | null;
}): string {
  const lead = input.isUpdate ? 'Fill-in updated' : 'New fill-in';
  const details = shiftDetails(input);
  const compensation = input.compensation?.trim();
  const compensationPart = compensation ? ` Pay: ${compensation}.` : '';
  const location = input.locationLabel.trim();
  const listingUrl = input.listingUrl?.trim() || null;
  const replyCode = input.replyCode?.trim() || null;
  const listingCta =
    replyCode && listingUrl
      ? 'Details'
      : input.listingCta === 'Details'
        ? 'Details'
        : 'Apply';

  let callToAction: string;
  if (replyCode && listingUrl) {
    callToAction = `Reply YES ${replyCode} to request. Details: ${listingUrl}`;
  } else if (replyCode) {
    callToAction = `Reply YES ${replyCode} to request.`;
  } else if (listingUrl) {
    callToAction = `${listingCta}: ${listingUrl}`;
  } else {
    callToAction = 'Open Chairside to apply.';
  }

  const build = (clinicName: string, withLocation: boolean, withCompensation: boolean) => {
    const locationPart = withLocation && location ? ` (${location})` : '';
    const payPart = withCompensation ? compensationPart : '';
    return `Chairside: ${lead} at ${clinicName}${locationPart} for ${details}.${payPart} ${callToAction} Reply STOP to opt out.`;
  };

  // Link without a YES code: aim for one segment, dropping copy before the link.
  if (listingUrl && !replyCode) {
    // Ultra-compact: keep the moment lead; bare URL (no Apply/Details label) for long links.
    const compact = `Chairside: ${lead} ${truncateName(input.clinicName, 20)} ${details}. ${listingUrl} Reply STOP to opt out.`;
    return fitSms([
      build(input.clinicName, true, true),
      build(input.clinicName, false, true),
      build(input.clinicName, false, false),
      build(truncateName(input.clinicName, 20), false, false),
      compact,
    ]);
  }

  const maxLength = listingUrl ? SMS_TWO_SEGMENT_LIMIT : SMS_SEGMENT_LIMIT;

  return fitSms(
    [
      build(input.clinicName, true, true),
      build(input.clinicName, false, true),
      build(input.clinicName, false, false),
      build(truncateName(input.clinicName), false, false),
    ],
    maxLength,
  );
}

/** Outreach text alert SMS (clinic messaged a worker directly about a fill-in). */
export function buildOutreachSms(input: {
  clinicName: string;
  shiftDate?: string | null;
  startTime?: string | null;
  endTime?: string | null;
}): string {
  const details = input.shiftDate
    ? shiftDetails({ shiftDate: input.shiftDate, startTime: input.startTime, endTime: input.endTime })
    : '';
  const build = (clinicName: string) =>
    details
      ? `Chairside: ${clinicName} messaged you about a fill-in for ${details}. Open Chairside to reply. Reply STOP to opt out.`
      : `Chairside: ${clinicName} messaged you about a fill-in. Open Chairside to reply. Reply STOP to opt out.`;

  return fitSms([build(input.clinicName), build(truncateName(input.clinicName))]);
}

/** Clinic SMS when a professional requests cover on a fill-in. */
export function buildClinicCoverRequestSms(input: {
  workerName: string;
  shiftDate?: string | null;
  startTime?: string | null;
  endTime?: string | null;
  hoursTbd?: boolean | null;
  decisionUrl: string;
  /** 4-digit code the clinic replies with ("YES 4821" / "NO 4821"). Omit for link-only. */
  replyCode?: string | null;
}): string {
  const details = shiftDetails(input);
  const worker = input.workerName.trim() || 'A professional';
  const url = input.decisionUrl.trim();
  const code = input.replyCode?.trim() ?? '';

  if (!/^\d{4}$/.test(code)) {
    const build = (name: string) =>
      `Chairside: ${name} wants to cover ${details}. Accept or decline: ${url}`;
    return fitSms(
      [build(worker), build(truncateName(worker, 24))],
      url ? SMS_TWO_SEGMENT_LIMIT : SMS_SEGMENT_LIMIT,
    );
  }

  const reply = `Reply YES ${code} to accept or NO ${code} to decline.`;
  const build = (name: string, withUrl: boolean) =>
    `Chairside: ${name} wants to cover ${details}. ${reply}${
      withUrl && url ? ` Or tap: ${url}` : ''
    }`;
  // Prefer the full text with the link; drop the link before dropping the reply instructions.
  return fitSms(
    [
      build(worker, true),
      build(truncateName(worker, 24), true),
      build(worker, false),
      build(truncateName(worker, 24), false),
    ],
    url ? SMS_TWO_SEGMENT_LIMIT : SMS_SEGMENT_LIMIT,
  );
}

/** Worker SMS for fill-in accept / decline / filled / cancelled / removed outcomes. */
export function buildFillInDecisionSms(input: {
  outcome: 'accepted' | 'declined' | 'filled' | 'cancelled' | 'removed';
  clinicName: string;
  shiftDate?: string | null;
  startTime?: string | null;
  endTime?: string | null;
  hoursTbd?: boolean | null;
  reason?: string | null;
  detailsUrl?: string | null;
}): string {
  const details = shiftDetails(input);
  const clinic = input.clinicName.trim() || 'A clinic';
  const url = input.detailsUrl?.trim() || null;
  const reason = formatReasonForSms(input.reason);
  const maxLength = url ? SMS_TWO_SEGMENT_LIMIT : SMS_SEGMENT_LIMIT;

  if (input.outcome === 'cancelled' || input.outcome === 'removed') {
    const verb = input.outcome === 'removed' ? 'removed' : 'cancelled';
    const build = (clinicName: string, withReason: boolean, withUrl: boolean) => {
      const reasonPart = withReason && reason ? ` (${reason})` : '';
      const urlPart = withUrl && url ? ` ${url}` : '';
      return `Chairside: Your fill-in at ${clinicName} for ${details} was ${verb}${reasonPart}.${urlPart}`;
    };
    return fitSms(
      [
        build(clinic, true, true),
        build(truncateName(clinic, 28), true, true),
        build(clinic, false, true),
        build(truncateName(clinic, 28), false, true),
        build(truncateName(clinic, 24), false, false),
      ],
      maxLength,
    );
  }

  let body: (clinicName: string) => string;
  if (input.outcome === 'accepted') {
    body = (clinicName) =>
      url
        ? `Chairside: You're in for ${details} at ${clinicName}. Details: ${url}`
        : `Chairside: You're in for ${details} at ${clinicName}. Open Chairside for details.`;
  } else if (input.outcome === 'filled') {
    body = (clinicName) =>
      `Chairside: That fill-in at ${clinicName} for ${details} was covered by someone else.`;
  } else {
    body = (clinicName) =>
      url
        ? `Chairside: ${clinicName} passed on your cover request for ${details}. ${url}`
        : `Chairside: ${clinicName} passed on your cover request for ${details}.`;
  }

  return fitSms([body(clinic), body(truncateName(clinic))], maxLength);
}

/** Clinic SMS when a confirmed worker cancels a fill-in (shift reopens). */
export function buildClinicFillInCancelledSms(input: {
  workerName: string;
  shiftDate?: string | null;
  startTime?: string | null;
  endTime?: string | null;
  hoursTbd?: boolean | null;
  reason?: string | null;
  detailsUrl?: string | null;
}): string {
  const details = shiftDetails(input);
  const worker = input.workerName.trim() || 'A candidate';
  const url = input.detailsUrl?.trim() || null;
  const reason = formatReasonForSms(input.reason);
  const maxLength = url ? SMS_TWO_SEGMENT_LIMIT : SMS_SEGMENT_LIMIT;

  const build = (name: string, withReason: boolean, withUrl: boolean) => {
    const reasonPart = withReason && reason ? ` (${reason})` : '';
    const urlPart = withUrl && url ? ` ${url}` : '';
    return `Chairside: ${name} cancelled for ${details}${reasonPart}. Your shift is live again.${urlPart}`;
  };

  return fitSms(
    [
      build(worker, true, true),
      build(truncateName(worker, 24), true, true),
      build(worker, false, true),
      build(truncateName(worker, 24), false, true),
      build(truncateName(worker, 24), false, false),
    ],
    maxLength,
  );
}
