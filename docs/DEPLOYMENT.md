# Deploying MagicFishbowl

There are two supported deployments from the same code. Pick one per Vercel project.

---

## A. Hosted multi-tenant (magicfishbowl.com)

Many businesses share **one** Supabase database. Their data never mixes: Row Level
Security limits each signed-in user to businesses they are a member of, and anonymous
visitors cannot read any table.

### 1. Supabase

1. Create a **new** Supabase project for MagicFishbowl (recommended), or choose an
   existing one. Do **not** reuse the LocalRewardsCard database: the product must keep
   working if that app goes away.
2. SQL Editor → run every file in `supabase/migrations/` in filename order
   (or `supabase db push` with the Supabase CLI).
3. **Project Settings → API → Exposed schemas** → add `mfb` (keep `public`). Without
   this, `/api/health` reports `mfb_schema_exposed: false`.
4. **Authentication → URL Configuration**:
   - Site URL: `https://www.magicfishbowl.com`
   - Redirect URLs: `https://www.magicfishbowl.com/auth/callback`, plus your preview URL pattern.
5. Authentication → Providers → Email: keep "Confirm email" on (recommended).
6. Optional: Authentication → SMTP → use Resend so auth emails come from your domain.

### 2. Vercel

1. New Project → import this repository. Framework: Next.js. Node 22+.
2. Environment variables: see `.env.example`. Minimum:
   `MFB_MODE=multi`, `NEXT_PUBLIC_APP_URL`, `MFB_PRIMARY_HOSTS`,
   `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`,
   `SUPABASE_SERVICE_ROLE_KEY`, `MFB_TOKEN_SECRET`, `CRON_SECRET`.
3. Email sending: `RESEND_API_KEY`, `EMAIL_FROM` (a verified Resend domain).
4. Billing: Stripe keys and the three `STRIPE_PRICE_*` ids. Webhook endpoint:
   `https://www.magicfishbowl.com/api/webhooks/stripe`, events
   `checkout.session.completed`, `customer.subscription.created`,
   `customer.subscription.updated`, `customer.subscription.deleted`,
   `invoice.paid`, `invoice.payment_failed`. Test mode first.
5. Custom domains for customers: create a Vercel access token and set
   `VERCEL_API_TOKEN`, `VERCEL_PROJECT_ID`, `VERCEL_TEAM_ID` (team `airealsolutions`).
6. **Cron**: `vercel.json` runs the email worker once a day (Hobby-plan safe).
   "Send now" also dispatches immediately. On a Pro plan, change the schedule to
   `*/5 * * * *` so scheduled campaigns go out on time.
7. Deploy, then open `/api/health`. It should return `"status":"ok"`.

### 3. Your domain (GoDaddy)

In Vercel → Project → Domains add `magicfishbowl.com` and `www.magicfishbowl.com`.
In GoDaddy → My Products → DNS:

| Type | Name | Value |
|---|---|---|
| A | @ | 76.76.21.21 |
| CNAME | www | cname.vercel-dns.com |

### 4. A customer's own domain (e.g. `join.lightkeeperrealty.com`)

The business owner opens **Settings → Custom domain**, enters the hostname and adds
the DNS record shown, usually:

| Type | Name | Value |
|---|---|---|
| CNAME | join | cname.vercel-dns.com |

They then click **Check**. Once live, `https://join.lightkeeperrealty.com/` shows their
newest (or chosen) fishbowl, and their campaign unsubscribe links use that domain.
Custom domains only ever serve that business's public pages. Any dashboard path
redirects to the main app.

---

## B. Dedicated single-business install

Use this for a business that wants its own database and domain, e.g. a separate
instance for Lightkeeper Realty or findanchome.com.

1. Create a **new Supabase project** for this business. Apply the migrations and expose
   `mfb` (steps A.1.2–A.1.4, using the business's domain).
2. Create a **new Vercel project** from this repository with:
   ```
   MFB_MODE=single
   NEXT_PUBLIC_APP_URL=https://crm.yourbusiness.com
   NEXT_PUBLIC_APP_NAME=Your Business Connect     # optional white label
   NEXT_PUBLIC_SUPABASE_URL / ANON_KEY / SERVICE_ROLE_KEY   (the new project)
   MFB_TOKEN_SECRET, CRON_SECRET, RESEND_API_KEY, EMAIL_FROM
   ```
   Leave the Stripe variables empty. The business is created as `unmanaged`, with all features and no billing.
3. Add the domain in Vercel and in GoDaddy (A record for an apex domain, CNAME for a subdomain).
4. Visit `/biz`, sign up, and create the business. **Only the first business can be
   created**; everyone else joins by invitation (Team page).
5. Recommended: Supabase → Authentication → disable new sign-ups after the owner
   account exists, and invite staff from the Team page instead.

In single mode `/` goes straight to the newest published fishbowl (or to `/biz` when none is published).

---

## Platform admin console (`/admin`)

Platform admins can see every business on the installation (plan, status, team,
custom domains, counts) and can change a plan, suspend or unsuspend a business,
and add or remove other admins. Every action is written to the audit log and
shown under **Admin → Activity**. Suspension notices also appear in that business's own audit log.

Admins **cannot** see any business's customer records (contacts, sign-ups, consent
or message content); the console shows counts only.

**Make the first admin.** Sign up in the app, then run this in the Supabase SQL editor:

```sql
insert into mfb.platform_admins (user_id, note)
select id, 'bootstrap' from auth.users where lower(email) = lower('you@example.com');
```

Sign in again and a **Platform admin** link appears in the sidebar. Add further admins from
**/admin/admins** (they must have signed up first). The last admin cannot be removed.

**Suspending a business** pauses its public capture pages, custom domains and
outbound email. Its data is kept, and its team can still sign in and export. Queued
emails are held and resume after the suspension is lifted. The owner sees the
reason you enter.

If a business pays through Stripe, a plan change made in `/admin` lasts only until
Stripe's next billing event. Change the subscription in Stripe to make it stick.

## Operations

- **Health**: `GET /api/health` returns booleans only, with no secrets or counts.
- **Email worker**: `GET /api/cron/dispatch` with `Authorization: Bearer $CRON_SECRET`.
- **Rotating `MFB_TOKEN_SECRET`** invalidates all existing unsubscribe links. Avoid
  rotating unless it has leaked; if you must, keep old campaigns' links in mind.
- **Backups**: enable Supabase PITR or daily backups before going live.
- **SMS** stays disabled until carrier (10DLC) registration and legal review are done.
- Have counsel review the default consent text, privacy policy and terms (they are marked as drafts).
