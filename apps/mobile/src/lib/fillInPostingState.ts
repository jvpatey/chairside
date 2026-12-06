import type { FillInPricingState } from '@chairside/api';
import { FILL_IN_PRICE_CAD } from '@chairside/config';

/** Display label for one fill-in credit, e.g. "CA$4.99". */
export const FILL_IN_PRICE_LABEL = `CA$${FILL_IN_PRICE_CAD.toFixed(2)}`;

type FillInPostingSnapshot = Pick<
  FillInPricingState,
  'freeRemaining' | 'creditBalance' | 'canPublishFillIn'
>;

function pluralize(count: number, singular: string, plural = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

/**
 * Which scope the posting gate uses. Individual clinics have one pool of free posts.
 * Group accounts count free posts per location, so the gate needs a selected location.
 * When a group is viewing all locations, there is no single pool and the post form decides.
 */
export function resolveFillInGate(
  isGroup: boolean,
  locationScope: string | null | undefined,
  accessibleLocations: readonly { id: string }[],
): { locationId: string | null; enabled: boolean } {
  if (!isGroup) return { locationId: null, enabled: true };
  const scoped =
    locationScope && accessibleLocations.some((location) => location.id === locationScope)
      ? locationScope
      : null;
  return { locationId: scoped, enabled: scoped != null };
}

/** True when a new fill-in would need a purchase before it can go live. */
export function fillInNeedsPurchase(state: Pick<FillInPostingSnapshot, 'canPublishFillIn'> | null): boolean {
  return state != null && !state.canPublishFillIn;
}

/** One line under the post button, telling the clinic what this fill-in will use. */
export function getFillInCostLine(state: FillInPostingSnapshot, priceLabel = FILL_IN_PRICE_LABEL): string {
  if (state.freeRemaining > 0) {
    return `This fill-in is free. ${pluralize(state.freeRemaining, 'free fill-in')} left.`;
  }
  if (state.creditBalance > 0) {
    return `This fill-in uses 1 credit. ${pluralize(state.creditBalance, 'credit')} left.`;
  }
  return `No free fill-ins or credits left. Buy one for ${priceLabel} to post.`;
}

/** Compact balance summary, e.g. "2 free left · 0 credits". */
export function getFillInBalanceLine(state: FillInPostingSnapshot): string {
  return `${state.freeRemaining} free left · ${pluralize(state.creditBalance, 'credit')}`;
}
