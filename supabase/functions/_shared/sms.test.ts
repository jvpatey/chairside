import { assert, assertEquals, assertStringIncludes } from 'jsr:@std/assert@1';
import {
  buildClinicCoverRequestSms,
  buildClinicFillInCancelledSms,
  buildFillInDecisionSms,
  buildFillInSms,
  buildOutreachSms,
  formatSmsDate,
  formatSmsTimeRange,
  resolveFillInClinicSmsDisplay,
  gsmLength,
  SMS_SEGMENT_LIMIT,
  SMS_TWO_SEGMENT_LIMIT,
  toGsmSafeSms,
} from './sms.ts';

const isGsmOnly = (text: string) => toGsmSafeSms(text) === text;

Deno.test('toGsmSafeSms strips accents', () => {
  assertEquals(toGsmSafeSms('Clinique Dentaire Élite'), 'Clinique Dentaire Elite');
  assertEquals(toGsmSafeSms('Montréal · Québec'), 'Montreal - Quebec');
});

Deno.test('toGsmSafeSms replaces dashes, quotes, ellipsis and drops emoji', () => {
  assertEquals(toGsmSafeSms('8 AM–4 PM'), '8 AM-4 PM');
  assertEquals(toGsmSafeSms('Smile—Co'), 'Smile-Co');
  assertEquals(toGsmSafeSms('Dr. O’Neil’s “Best” Dental…'), `Dr. O'Neil's "Best" Dental...`);
  assertEquals(toGsmSafeSms('Bright Smiles 😁 Dental'), 'Bright Smiles Dental');
});

Deno.test('gsmLength counts extension characters twice', () => {
  assertEquals(gsmLength('abc'), 3);
  assertEquals(gsmLength('€5 [x]'), 9);
});

Deno.test('SMS date and time formatters are ASCII and short', () => {
  assertEquals(formatSmsDate('2026-09-27'), 'Sep 27');
  assertEquals(formatSmsTimeRange('08:00:00', '16:30'), '8 AM-4:30 PM');
  assertEquals(formatSmsTimeRange(null, '16:00'), null);
});

Deno.test('fill-in SMS keeps everything when it fits one segment', () => {
  const sms = buildFillInSms({
    clinicName: 'Bayview Dental',
    locationLabel: 'Halifax, NS',
    shiftDate: '2026-09-27',
    startTime: '08:00',
    endTime: '16:00',
    compensation: '$45/hr',
  });
  assertEquals(
    sms,
    'Chairside: New fill-in at Bayview Dental (Halifax, NS) for Sep 27, 8 AM-4 PM. Pay: $45/hr. Open Chairside to apply. Reply STOP to opt out.',
  );
  assert(gsmLength(sms) <= SMS_SEGMENT_LIMIT);
});

Deno.test('fill-in SMS says hours to be discussed when times are omitted', () => {
  const sms = buildFillInSms({
    clinicName: 'Bayview Dental',
    locationLabel: '',
    shiftDate: '2026-09-27',
    startTime: null,
    endTime: null,
    hoursTbd: true,
  });
  assertStringIncludes(sms, 'for Sep 27, hours to be discussed.');
  assert(isGsmOnly(sms));
  assert(gsmLength(sms) <= SMS_TWO_SEGMENT_LIMIT);
});

Deno.test('fill-in SMS with hours_tbd ignores any stray times', () => {
  const sms = buildFillInSms({
    clinicName: 'Bayview Dental',
    locationLabel: '',
    shiftDate: '2026-09-27',
    startTime: '08:00',
    endTime: '16:00',
    hoursTbd: true,
  });
  assertStringIncludes(sms, 'hours to be discussed');
  assert(!sms.includes('8 AM-4 PM'));
});

Deno.test('fill-in SMS drops location first, then compensation', () => {
  const base = {
    clinicName: 'Harbourfront Family & Cosmetic Dentistry',
    locationLabel: 'Dartmouth, Nova Scotia',
    shiftDate: '2026-09-27',
    startTime: '08:00',
    endTime: '16:00',
  };

  const withoutLocation = buildFillInSms({ ...base, compensation: '$45/hr' });
  assert(!withoutLocation.includes('Dartmouth'));
  assertStringIncludes(withoutLocation, 'Pay: $45/hr.');
  assert(gsmLength(withoutLocation) <= SMS_SEGMENT_LIMIT);

  const withoutPay = buildFillInSms({
    ...base,
    compensation: '$45-$55 per hour depending on experience',
  });
  assert(!withoutPay.includes('Dartmouth'));
  assert(!withoutPay.includes('Pay:'));
  assertStringIncludes(withoutPay, 'Harbourfront Family & Cosmetic Dentistry');
  assert(gsmLength(withoutPay) <= SMS_SEGMENT_LIMIT);
});

