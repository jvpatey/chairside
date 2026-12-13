# Internal admin ops dashboard

Internal dashboard for platform metrics and sourced listings. Available on **web and native** for the allowlisted admin email only. Not a public App Store feature surface.

Reflects the current product model: **SMS-first fill-ins**, **no subscriptions**, **pay-per-fill-in credits** (free allowance then CA$4.99 consumable).

## Access

- Desktop / tablet sidebar: **Admin** (near Settings) — opens inside the app shell so the sidebar stays visible
- Phone: **Admin** row in Settings (profile hub) for the same allowlisted login — bottom dock stays unchanged
- Deep link: `/admin` (redirects into clinic/worker tabs admin route)
- Allowlisted email (UI + server): `jeffreyvpatey@gmail.com`
- Tabs: **Overview** (stats) and **Sourced listings**
- Directory: Clinics (credits + free fill-ins used) and Professionals (SMS opt-in)

Other accounts never see the entry points; the Edge Function returns 403.

## Metrics (Overview)

| Section | What it shows |
| ------- | ------------- |
| People | Setup-complete professionals & clinics; 7d / 30d signups |
| Fill-in coverage | Live / filled fill-ins split by **clinic-owned** vs **sourced** |
| Permanent roles | Open / filled roles, same clinic vs sourced split |
| Fill-in credits | Purchased, outstanding balance, spent, free fill-ins used |
| Reach & mix | Pros by role, individual vs group clinics, SMS opt-in rate |
| Directory | Per-clinic credit balance, purchased credits used, free usage; restore free / grant credits; per-pro SMS on/off; delete |

Payload comes from `admin-stats` (`packages/api/src/adminStats.ts`). Test emails (`jeffreyvpatey@outlook.com`, `sahand.seifi@gmail.com`) are omitted from Overview KPIs, credit aggregates, filled lists, and signup counts, but **still listed in the Clinics directory** so you can test restore/grant. Clinic name `test` is omitted from KPIs and the directory.

## Deploy

1. Set the Supabase Edge Function secret (authoritative gate):

   ```bash
   supabase secrets set ADMIN_EMAILS=jeffreyvpatey@gmail.com
   ```

2. Deploy the functions:

   ```bash
   supabase functions deploy admin-stats --use-api
   supabase functions deploy admin-delete-account --use-api
   supabase functions deploy admin-fill-in-credits --use-api
   supabase functions deploy admin-sourced-listings --use-api
   ```

3. Ship web (`pnpm export:web` / Vercel) and/or a native build (TestFlight / App Store) that includes the admin routes. Server allowlist still gates data even if a binary is old.

## Notes

- Client helper: `apps/mobile/src/lib/platformAdmin.ts` (visibility only). Keep it in sync with `ADMIN_EMAILS`.
- Data is loaded via `admin-stats` using the service role after JWT + email allowlist checks.
- Sourced listing CRUD uses `admin-sourced-listings` (JWT + `ADMIN_EMAILS` + service role). Workers still see live sourced posts in app feeds; contact is phone / email / URL only (no in-app apply).
- Do not put the allowlist in `EXPO_PUBLIC_*` env vars.

## Adjusting fill-in credits

- Clinic directory rows have a credits action (ticket icon / “Credits” on mobile). Group sites expose **Restore free** only (free allowance is per site); paid credits are granted on the parent clinic row.
- Dialog actions: **Restore free** (writes `free_refund` ledger rows, capped at free used) or **Add credits** (`grant_fill_in_credits` purchase rows).
- Server: `admin-fill-in-credits` (JWT + `ADMIN_EMAILS`). Client: `adminAdjustFillInCredits` in `packages/api/src/adminStats.ts`.

## Deleting accounts

- Each directory row has a delete action (trash icon in the table, "Delete account" on mobile cards).
- The confirmation dialog requires typing the account's email (or `DELETE` if it has none) before the button enables.
- `admin-delete-account` re-checks the admin allowlist and the typed email server-side, refuses to delete the caller or any allowlisted admin, then runs the same teardown as in-app "Delete account" (`supabase/functions/_shared/accountDeletion.ts`: storage cleanup, `deactivate_*_account`, auth user delete).
- If a clinic still has unused fill-in credits, the dialog warns that the balance is removed and store purchases are not auto-refunded.
