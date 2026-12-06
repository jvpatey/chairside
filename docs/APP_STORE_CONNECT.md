# App Store Connect checklist

Use this when creating or updating the Chairside listing in App Store Connect.

Production origin: **`chairsidedental.app`** (replace `<domain>` only if you use a different host).

## App information

| Field | Suggested value |
| ----- | --------------- |
| Name | Chairside |
| Subtitle | Dental staffing for Canada |
| Bundle ID | `com.chairside.app` |
| SKU | `chairside-ios` (your choice) |
| Primary category | Business |
| Secondary category | Medical (optional) |
| Content rights | Does not contain third-party content requiring rights |
| Age rating | Complete questionnaire — expect 4+ (no restricted content) |

## URLs

| Field | URL |
| ----- | --- |
| Privacy Policy URL | `https://<domain>/privacy` |
| Support URL | `https://<domain>/support` |
| Marketing URL | `https://<domain>` (optional) |

## Description (draft)

**Promotional text (170 chars max)**

> Post fill-in shifts, browse dental roles, and coordinate hiring in one app—built for Canadian clinics and professionals.

**Description**

Chairside connects dental clinics and professionals across Canada.

**For clinics**
- Post permanent roles and same-day fill-in shifts
- Review applicants with built-in screening
- Message candidates and schedule interviews
- Get notified when someone applies

**For dental professionals**
- Browse roles and fill-ins on a map
- Apply with your application kit (resume, photo, profile)
- Get explainable match context on applications
- Turn on fill-in alerts and optional SMS for urgent shifts

Messaging, interviews, and notifications stay in one place—no email threads or phone tag.

**Keywords (100 chars max, comma-separated)**

dental,jobs,staffing,hygienist,assistant,clinic,fill-in,shift,canada,hiring

## Screenshots

Capture on iPhone 6.7" (required) and optionally 6.5", 5.5", iPad if `supportsTablet` matters for marketing.

Suggested screens:

1. Welcome / role selection
2. Worker browse map or job list
3. Application detail / match context
4. Clinic dashboard with postings
5. Messaging thread
6. Fill-in posting or alerts
7. Profile / notifications preferences

Store PNGs outside the repo or in a private `marketing/` folder if desired.

## App Review information

**Notes for reviewer** (paste into App Store Connect → App Review Information → Notes)

```
Chairside is a dental staffing platform for clinics and dental professionals in Canada. Primary use case: same-day fill-in coverage by text (SMS), with a companion app for details, messaging, and permanent roles. Two account types: Clinic (post fill-ins and roles) and Worker (receive fill-in texts, request cover, apply to roles). Both test accounts below have completed onboarding and are ready to use.

SIGN-IN
Use email and password on the Sign in screen (tap Sign in from the welcome screen). Sign in with Apple and Google are also available on iOS; email/password is the simplest path for review.

The clinic credentials are also entered in the Sign-In Information fields above. Use the worker credentials below to test the professional experience.

CLINIC TEST ACCOUNT
Email: apple-review-clinic@chairside.com
Password: password

After sign-in you will land on the clinic dashboard. Suggested flows:

• Dashboard: clinic overview
• Post a fill-in: Fill-ins tab → post a fill-in (same-day / short-notice)
• Post a role: Roles tab → post a role (permanent roles are free, unlimited)
• Applications: review cover requests / applicants
• Messages: in-app messaging with candidates
• Profile → Fill-in credits: free fill-in allowance and pay-per-fill-in credits (see In-App Purchase below)
• Profile → Text alerts: clinic phone for cover-request texts
• Profile → Account: settings and deletion

WORKER TEST ACCOUNT
Email: apple-review-worker@chairside.com
Password: password

Sign out of the clinic account first (Profile → Account → Sign out on this device), then sign in with the worker account.

After sign-in you will land on the worker home. Suggested flows:

• Fill-ins: pending / confirmed cover requests and nearby fill-ins
• Roles: browse permanent roles (list and map)
• Profile → Text alerts: optional SMS for fill-in offers (Reply YES to request cover; clinic confirms)
• Profile → Profile: photo, resume, and professional background (application kit)
• Apply / request cover on a posting
• Messages and application inbox
• Profile → Account: settings and deletion

ACCOUNT DELETION (Guideline 5.1.1(v))
Profile → Account → Delete account (two-step confirmation). Available for both clinic and worker accounts. Please do not delete these review accounts; contact us if you need a disposable account.

PUSH NOTIFICATIONS
Push requires a physical device and notification permission. In-app notifications work without push. Review can be completed using in-app notifications only.

IN-APP PURCHASE (consumable — not a subscription)
There is no auto-renewable subscription. Clinics buy consumable fill-in credits:

• Product ID: fill_in_credit_single
• Type: Consumable
• Price: CA$4.99 (one credit = one live fill-in after the free allowance)

Dental professionals are always free. Permanent role posting is free with no limits. Each clinic (or each location in a group) starts with free fill-ins; additional fill-ins use one credit when published.

Profile → Fill-in credits shows balance and Buy 1 fill-in credit (StoreKit / RevenueCat). Core hire / apply / message flows do not require a purchase. Please do not complete a paid purchase for review unless needed to validate IAP.

LOCATION
The app may request location when using the map. Location is optional; browsing still works with profile addresses already on file.

SUPPORT & LEGAL
Support: https://chairsidedental.app/support
Privacy: https://chairsidedental.app/privacy
Terms: https://chairsidedental.app/terms
```