Deno.test('fill-in SMS always keeps brand, date and opt-out, and is GSM-only', () => {
  const sms = buildFillInSms({
    clinicName: 'Clinique Dentaire Élite du Grand Montréal – Centre-ville et Environs',
    locationLabel: 'Montréal, QC',
    shiftDate: '2026-09-27',
    startTime: '08:00',
    endTime: '16:00',
    compensation: '45 $/h',
    isUpdate: true,
  });
  assert(sms.startsWith('Chairside: Fill-in updated at Clinique Dentaire Elite'));
  assertStringIncludes(sms, 'for Sep 27, 8 AM-4 PM.');
  assert(sms.endsWith('Reply STOP to opt out.'));
  assert(isGsmOnly(sms));
  assert(gsmLength(sms) <= SMS_SEGMENT_LIMIT);
});

Deno.test('fill-in SMS with a reply code swaps the call to action and still fits', () => {
  const sms = buildFillInSms({
    clinicName: 'Harbourfront Family & Cosmetic Dentistry',
    locationLabel: 'Dartmouth, NS',
    shiftDate: '2026-09-27',
    startTime: '08:00',
    endTime: '16:00',
    compensation: '$45/hr',
    replyCode: '4821',
  });
  assertStringIncludes(sms, 'Reply YES 4821 to request.');
  assert(!sms.includes('Open Chairside to apply.'));
  assert(sms.endsWith('Reply STOP to opt out.'));
  assert(gsmLength(sms) <= SMS_SEGMENT_LIMIT);
});

Deno.test('fill-in SMS ships YES reply and Details link together', () => {
  const listingUrl = 'https://chairsidedental.app/f/11111111-2222-3333-4444-555555555555?src=sms';
  const sms = buildFillInSms({
    clinicName: 'Bayview Dental',
    locationLabel: 'Halifax, NS',
    shiftDate: '2026-09-27',
    startTime: '08:00',
    endTime: '16:00',
    compensation: '$45/hr',
    replyCode: '4821',
    listingUrl,
  });
  assertStringIncludes(sms, 'Reply YES 4821 to request.');
  assertStringIncludes(sms, `Details: ${listingUrl}`);
  assert(!sms.includes('Apply:'));
  assert(sms.endsWith('Reply STOP to opt out.'));
  assert(isGsmOnly(sms));
  assert(gsmLength(sms) <= SMS_TWO_SEGMENT_LIMIT);
});

Deno.test('fill-in SMS with listing URL uses Apply CTA and may use two segments', () => {
  const listingUrl = 'https://chairsidedental.app/f/11111111-2222-3333-4444-555555555555';
  const sms = buildFillInSms({
    clinicName: 'Bayview Dental',
    locationLabel: 'Halifax, NS',
    shiftDate: '2026-09-27',
    startTime: '08:00',
    endTime: '16:00',
    compensation: '$45/hr',
    listingUrl,
  });
  assertStringIncludes(sms, `Apply: ${listingUrl}`);
  assert(!sms.includes('Open Chairside to apply.'));
  assert(sms.endsWith('Reply STOP to opt out.'));
  assert(isGsmOnly(sms));
  assert(gsmLength(sms) <= SMS_TWO_SEGMENT_LIMIT);
});

Deno.test('fill-in SMS with listing URL uses Details CTA for sourced listings', () => {
  const listingUrl = 'https://chairsidedental.app/f/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
  const sms = buildFillInSms({
    clinicName: 'Coastal Hygienists',
    locationLabel: 'Halifax, NS',
    shiftDate: '2026-09-27',
    startTime: '08:00',
    endTime: '16:00',
    listingUrl,
    listingCta: 'Details',
  });
  assertStringIncludes(sms, `Details: ${listingUrl}`);
  assert(!sms.includes('Apply:'));
  assert(gsmLength(sms) <= SMS_TWO_SEGMENT_LIMIT);
});

Deno.test('fill-in SMS with a production-length link stays one segment for short clinic names', () => {
  // Production links are https://chairsidedental.app/f/{uuid}?src=sms (~74 characters).
  const listingUrl = 'https://chairsidedental.app/f/11111111-2222-3333-4444-555555555555?src=sms';
  const sms = buildFillInSms({
    clinicName: 'Bayview Dental',
    locationLabel: 'Halifax, NS',
    shiftDate: '2026-09-27',
    startTime: '08:00',
    endTime: '16:00',
    compensation: '$45/hr',
    listingUrl,
  });
  // May use Apply: on a longer fit, or a bare URL on the ultra-compact fallback.
  assertStringIncludes(sms, listingUrl);
  assert(sms.includes('New fill-in'));
  assert(sms.endsWith('Reply STOP to opt out.'));
  assert(gsmLength(sms) <= SMS_SEGMENT_LIMIT);
});

