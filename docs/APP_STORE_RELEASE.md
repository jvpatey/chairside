# App Store release runbook

End-to-end checklist for shipping Chairside to the App Store. Run EAS commands from `apps/mobile` unless noted.

**Production origin:** `https://chairsidedental.app`  
**Monetization:** fill-in credits only (consumable `fill_in_credit_single`, CA$4.99). There is no subscription.

## Prerequisites

- Apple Developer Program membership
- App Store Connect access
- Expo EAS CLI (`npm i -g eas-cli`)
- Supabase CLI linked to production project
- Pingram Canada environment (SMS / email)
- APNs Auth Key configured in EAS credentials for Expo Push
- Paid Apps agreement + banking/tax in App Store Connect (required to sell IAP)

## 1. Public legal URLs (web)

Deploy the web app so these URLs are live before submission:

| Page | Path | App Store Connect field |
| ---- | ---- | ----------------------- |
| Privacy Policy | `/privacy` | Privacy Policy URL |
| Support | `/support` | Support URL |
| Terms | `/terms` | (optional; link from Support) |

Set `EXPO_PUBLIC_WEB_BASE_URL` to `https://chairsidedental.app` in web hosting env vars so absolute links work in the native app Account screen.

```bash
pnpm export:web
# Deploy apps/mobile/dist per docs/WEB_DEPLOY.md
```

Confirm live:

- `https://chairsidedental.app/privacy`
- `https://chairsidedental.app/support`
- `https://chairsidedental.app/terms`
- `https://chairsidedental.app/.well-known/apple-app-site-association`

## 2. EAS environment variables

Local `.env` is not uploaded to EAS. Create production and preview variables:

```bash
cd apps/mobile

eas env:create --environment production --name EXPO_PUBLIC_SUPABASE_URL --value 'https://<ref>.supabase.co'
eas env:create --environment production --name EXPO_PUBLIC_SUPABASE_ANON_KEY --value '<anon-key>'
eas env:create --environment production --name EXPO_PUBLIC_MAPBOX_ACCESS_TOKEN --value '<mapbox-token>'
eas env:create --environment production --name EXPO_PUBLIC_WEB_BASE_URL --value 'https://chairsidedental.app'
eas env:create --environment production --name EXPO_PUBLIC_REVENUECAT_IOS_API_KEY --value '<revenuecat-ios-public-key>'
eas env:create --environment production --name EXPO_PUBLIC_POSTHOG_KEY --value '<posthog-project-api-key>'
eas env:create --environment production --name EXPO_PUBLIC_POSTHOG_HOST --value 'https://us.i.posthog.com'

# Repeat for --environment preview (TestFlight)
```

PostHog setup (client + SMS server events): see [ANALYTICS.md](./ANALYTICS.md).

List and verify:

```bash
eas env:list --environment production
```

## 3. Apple Developer

1. Register App ID `com.chairside.app` with capabilities:
   - Push Notifications
   - Sign in with Apple
   - In-App Purchase
2. Create an APNs Auth Key (`.p8`) if you do not have one.
3. Configure EAS iOS credentials:

```bash
cd apps/mobile
eas credentials --platform ios
```

Answer **Yes** to push notifications / APNs when prompted.

## 4. Supabase production

### Migrations

Apply every file in `supabase/migrations/` in numeric order through the latest (`159_draft_fill_ins_may_omit_times.sql` and any newer).

### Edge Functions

```bash
# From repo root
supabase functions deploy delete-account --use-api
supabase functions deploy notify --no-verify-jwt --use-api
supabase functions deploy support-contact --no-verify-jwt --use-api
supabase functions deploy revenuecat-sync --use-api
supabase functions deploy revenuecat-webhook --no-verify-jwt --use-api
supabase functions deploy pingram-sms-inbound --no-verify-jwt --use-api
supabase functions deploy send-auth-sms --no-verify-jwt --use-api
supabase functions deploy reclaim-auth-phone --use-api

# Optional — internal admin / sourced listings
supabase functions deploy admin-stats --use-api
supabase functions deploy admin-delete-account --use-api
supabase functions deploy admin-sourced-listings --use-api
```