Create dedicated review accounts with completed onboarding (clinic setup + worker setup + application kit). Confirm the clinic account has unused free fill-ins (or credits) so reviewers can post a fill-in without buying.

## App Privacy (nutrition labels)

Answer based on actual data collection. Summary for Chairside:

| Data type | Collected | Linked to user | Used for | Third-party |
| --------- | --------- | -------------- | -------- | ----------- |
| Email address | Yes | Yes | Account, comms | Supabase |
| Name | Yes | Yes | Profile | Supabase |
| Phone number | Optional | Yes | SMS fill-in alerts | Pingram |
| Physical address | Yes | Yes | Clinic/worker location | Supabase, Mapbox |
| Photos/videos | Yes | Yes | Profile, logos | Supabase storage |
| Other user content | Yes | Yes | Applications, messages | Supabase |
| User ID | Yes | Yes | Account | Supabase |
| Product interaction | Yes | Yes | Notifications, analytics | Pingram, PostHog |
| Purchase history | Yes | Yes | Fill-in credit billing | RevenueCat, Apple, Stripe |
| Crash data | If enabled later | — | — | — |

**Tracking:** No — we do not track users across apps for advertising. PostHog is used for first-party product analytics and session recordings (typed inputs masked).

**Third-party SDKs to disclose:** Supabase, Mapbox, Pingram, Expo Push, RevenueCat, PostHog, Apple Sign In, Google Sign In, Stripe (web billing).

## Encryption

`ITSAppUsesNonExemptEncryption` is `false` in [`apps/mobile/app.json`](../apps/mobile/app.json) — select **No** for proprietary encryption beyond standard HTTPS in App Store Connect export compliance, unless your legal review says otherwise.

## Sign in with Apple

Required because the app offers Google sign-in. Confirm the App ID has Sign in with Apple enabled and the capability is in the production build.

**Supabase → Authentication → Providers → Apple → Client IDs** must list:

1. Services ID first (web OAuth), e.g. `com.chairside.app.auth`
2. Bundle ID second (native ID token), e.g. `com.chairside.app`

Web uses OAuth; iOS uses native `signInWithIdToken` against the bundle ID audience. If only the Services ID is listed, web Apple works and native Apple fails.

If native Apple still fails with Client IDs correct, check **Supabase → Logs → Auth** for `/token` errors right after a failed attempt (e.g. issuer mismatch / unacceptable audience). Prefer a physical device TestFlight build over the simulator.

Apple only returns the user’s name on the **first** authorization for that Apple ID + app. Later sign-ins send `fullName: null`. Chairside caches the name in SecureStore (keyed by Apple’s user id) and also writes `profiles.first_name` / `last_name` / `display_name`.

To re-test first-time name delivery on TestFlight: **Settings → Apple ID → Sign in with Apple → Chairside → Stop Using**, then Sign in with Apple again.

## In-App Purchase — fill-in credits

There is **no subscription**. Clinics buy consumable fill-in credits.

| Product ID | Type | Price | Notes |
| ---------- | ---- | ----- | ----- |
| `fill_in_credit_single` | Consumable | CA$4.99 | Already live in ASC + RevenueCat |

Attach the consumable to the app version you submit. Map it in RevenueCat so `revenuecat-webhook` can grant credits (`grant_fill_in_credits`). See [APP_STORE_RELEASE.md](./APP_STORE_RELEASE.md) and [WEB_BILLING.md](./WEB_BILLING.md).

**Review note:** Workers and permanent role posting are free. Each clinic (or each location in a group) gets a free fill-in allowance; additional fill-ins use one credit charged when the fill-in goes live.

Do **not** create Clinic/Group subscription groups for launch. Legacy subscription SKUs (if any remain in ASC) are retired and should not be attached to new versions.

## After approval

Update `APP_STORE_URL` in [`apps/mobile/src/constants/index.ts`](../apps/mobile/src/constants/index.ts) with the live App Store link and rebuild if the welcome web pitch should link to the store.