Deno.test('fill-in SMS keeps listing URL when reply code is also set', () => {
  const listingUrl = 'https://chairsidedental.app/f/11111111-2222-3333-4444-555555555555';
  const sms = buildFillInSms({
    clinicName: 'Bayview Dental',
    locationLabel: 'Halifax, NS',
    shiftDate: '2026-09-27',
    startTime: '08:00',
    endTime: '16:00',
    replyCode: '4821',
    listingUrl,
  });
  assertStringIncludes(sms, 'Reply YES 4821 to request.');
  assertStringIncludes(sms, listingUrl);
  assert(gsmLength(sms) <= SMS_TWO_SEGMENT_LIMIT);
});

Deno.test('fill-in SMS handles missing shift date as schedule TBD', () => {
  const sms = buildFillInSms({
    clinicName: 'Bayview Dental',
    locationLabel: 'Halifax, NS',
    shiftDate: null,
    listingUrl: 'https://chairsidedental.app/f/11111111-2222-3333-4444-555555555555',
    listingCta: 'Details',
  });
  assertStringIncludes(sms, 'for schedule TBD.');
  assert(gsmLength(sms) <= SMS_TWO_SEGMENT_LIMIT);
});

Deno.test('outreach SMS fits one segment with and without shift details', () => {
  const withShift = buildOutreachSms({
    clinicName: 'Bayview Dental',
    shiftDate: '2026-09-27',
    startTime: '08:00',
    endTime: '16:00',
  });
  assertEquals(
    withShift,
    'Chairside: Bayview Dental messaged you about a fill-in for Sep 27, 8 AM-4 PM. Open Chairside to reply. Reply STOP to opt out.',
  );

  const noShift = buildOutreachSms({ clinicName: 'Bayview Dental' });
  assertEquals(
    noShift,
    'Chairside: Bayview Dental messaged you about a fill-in. Open Chairside to reply. Reply STOP to opt out.',
  );
});

Deno.test('clinic cover-request SMS includes Accept or decline CTA', () => {
  const sms = buildClinicCoverRequestSms({
    workerName: 'Alex Chen',
    shiftDate: '2026-09-27',
    startTime: '08:00',
    endTime: '16:00',
    decisionUrl:
      'https://chairsidedental.app/a/11111111-2222-3333-4444-555555555555?src=sms&t=abc123',
  });
  assertStringIncludes(sms, 'Alex Chen wants to cover');
  assertStringIncludes(sms, 'Accept or decline:');
  assertStringIncludes(sms, 'chairsidedental.app/a/');
  assert(gsmLength(sms) <= SMS_TWO_SEGMENT_LIMIT);
  assert(isGsmOnly(sms));
});

Deno.test('fill-in decision SMS covers accepted, declined, and filled', () => {
  const accepted = buildFillInDecisionSms({
    outcome: 'accepted',
    clinicName: 'Bayview Dental',
    shiftDate: '2026-09-27',
    startTime: '08:00',
    endTime: '16:00',
    detailsUrl: 'https://chairsidedental.app/a/11111111-2222-3333-4444-555555555555?src=sms',
  });
  assertStringIncludes(accepted, "You're in for");
  assertStringIncludes(accepted, 'Details:');

  const declined = buildFillInDecisionSms({
    outcome: 'declined',
    clinicName: 'Bayview Dental',
    shiftDate: '2026-09-27',
    startTime: '08:00',
    endTime: '16:00',
  });
  assertStringIncludes(declined, 'passed on your cover request');

  const filled = buildFillInDecisionSms({
    outcome: 'filled',
    clinicName: 'Bayview Dental',
    shiftDate: '2026-09-27',
    startTime: '08:00',
    endTime: '16:00',
  });
  assertStringIncludes(filled, 'That fill-in at Bayview Dental');
  assertStringIncludes(filled, 'covered by someone else');
  assert(gsmLength(accepted) <= SMS_TWO_SEGMENT_LIMIT);
  assert(gsmLength(declined) <= SMS_SEGMENT_LIMIT);
  assert(gsmLength(filled) <= SMS_SEGMENT_LIMIT);
});

Deno.test('clinic cover-request SMS carries the reply code and still links', () => {
  const sms = buildClinicCoverRequestSms({
    workerName: 'Alex Chen',
    shiftDate: '2026-09-27',
    startTime: '08:00',
    endTime: '16:00',
    replyCode: '4821',
    decisionUrl:
      'https://chairsidedental.app/a/11111111-2222-3333-4444-555555555555?src=sms&t=abc123',
  });
  assertStringIncludes(sms, 'Reply YES 4821 to accept or NO 4821 to decline.');
  assertStringIncludes(sms, 'Or tap: https://chairsidedental.app/a/');
  assert(gsmLength(sms) <= SMS_TWO_SEGMENT_LIMIT);
  assert(isGsmOnly(sms));
});

