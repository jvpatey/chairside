# Web billing (RevenueCat + Stripe)

Clinic billing on `https://chairsidedental.app` is **fill-in credits only** (no subscriptions). Native iOS uses the same RevenueCat project and consumable product via App Store IAP.

## Prerequisites

- RevenueCat project with App Store + Web Billing products mapped for fill-in credits
- Consumable product `fill_in_credit_single` (CA$4.99) live in App Store Connect and RevenueCat
- Supabase edge functions deployed: `revenuecat-sync`, `revenuecat-webhook`
- Secrets set: `REVENUECAT_SECRET_API_KEY`, `REVENUECAT_WEBHOOK_SECRET`

## RevenueCat dashboard setup

1. **Connect Stripe** in RevenueCat → Account settings → Stripe.
2. **Create Web Billing app** in RevenueCat → Web → create RevenueCat Billing config (Stripe gateway).
3. **Create / confirm web product** for `fill_in_credit_single` (consumable, CA$4.99) matching the App Store product.
4. **Confirm webhook** points to:
   - `https://<project-ref>.supabase.co/functions/v1/revenuecat-webhook`
   - Authorization: `Bearer <REVENUECAT_WEBHOOK_SECRET>`
5. Webhook purchases call `grant_fill_in_credits` for known credit product IDs (see `supabase/functions/_shared/fillInCredits.ts`).

### Legacy subscriptions (do not create)

Clinic/Group Starter/Pro subscription SKUs are **retired**. Do not add new subscription groups for launch. Entitlement IDs may still exist in [`packages/config/src/billing.ts`](../packages/config/src/billing.ts) so any residual ASC subscription can show a thin **Manage subscription** notice. New monetization is credits only.

## Package identifier

| Product | ID | Price |
| ------- | -- | ----- |
| Fill-in credit (1) | `fill_in_credit_single` | CA$4.99 |

Fallback display price in app/docs: `FILL_IN_PRICE_CAD` in [`packages/config/src/billing.ts`](../packages/config/src/billing.ts). Live store price from RevenueCat offerings wins in the UI when available.

## Environment variables

### Local web dev (`apps/mobile/.env`)

```bash
EXPO_PUBLIC_REVENUECAT_WEB_API_KEY=rcb_...
EXPO_PUBLIC_WEB_BASE_URL=https://chairsidedental.app
```

### Production hosting (Vercel / Netlify / Cloudflare)

Set `EXPO_PUBLIC_REVENUECAT_WEB_API_KEY` and `EXPO_PUBLIC_WEB_BASE_URL=https://chairsidedental.app` at **build time** when running `pnpm export:web`. See [WEB_DEPLOY.md](./WEB_DEPLOY.md).

Do **not** add the web key to iOS EAS env unless you later ship a build that needs it on web views inside the native shell.

## How sync works

```text
Web checkout (Stripe via RevenueCat)
  → RevenueCat non-subscription / consumable purchase
  → revenuecat-webhook → grant_fill_in_credits
  → get_clinic_billing_state (web + iOS)

iOS App Store purchase
  → same path
```

After checkout, the web app also calls `revenuecat-sync` for immediate UI refresh; the webhook remains the async source of truth.

## Billing UI behavior

- Pricing is per post: the public pricing page shows the free fill-in allowance and the CA$4.99 fill-in credit. Tier cards / subscription plans are retired.
- Owners buy fill-in credits from **Profile → Fill-ins & billing** on web. The purchase goes through RevenueCat Web Billing as a consumable (`fill_in_credit_single`), and the webhook grants the credit.
- Legacy subscriptions (none expected) show a notice with **Manage subscription** on web.

## Testing checklist

1. Clinic owner signs in on web → Fill-ins & billing shows free posts left, credit balance, and the CA$4.99 buy button.
2. Buy one fill-in credit → the webhook grants it; the balance increases after the poll.
3. Post a fill-in after the free allowance → the credit is spent when it goes live.
4. Same clinic account on TestFlight/iOS → the credit balance matches without a new iOS build.
5. iOS App Store credit purchase → web shows the new balance on refresh.
6. Worker account cannot access clinic billing purchase flows.

## App Store review note

Do not add external web checkout links inside the native iOS app until you intentionally adopt Apple's external purchase rules. iOS credits go through App Store IAP.
