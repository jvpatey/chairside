import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { isSmsAllowed, parseSmsAllowlist } from './smsAllowlist.ts';

Deno.test('parseSmsAllowlist: unset or blank means no restriction', () => {
  assertEquals(parseSmsAllowlist(undefined), null);
  assertEquals(parseSmsAllowlist(null), null);
  assertEquals(parseSmsAllowlist(''), null);
  assertEquals(parseSmsAllowlist('   '), null);
});

Deno.test('parseSmsAllowlist: normalizes comma-separated numbers to E.164', () => {
  const allowed = parseSmsAllowlist('9027186657, +17094500967 ,(902) 718-6657');
  assertEquals(allowed?.has('+19027186657'), true);
  assertEquals(allowed?.has('+17094500967'), true);
});

Deno.test('parseSmsAllowlist: only invalid entries yields an empty set (fails closed)', () => {
  const allowed = parseSmsAllowlist('not-a-number, 123');
  assertEquals(allowed?.size, 0);
  assertEquals(isSmsAllowed('+19027186657', allowed), false);
});

Deno.test('isSmsAllowed: no allowlist allows every number', () => {
  assertEquals(isSmsAllowed('+19025550000', null), true);
});

Deno.test('isSmsAllowed: only listed numbers pass, regardless of formatting', () => {
  const allowlist = parseSmsAllowlist('+19027186657');
  assertEquals(isSmsAllowed('+19027186657', allowlist), true);
  assertEquals(isSmsAllowed('9027186657', allowlist), true);
  assertEquals(isSmsAllowed('(902) 718-6657', allowlist), true);
  assertEquals(isSmsAllowed('+19025550000', allowlist), false);
});

Deno.test('isSmsAllowed: unparseable phone is blocked when an allowlist is set', () => {
  const allowlist = parseSmsAllowlist('+19027186657');
  assertEquals(isSmsAllowed('', allowlist), false);
  assertEquals(isSmsAllowed('12', allowlist), false);
});
