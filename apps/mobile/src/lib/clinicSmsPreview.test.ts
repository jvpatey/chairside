import { describe, expect, it } from 'vitest';

import {
  buildClinicCoverRequestSmsPreviewBody,
  DEFAULT_CLINIC_COVER_REQUEST_SMS_BODY,
} from './clinicSmsPreview';

describe('buildClinicCoverRequestSmsPreviewBody', () => {
  it('matches the default illustrative copy when empty', () => {
    expect(buildClinicCoverRequestSmsPreviewBody()).toBe(DEFAULT_CLINIC_COVER_REQUEST_SMS_BODY);
  });

  it('includes worker name and shift details', () => {
    expect(
      buildClinicCoverRequestSmsPreviewBody({
        workerName: 'Jordan Lee',
        shiftDate: '2026-12-04',
        startTime: '08:00',
        endTime: '17:00',
      }),
    ).toBe(
      'Chairside: Jordan Lee requested your fill-in for Dec 4, 8 AM-5 PM. Reply YES 4821 to accept or NO 4821 to decline.',
    );
  });

  it('uses hours to be discussed for TBD shifts', () => {
    expect(
      buildClinicCoverRequestSmsPreviewBody({
        workerName: 'Alex',
        shiftDate: '2026-12-04',
        hoursTbd: true,
      }),
    ).toBe(
      'Chairside: Alex requested your fill-in for Dec 4, hours to be discussed. Reply YES 4821 to accept or NO 4821 to decline.',
    );
  });
});
