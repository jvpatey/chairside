import { describe, expect, it } from 'vitest';

import {
  fillInNeedsPurchase,
  getFillInBalanceLine,
  getFillInCostLine,
  resolveFillInGate,
} from './fillInPostingState';

const LOCATIONS = [{ id: 'loc-a' }, { id: 'loc-b' }];

describe('resolveFillInGate', () => {
  it('uses the clinic-wide pool for individual clinics', () => {
    expect(resolveFillInGate(false, null, LOCATIONS)).toEqual({ locationId: null, enabled: true });
  });

  it('gates groups on the selected location', () => {
    expect(resolveFillInGate(true, 'loc-b', LOCATIONS)).toEqual({
      locationId: 'loc-b',
      enabled: true,
    });
  });

  it('does not gate groups viewing all locations', () => {
    expect(resolveFillInGate(true, 'all', LOCATIONS)).toEqual({ locationId: null, enabled: false });
    expect(resolveFillInGate(true, null, LOCATIONS)).toEqual({ locationId: null, enabled: false });
  });
});

describe('fillInNeedsPurchase', () => {
  it('is false while pricing is loading', () => {
    expect(fillInNeedsPurchase(null)).toBe(false);
  });

  it('is true only when no free posts or credits remain', () => {
    expect(fillInNeedsPurchase({ canPublishFillIn: false })).toBe(true);
    expect(fillInNeedsPurchase({ canPublishFillIn: true })).toBe(false);
  });
});

describe('getFillInCostLine', () => {
  it('says the fill-in is free while free posts remain', () => {
    expect(
      getFillInCostLine({ freeRemaining: 2, creditBalance: 0, canPublishFillIn: true }, 'CA$7.99'),
    ).toBe('This fill-in is free. 2 free fill-ins left.');
  });

  it('says one credit is used when free posts are gone', () => {
    expect(
      getFillInCostLine({ freeRemaining: 0, creditBalance: 3, canPublishFillIn: true }, 'CA$7.99'),
    ).toBe('This fill-in uses 1 credit. 3 credits left.');
  });

  it('asks for a purchase when nothing is left', () => {
    expect(
      getFillInCostLine({ freeRemaining: 0, creditBalance: 0, canPublishFillIn: false }, 'CA$7.99'),
    ).toBe('No free fill-ins or credits left. Buy one for CA$7.99 to post.');
  });
});

describe('getFillInBalanceLine', () => {
  it('summarises free posts and credits', () => {
    expect(getFillInBalanceLine({ freeRemaining: 2, creditBalance: 0, canPublishFillIn: true })).toBe(
      '2 free left · 0 credits',
    );
    expect(getFillInBalanceLine({ freeRemaining: 0, creditBalance: 1, canPublishFillIn: true })).toBe(
      '0 free left · 1 credit',
    );
  });
});
