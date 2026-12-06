# Clinic groups

Clinic accounts are either a **single clinic** (org + one location) or a **group** (org + named locations). Owners choose at signup on the name screen (default: single clinic). A single clinic that later adds a second clinic under Settings → **Clinics** is auto-promoted to **group**.

## Feature flag

Enabled by default. Disable with:

```bash
EXPO_PUBLIC_CLINIC_GROUPS_ENABLED=0
```

When disabled, clinics stay on the single-location path (no Clinics / Team settings).

## Setup flow (one path)

**OTP signup** (phone or email) → focused onboarding capture screens (no clinic-setup sidebar/wizard): **clinic or group name → phone → physical address** → clinic tabs (soft). No dentist name requirement, no mandatory review.

**Name screen:** a two-option control, **Single clinic** (default) or **Group of clinics**. Single asks “What’s your clinic called?”; group asks “What’s your group called?” (group name is the organization name, never a location). Choosing group sets `account_type = group` up front. The control is hidden once a clinic address has been saved.

**Address screen**
- **Single:** one address, saved on the practice profile (the DB mirrors it to the clinic’s only location). No add-another link; footnote points to Settings → Clinics for more clinics later.
- **Group:** each clinic is a named location (**Clinic name** + address) created with `createClinicLocation`, with a list of saved clinics and **Save and add another clinic**. The group name is not reused as a location name. The DB trigger only auto-creates/renames locations for individual accounts, so group locations are managed entirely by the app.
- Locations are unlimited for launch (migration `143`); hiring features are unlocked. Fill-ins still use the per-location free allowance + credits.

After signup, single-clinic owners with a complete profile see an **Add a clinic** nudge on the dashboard (dismissible with “Not now”, remembered on device). A single clinic that adds a second clinic is promoted to group before the insert (so the plan limit trigger counts the right family; rolled back if the insert is rejected). In **Settings → Clinics**, once there are 2+ clinics, if the first site still uses the original clinic name, a **Rename first clinic** prompt appears.

Analytics: `clinic_signup_account_type_selected`, `clinic_signup_address_saved`, `clinic_signup_add_another_tapped`, `clinic_signup_address_skipped`, `clinic_signup_location_added`, `clinic_signup_location_limit_hit`, `clinic_add_clinic_nudge_tapped`, `clinic_add_clinic_nudge_dismissed`, `clinic_location_added_later` (`apps/mobile/src/lib/analytics/events.ts`).

Posting soft-gates until name + phone + complete address are present (Continue opens the next capture screen). Practice / about / team enrichment stay in Settings.

### Adding clinics later

Owners open **Settings → Clinics** to add another site (name + address + optional practice fields). The second active location promotes the account to group. When 2+ clinics exist, the fill-in post form shows a clinic picker.

Each site can include: name, optional **clinic photo**, address, phone, specialty, software, operatories, and team size. The first / default location is mirrored onto `clinic_profiles` for marketplace compatibility — internal, not a user-facing “primary” badge.

### Viewing one clinic at a time

Groups always view **exactly one clinic** — there is no combined “all locations” view. The first accessible clinic (primary first) is selected by default; the choice is remembered per user + organization (a stale or legacy `all` value is ignored). `ClinicProfileContext` resolves this via `resolveActiveLocationId`, so `locationScope` is always a location id for groups and `scopedLocationIds` is `[id]`.

The group name is always the dashboard hero title. A solid location pill (`ClinicLocationScopeSwitcher`) sits under the hero title on the dashboard and under the page title on Fill-ins, Roles, Calendar and Applications; it switches the clinic (dropdown on web, bottom sheet on native). The post fill-in / post role forms default to the selected clinic.

### Org-level (group name and phone)

Shared across multi-site accounts: group name and the phone that receives cover-request texts. Specialty, software, address, phone and clinic photo live on each clinic row. The old marketplace-style story (description, website, practice doctors, operatories, team size) is no longer editable in Settings; the columns remain in the database.

## Settings hub

Mirrors the candidate hub: a short list of rows, no marketing/marketplace content.

- **Group & clinics** (groups; "Clinics" for single-site owners) — one screen: the group name and cover-request phone (owners), your profile photo, and the list of clinics (add, edit, or delete). Group fields save with one "Save changes" button.
- **Identity** — the clinic/group name is the public identity. Personal names and titles are no longer entered in Settings; posts are not attributed to a person in the UI. The `posted_by_*` columns and the membership `display_name`/`title` still exist in the database and are filled by triggers; they are not shown.
- **Practice details** — single-site clinics: contact, location, specialty, software.
- **Team & access** — removed. Each clinic or group uses one login; manager invitations were retired in `145_retire_manager_invitations.sql`.
- **Notifications** — one category: cover requests & applicants.
- **Account**, **Support**.

The hub has a **Fill-ins & billing** row for owners (free fill-ins left, credit balance, buy one credit). Tiered plans are retired for fill-ins; see Billing.

## Access model

- **Owner** — the one login for a clinic or group, with full org access, billing, and locations.

### Manager invitations (retired)

Manager invitations are retired. Migration `145_retire_manager_invitations.sql` revokes pending invites and drops the invite RPCs. Existing invitation rows remain for history. No emails or push alerts are sent for invites, and the `clinic_invitations` database webhook should be removed in Supabase.

## Universal / App Links

Installed apps should open HTTPS listing / decision links via:

- iOS Associated Domains: `applinks:chairsidedental.app` (primary), `applinks:chairside.app` (secondary)
- Android verified intent filters for `/f` (fill-ins), `/j` (jobs), `/a` (applications / companion accept)

Host from web static assets (served without SPA rewrite):

- `/.well-known/apple-app-site-association` (Team ID `K456XRWT8C`, bundle `com.chairside.app`)
- `/.well-known/assetlinks.json` (`com.chairside.app`)

**Required before production:** replace `REPLACE_WITH_PLAY_APP_SIGNING_SHA256` in `apps/mobile/public/.well-known/assetlinks.json` with the Play App Signing certificate SHA-256. Keep `chairside://` as a development/fallback scheme.

## Billing

Billing is organization-scoped (owner / `clinic_id`). Only the owner login can buy fill-in credits.

**There is no subscription.** Migration `143_unlimited_plans_interim.sql` unlocks posting limits and hiring features for all clinics (except `priority_listing`, which stays a placement perk). Migration `146_drop_manager_limits.sql` removes manager limit helpers. Fill-in monetization is pay-per-post:

- Each clinic (or each location in a group) gets a free fill-in allowance (`FILL_IN_FREE_POSTS_PER_CLINIC`)
- After that, each live fill-in spends one credit (`fill_in_credit_single`, CA$4.99)
- Draft fill-ins do not spend a credit

### Purchasing

- Owners buy fill-in credits from **Profile → Fill-ins & billing**, or from the prompt when a fill-in is blocked.
- iOS: App Store IAP via RevenueCat. Web: Stripe via RevenueCat Web Billing.
- Product ID and webhook grant path: see [WEB_BILLING.md](./WEB_BILLING.md).

## Schema

See `supabase/migrations/092_clinic_organizations.sql` (and follow-ups `093`–`100`) for organizations, locations, memberships (including bio/photo), the invitation table (invite RPCs retired in `145`), and post attribution columns.