### Secrets

```bash
supabase secrets set PINGRAM_API_KEY=pingram_sk_...
supabase secrets set PINGRAM_API_URL=https://api.ca.pingram.io
supabase secrets set PINGRAM_WEBHOOK_SECRET=...
supabase secrets set NOTIFY_WEBHOOK_SECRET=$(openssl rand -hex 32)
supabase secrets set SUPPORT_INBOX_EMAIL='your-inbox@example.com'
supabase secrets set SUPPORT_SENDER_EMAIL='noreply@pingram.io'
supabase secrets set SUPPORT_SENDER_NAME='Chairside Support'
supabase secrets set REVENUECAT_SECRET_API_KEY=sk_...
supabase secrets set REVENUECAT_WEBHOOK_SECRET=$(openssl rand -hex 32)
supabase secrets set APP_WEB_BASE_URL=https://chairsidedental.app
supabase secrets set SMS_REPLY_ENABLED=true
supabase secrets set SEND_SMS_HOOK_SECRET=...   # Auth SMS hook
# Optional: POSTHOG_API_KEY, ADMIN_EMAILS, EXPO_ACCESS_TOKEN
```

**Launch kill-switches — must be clear for real users:**

```bash
supabase secrets unset SMS_TEST_ALLOWLIST   # removed from code; unset if still present
supabase secrets unset PUSH_DISABLED       # only set temporarily to pause Expo push
```

`REVENUECAT_SECRET_API_KEY` is used by `revenuecat-sync` and `revenuecat-webhook`. Configure the webhook URL in RevenueCat to `https://<project-ref>.supabase.co/functions/v1/revenuecat-webhook` with Authorization `Bearer <REVENUECAT_WEBHOOK_SECRET>`.

`SUPPORT_INBOX_EMAIL` is server-only and never appears in the app. See [SUPPORT_CONTACT.md](./SUPPORT_CONTACT.md).

### Auth redirect URLs

In Supabase → Authentication → URL Configuration:

- **Site URL:** `https://chairsidedental.app`
- **Redirect URLs:** `https://chairsidedental.app/**`, `https://chairside.app/**` (if the old domain still redirects), `chairside://**`, `exp://**`

### Database webhooks

Point to `https://<project-ref>.supabase.co/functions/v1/notify` with header `x-supabase-webhook-secret`. Deploy `notify` with `--no-verify-jwt` (`supabase/config.toml`). Include **UPDATE** on `applications` or shortlists will not notify.

| Table | Events |
| ----- | ------ |
| `applications` | INSERT, UPDATE |
| `shift_posts` | INSERT, UPDATE |
| `job_posts` | INSERT, UPDATE |
| `messages` | INSERT |

Full details: [NOTIFICATIONS.md](./NOTIFICATIONS.md)

## 5. Notifications (Supabase in-app + Expo Push + Pingram SMS/email)

1. Create Pingram **SMS/email** notification types per [NOTIFICATIONS.md](./NOTIFICATIONS.md).
2. Configure APNs in **EAS credentials** — see [PUSH_IOS_PRODUCTION.md](./PUSH_IOS_PRODUCTION.md). Do **not** configure Mobile Push in Pingram.
3. Confirm migrations for `user_push_tokens` / `user_notifications` are applied, then redeploy `notify`.
4. Register SMS sender with Pingram support if using fill-in SMS.
5. Optional: `supabase secrets set EXPO_ACCESS_TOKEN=…` for Expo Push rate limits.
6. Production: `SMS_REPLY_ENABLED=true`. Do **not** leave `PUSH_DISABLED=true`.

## 6. Build and submit

