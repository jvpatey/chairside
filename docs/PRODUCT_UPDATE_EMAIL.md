# Product update email (Pingram Broadcasts)

One-off ops flow to email existing clinic and professional accounts about the SMS-first / fill-in credits product update. Uses the **Canada** Pingram account and verified domain `chairsidedental.app`.

**This does not send anything by itself.** Scripts create a **draft** unless you pass `--send`.

Dashboard: [app.ca.pingram.io](https://app.ca.pingram.io)  
API: `https://api.ca.pingram.io` (override with `PINGRAM_API_URL` only if needed)

## Defaults

| Field | Value |
| ----- | ----- |
| From | `Jeffrey Patey <jeffrey@chairsidedental.app>` |
| Reply-To | `jeffreyvpatey@gmail.com` |
| Type | `product_updates` (email) |
| Greeting | `Hello,` (no name merge) |

**Why Reply-To is Gmail:** Pingram outbound is verified for `chairsidedental.app`, but **Receive mail / inbound is off**. Replies must go to an inbox you already check. Do not use `jeffrey@chairsidedental.app` as Reply-To until inbound MX is green or another mailbox receives `@chairsidedental.app`.

## Prerequisites

1. Domain outbound + tracking green in Pingram Domains (`chairsidedental.app`).
2. Deploy web so `https://chairsidedental.app/email-wordmark.png` is reachable (asset in `apps/mobile/public/email-wordmark.png`). Local HTML preview uses a **relative** path to that file (works in the browser from disk). The send script rewrites it to the hosted URL before creating a Pingram draft — so deploy before a real send, or the wordmark will break in inboxes.
3. Create the notification type (or let the first broadcast auto-create it):

```bash
export PINGRAM_API_KEY='pingram_sk_...'
./scripts/setup-pingram-notification-types.sh
```

`product_updates` is included in that script (EMAIL channel).

## 1. Export recipient lists

Run in the Supabase SQL editor (service role / dashboard). Copy emails into local files under `scripts/data/` (gitignored).

### Clinics

```sql
select distinct lower(u.email) as email
from auth.users u
join public.profiles p on p.id = u.id
where p.role = 'clinic'
  and u.email is not null
  and trim(u.email) <> ''
order by 1;
```

Save as `scripts/data/clinic-emails.txt` (one address per line).

### Professionals

```sql
select distinct lower(u.email) as email
from auth.users u
join public.profiles p on p.id = u.id
where p.role = 'worker'
  and u.email is not null
  and trim(u.email) <> ''
order by 1;
```

Save as `scripts/data/professional-emails.txt`.

Optionally drop known test accounts before sending.

## 2. Preview (do this before any full send)

### Local HTML

Open in a browser:

- [`scripts/email/product-update-clinic.html`](../scripts/email/product-update-clinic.html)
- [`scripts/email/product-update-professional.html`](../scripts/email/product-update-professional.html)

`{{ pingram.unsubscribe }}` stays literal until Pingram renders the broadcast. The wordmark should load from the local `apps/mobile/public/email-wordmark.png` path.

### Create a draft (no delivery)

```bash
export PINGRAM_API_KEY='pingram_sk_...'

./scripts/send-product-update-broadcast.sh \
  --audience clinic \
  scripts/data/clinic-emails.txt
```

Review the draft in Broadcasts at [app.ca.pingram.io](https://app.ca.pingram.io): subject, From, Reply-To, HTML, audience count.

### Send to yourself only

```bash
./scripts/send-product-update-broadcast.sh \
  --audience clinic \
  --to-me jeffreyvpatey@gmail.com \
  --send
```

Repeat with `--audience professional` if you want both templates in Gmail.

Check:

- Look / wordmark in Gmail
- Reply goes to `jeffreyvpatey@gmail.com`

## 3. Send clinics, then professionals

Only after the self-test looks right:

```bash
# Clinics
./scripts/send-product-update-broadcast.sh \
  --audience clinic \
  scripts/data/clinic-emails.txt \
  --send

# Professionals (a day or two later is fine)
./scripts/send-product-update-broadcast.sh \
  --audience professional \
  scripts/data/professional-emails.txt \
  --send
```

Without `--send`, the script only creates a new draft.

## Subjects

- Clinics: `Chairside, simplified — cover by text`
- Professionals: `Fill-ins are easier by text now`

## Related files

| Path | Role |
| ---- | ---- |
| `scripts/email/product-update-clinic.html` | Clinic HTML body |
| `scripts/email/product-update-professional.html` | Professional HTML body |
| `scripts/send-product-update-broadcast.sh` | Create draft / optional send |
| `scripts/setup-pingram-notification-types.sh` | Includes `product_updates` |
| `apps/mobile/public/email-wordmark.png` | Wordmark for email header |
| `apps/mobile/public/email-wordmark.svg` | Vector source |

## Out of scope

- In-app admin compose UI
- Syncing users into Pingram Users API filters
- Push / in-app announcement for this update