Deno.test('clinic cover-request SMS drops the link before the reply instructions', () => {
  const longName = 'Alexandria Maximiliana Christopherson-Montgomery the Third';
  const sms = buildClinicCoverRequestSms({
    workerName: longName,
    shiftDate: '2026-09-27',
    startTime: '08:00',
    endTime: '16:00',
    replyCode: '0042',
    decisionUrl:
      'https://chairsidedental.app/a/11111111-2222-3333-4444-555555555555?src=sms&t=abc123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
  });
  assertStringIncludes(sms, 'Reply YES 0042 to accept or NO 0042 to decline.');
  assert(gsmLength(sms) <= SMS_TWO_SEGMENT_LIMIT);
});

Deno.test('clinic cover-request SMS without a reply code keeps the link-only copy', () => {
  const sms = buildClinicCoverRequestSms({
    workerName: 'Alex Chen',
    decisionUrl: 'https://chairsidedental.app/a/11111111-2222-3333-4444-555555555555?src=sms&t=abc123',
  });
  assertStringIncludes(sms, 'Accept or decline:');
});

Deno.test('fill-in decision SMS supports cancelled and removed with reason', () => {
  const url = 'https://chairsidedental.app/a/11111111-2222-3333-4444-555555555555?src=sms';
  const cancelled = buildFillInDecisionSms({
    outcome: 'cancelled',
    clinicName: 'Bayview Dental',
    shiftDate: '2026-09-27',
    startTime: '08:00',
    endTime: '16:00',
    reason: 'Schedule changed.',
    detailsUrl: url,
  });
  assertEquals(
    cancelled,
    `Chairside: Your fill-in at Bayview Dental for Sep 27, 8 AM-4 PM was cancelled (Schedule changed). ${url}`,
  );
  assert(gsmLength(cancelled) <= SMS_TWO_SEGMENT_LIMIT);
  assert(isGsmOnly(cancelled));

  const removed = buildFillInDecisionSms({
    outcome: 'removed',
    clinicName: 'Bayview Dental',
    shiftDate: '2026-09-27',
    startTime: '08:00',
    endTime: '16:00',
    reason: 'Covered internally — team member returned',
  });
  assertEquals(
    removed,
    'Chairside: Your fill-in at Bayview Dental for Sep 27, 8 AM-4 PM was removed (Covered internally - team member returned).',
  );
  assert(gsmLength(removed) <= SMS_SEGMENT_LIMIT);
  assert(isGsmOnly(removed));
});

Deno.test('fill-in SMS clinic display prefers the group site over the parent clinic', () => {
  assertEquals(
    resolveFillInClinicSmsDisplay({
      clinicName: 'East Hants Dental Centre',
      city: 'Elmsdale',
      province: 'NS',
      location: {
        name: 'Mic Mac Dental Centre',
        city: 'Dartmouth',
        province: 'NS',
      },
    }),
    { clinicName: 'Mic Mac Dental Centre', locationLabel: 'Dartmouth, NS' },
  );
});

Deno.test('fill-in SMS clinic display falls back to the parent clinic without a site', () => {
  assertEquals(
    resolveFillInClinicSmsDisplay({
      clinicName: 'East Hants Dental Centre',
      city: 'Elmsdale',
      province: 'NS',
    }),
    { clinicName: 'East Hants Dental Centre', locationLabel: 'Elmsdale, NS' },
  );
});

Deno.test('clinic fill-in cancelled SMS includes worker, schedule, reason, and reopened copy', () => {
  const url = 'https://chairsidedental.app/a/11111111-2222-3333-4444-555555555555?src=sms';
  const withReason = buildClinicFillInCancelledSms({
    workerName: 'Alex Chen',
    shiftDate: '2026-09-27',
    startTime: '08:00',
    endTime: '16:00',
    reason: 'Feeling unwell',
    detailsUrl: url,
  });
  assertEquals(
    withReason,
    `Chairside: Alex Chen cancelled for Sep 27, 8 AM-4 PM (Feeling unwell). Your shift is live again. ${url}`,
  );
  assert(gsmLength(withReason) <= SMS_TWO_SEGMENT_LIMIT);
  assert(isGsmOnly(withReason));

  const noReason = buildClinicFillInCancelledSms({
    workerName: 'Alex Chen',
    shiftDate: '2026-09-27',
    startTime: '08:00',
    endTime: '16:00',
  });
  assertEquals(
    noReason,
    'Chairside: Alex Chen cancelled for Sep 27, 8 AM-4 PM. Your shift is live again.',
  );
  assert(gsmLength(noReason) <= SMS_SEGMENT_LIMIT);
  assert(isGsmOnly(noReason));
});
