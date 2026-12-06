# Analytics (PostHog)

Chairside uses **PostHog** for product analytics across:

- Native iOS / Android (`posthog-react-native`)
- Web / `chairsidedental.app` (`posthog-js` + Expo Router pageviews)
- Edge SMS paths (`notify`, `pingram-sms-inbound` via HTTP capture)

Vercel Analytics remains enabled on web for anonymous page metrics.

Session replay is **on** (web + native). Typed inputs are masked; native also masks images by default. Replay must also be enabled in the PostHog project settings (Session replay).

## Environment

### Client (EAS native + Vercel web)

```bash
# Local: apps/mobile/.env
EXPO_PUBLIC_POSTHOG_KEY=phc_...
EXPO_PUBLIC_POSTHOG_HOST=https://us.i.posthog.com

# EAS
cd apps/mobile
eas env:create --environment production --name EXPO_PUBLIC_POSTHOG_KEY --value 'phc_...'
eas env:create --environment production --name EXPO_PUBLIC_POSTHOG_HOST --value 'https://us.i.posthog.com'
# Repeat for --environment preview

# Vercel (web export / hosting): set the same EXPO_PUBLIC_POSTHOG_* vars for production
```

If `EXPO_PUBLIC_POSTHOG_KEY` is unset, the client no-ops (safe for local dev).

### Server (Supabase secrets)

```bash
supabase secrets set POSTHOG_API_KEY=phc_...
# optional
supabase secrets set POSTHOG_HOST=https://us.i.posthog.com
```

Redeploy after setting secrets:

```bash
supabase functions deploy notify --no-verify-jwt --use-api
supabase functions deploy pingram-sms-inbound --no-verify-jwt --use-api
```

Use the **same PostHog project** for client and server so SMS → listing → apply funnels stitch by `distinct_id` (user id).

## Client events

| Event | When |
|-------|------|
| `$pageview` | Web Expo Router path changes |
| Autocaptured screens | Native (PostHog provider) |
| `listing_opened` | Public `/f` or `/j` listing loaded (`source`: `sms` \| `share` \| `direct`) |
| `listing_contact_revealed` | Sourced public listing: Show phone / Show email |
| `listing_contact_tapped` | Sourced Call / Email / Open (value link or button) |
| `listing_contact_copied` | Sourced phone / email copy icon |
| `listing_sign_in_to_apply_tapped` | Clinic public listing CTA |
| `apply_started` | Worker starts apply / cover flow |
| `cover_requested` / `apply_submitted` | Successful cover request or job application |
| `cover_decision_opened` | Clinic Companion Accept `/a` page loaded (`source`: `sms` \| `share` \| `direct`) |
| `cover_decision_accepted` / `cover_decision_declined` | Clinic Accept/Decline from companion (`outcome`, `source`) |
| `auth_signed_in` | After successful auth routing (`role` only) |

Persons are identified with the Supabase user id and `role`. Sign-out calls `reset()`.

SMS fill-in links include `?src=sms` (`buildFillInListingUrl` in `notify`). Clinic Companion Accept links use `?src=sms&t=…` (do **not** send the raw token in analytics props).

Do **not** send phones, emails, invite tokens, decision tokens, or message bodies.

## Server events

| Event | Source |
|-------|--------|
| `sms_sent` | `pingramSendSms` success (`type`, `tracking_id`, optional props) |
| `sms_failed` | `pingramSendSms` failure |
| `sms_reply_yes` | Inbound YES cover request (`shift_post_id`, `outcome`) |
| `sms_help` | Inbound HELP |
| `sms_opt_out` / `sms_opt_in` | STOP / START subscription sync |

## Code map

- Client helpers: `apps/mobile/src/lib/analytics/`
- Providers: `apps/mobile/src/components/analytics/PostHogApp.tsx` (+ `.web.tsx`)
- Edge helper: `supabase/functions/_shared/posthog.ts`
