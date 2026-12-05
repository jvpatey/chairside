/**
 * Client mirror of production clinic cover-request SMS (`buildClinicCoverRequestSms`
 * in supabase/functions/_shared/sms.ts) for the Text alerts settings preview.
 */

import { formatSmsPreviewDate, formatSmsPreviewTimeRange } from '@/lib/fillInSmsPreview';

export type ClinicCoverRequestSmsPreviewInput = {
  workerName?: string | null;
  shiftDate?: string | null;
  startTime?: string | null;
  endTime?: string | null;
  hoursTbd?: boolean;
};

/** Illustrative cover-request text shown on clinic Text alerts. */
export const DEFAULT_CLINIC_COVER_REQUEST_SMS_BODY =
  'Chairside: Alex requested your fill-in for tomorrow, 8 AM–5 PM. Reply YES 4821 to accept or NO 4821 to decline.';

/** Builds a clinic cover-request preview with the same reply shape as production. */
export function buildClinicCoverRequestSmsPreviewBody(
  input: ClinicCoverRequestSmsPreviewInput = {},
): string {
  const worker = input.workerName?.trim() || 'Alex';
  const date = formatSmsPreviewDate(input.shiftDate);
  const range = input.hoursTbd
    ? 'hours to be discussed'
    : formatSmsPreviewTimeRange(input.startTime, input.endTime);
  const details =
    [date, range].filter(Boolean).join(', ') ||
    (input.shiftDate || input.startTime ? 'schedule TBD' : 'tomorrow, 8 AM–5 PM');

  return `Chairside: ${worker} requested your fill-in for ${details}. Reply YES 4821 to accept or NO 4821 to decline.`;
}