```bash
# From repo root
pnpm build:ios

# Or from apps/mobile
eas build --profile production --platform ios

# After build succeeds
cd apps/mobile
eas submit --profile production --platform ios
```

`apps/mobile/eas.json` uses `autoIncrement` for production build numbers and `appVersionSource: remote`.

Repo sanity check (no conflicting root `app.json`):

```bash
pnpm release:check
```

## 7. App Store Connect — fill-in credits

See [APP_STORE_CONNECT.md](./APP_STORE_CONNECT.md) for listing copy, privacy answers, screenshots, and review notes.

### Fill-in credit IAP (RevenueCat)

Already configured in App Store Connect + RevenueCat for launch:

| Product ID | Type | Price |
| ---------- | ---- | ----- |
| `fill_in_credit_single` | Consumable | CA$4.99 |

1. Accept the Paid Apps agreement and complete banking/tax if not done.
2. Map `fill_in_credit_single` in RevenueCat; webhook grants credits via `grant_fill_in_credits`.
3. Do **not** create Clinic/Group subscription groups for launch — subscriptions are retired. Legacy entitlement IDs may remain in code for any residual ASC subscription, with a thin “Manage subscription” path in the app.
4. Test purchase → webhook → credit balance on TestFlight and web ([WEB_BILLING.md](./WEB_BILLING.md)).

**Product model**

- Workers: free
- Permanent roles: free, unlimited
- Fill-ins: each clinic (or each location in a group) gets a free allowance, then one credit per live fill-in (CA$4.99)
- Hiring features are unlocked (migration `143`); priority listing remains a placement perk

## 8. TestFlight validation

Before submitting for review, complete [TESTFLIGHT_CHECKLIST.md](./TESTFLIGHT_CHECKLIST.md) on a physical iPhone.

## 9. Auth email via Pingram SMTP

Password reset and sign-up confirmation emails use **Supabase Auth** for tokens and **Pingram SMTP** for delivery. Do not use the built-in Supabase sender in production.

1. Verify the from-domain in Pingram **Domains** (`chairsidedental.app`).
2. Pingram **Email Playground → SMTP & Supabase → Integrate with Supabase** (or manual: `smtp.ca.pingram.io`, port 465, username `auth_emails`).
3. In Supabase **Authentication → SMTP**, confirm **Custom SMTP** is enabled and the from-address matches the verified domain.
4. Keep **Confirm email** **Off** for worker email OTP (code-in-app). Turn it On only if clinic password signup must require a link click; then Confirm signup must still include `{{ .Token }}`.
5. **URL Configuration:** Site URL `https://chairsidedental.app`; Redirect URLs include `https://chairsidedental.app/**`, and `chairside://**`.
6. Prove it: worker email OTP arrives as a 6-digit code; password reset arrives; optional confirm link opens `https://chairsidedental.app/auth/callback`.
7. Replace the default Auth email HTML (old green Supabase template) with the Chairside templates:
   - [supabase/templates/confirm-signup.html](../supabase/templates/confirm-signup.html) → **Authentication → Emails → Confirm signup** (code + optional link)
   - [supabase/templates/reset-password.html](../supabase/templates/reset-password.html) → **Reset password**
   - [supabase/templates/magic-link.html](../supabase/templates/magic-link.html) → **Magic Link** (must include `{{ .Token }}` for email OTP codes)
   Subjects: `Your Chairside confirmation code`, `Reset your Chairside password`, and `Your Chairside sign-in code`.
   Set **Email OTP length** to **6**.

## Quick reference

| Item | Value |
| ---- | ----- |
| Bundle ID | `com.chairside.app` |
| EAS project | `apps/mobile` only |
| Production origin | `https://chairsidedental.app` |
| Privacy URL | `https://chairsidedental.app/privacy` |
| Support URL | `https://chairsidedental.app/support` |
| IAP | `fill_in_credit_single` · CA$4.99 consumable |
