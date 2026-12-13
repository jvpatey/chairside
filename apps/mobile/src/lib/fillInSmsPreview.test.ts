import { describe, expect, it } from 'vitest';

import {
  buildFillInSmsPreviewBody,
  formatSmsPreviewTimeRange,
  resolveFillInSmsPreviewClinic,
} from './fillInSmsPreview';

describe('formatSmsPreviewTimeRange', () => {
  it('formats whole hours without minutes', () => {
    expect(formatSmsPreviewTimeRange('08:00', '17:00')).toBe('8 AM-5 PM');
  });

  it('keeps minutes when present', () => {
    expect(formatSmsPreviewTimeRange('08:30', '12:15')).toBe('8:30 AM-12:15 PM');
  });

  it('returns null when a time is missing', () => {
    expect(formatSmsPreviewTimeRange('', '17:00')).toBeNull();
  });
});

describe('buildFillInSmsPreviewBody', () => {
  it('builds the full alert with location and pay', () => {
    expect(
      buildFillInSmsPreviewBody({
        clinicName: 'Practice Clinic',
        city: 'Upper Tantallon',
        province: 'NS',
        shiftDate: '2026-12-04',
        startTime: '08:00',
        endTime: '17:00',
        compensation: '$65/hr',
      }),
    ).toBe(
      'Chairside: New fill-in at Practice Clinic (Upper Tantallon, NS) for Dec 4, 8 AM-5 PM. Pay: $65/hr. Reply YES 4821 to request. Details: chairsidedental.app/f/… Reply STOP to opt out.',
    );
  });

  it('uses "hours to be discussed" and omits pay for TBD shifts', () => {
    expect(
      buildFillInSmsPreviewBody({
        clinicName: 'Practice Clinic',
        city: 'Upper Tantallon',
        province: 'NS',
        shiftDate: '2026-12-04',
        hoursTbd: true,
        compensation: '',
      }),
    ).toContain('New fill-in at Practice Clinic (Upper Tantallon, NS) for Dec 4, hours to be discussed. Reply YES');
  });

  it('falls back gracefully while the form is empty', () => {
    expect(buildFillInSmsPreviewBody({})).toBe(
      'Chairside: New fill-in at Your clinic for schedule TBD. Reply YES 4821 to request. Details: chairsidedental.app/f/… Reply STOP to opt out.',
    );
  });
});

describe('resolveFillInSmsPreviewClinic', () => {
  it('uses the selected group site instead of the parent clinic', () => {
    expect(
      resolveFillInSmsPreviewClinic({
        clinicName: 'East Hants Dental Centre',
        city: 'Elmsdale',
        province: 'NS',
        location: {
          name: 'Mic Mac Dental Centre',
          city: 'Dartmouth',
          province: 'NS',
        },
      }),
    ).toEqual({
      clinicName: 'Mic Mac Dental Centre',
      city: 'Dartmouth',
      province: 'NS',
    });
  });

  it('falls back to the parent clinic when no site is selected', () => {
    expect(
      resolveFillInSmsPreviewClinic({
        clinicName: 'East Hants Dental Centre',
        city: 'Elmsdale',
        province: 'NS',
        location: null,
      }),
    ).toEqual({
      clinicName: 'East Hants Dental Centre',
      city: 'Elmsdale',
      province: 'NS',
    });
  });
});
