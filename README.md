# MagicFishbowl

**Your AI marketing department for the customers you already have.**
Your business. Your customers. Your data.

MagicFishbowl is the business-card fishbowl on the counter, reinvented. A business
publishes a branded sign-up form (a "fishbowl") with a QR code for its counter,
open house, event or website. Every sign-up lands in that business's **private**
CRM with a record of exactly what the person agreed to. The business then
follows up with approved, permission-based email campaigns and private offers.

This repository is a **standalone product**, fully separated from
LocalRewardsCard: no shared consumer accounts, no public directory, no
cross-business search, no data exchange, and no runtime dependency on any other app.

## Two ways to run it

| | **Hosted (`MFB_MODE=multi`)** | **Dedicated (`MFB_MODE=single`)** |
|---|---|---|
| Who | Many businesses on magicfishbowl.com | One business (or a reseller's client) |
| Database | One shared Supabase project; each business's rows isolated by Row Level Security | Its own Supabase project |
| Domain | Dashboard on magicfishbowl.com; each business can add its own domain for its public pages (e.g. `join.lightkeeperrealty.com`) | The whole app on the business's own domain |
| Billing | Stripe plans with a no-card free trial | Optional (off = all features) |

"Shared database, not shared data": in hosted mode every table carries a
`business_id`, every policy checks membership, and composite foreign keys make
it impossible to point one business's record at another's. 58 database tests
prove it (see `supabase/tests`).

Everything lives in a dedicated **`mfb` Postgres schema**, so the migration can
be applied to a brand-new Supabase project *or* to an existing one without
touching other apps' tables (including the legacy `public.merchants` /
`public.members` tables).

## What's included

- **Fishbowls**: branded capture forms, QR code (PNG + printable sign), versioned publishing, unchecked-by-default consent box whose exact wording is stored with each sign-up, honeypot and per-IP rate limits, idempotent submissions.
- **Private CRM**: contacts per business, dedupe by normalized email, tags, notes, timeline, consent ledger (append-only), privacy deletion, formula-safe CSV export (owner/manager only, audited).
- **Private offers**: sign-up incentives with unique redemption codes, limits and expiry; staff redeem at the counter.
- **Campaigns**: marketers draft, owners/managers approve; content is frozen on approval; durable outbox with lease, retry/backoff and per-message results; consent and suppression re-checked at send time; postal address and one-click unsubscribe (RFC 8058) in every email; login-free preference center.
- **Teams**: owner, manager, marketer, staff, analyst roles enforced in the database. Invites by email. One person can belong to several businesses.
- **Custom domains** (hosted): add a hostname, get the GoDaddy DNS record, auto-attach to Vercel and verify.
- **Platform admin** (`/admin`): operators see every business's plan, status, team and counts (never its customer records). They can change plans, suspend or unsuspend businesses, and manage other admins, and every action is audited. See docs/DEPLOYMENT.md.
- **Billing** (hosted): Stripe Checkout/Portal, signed and de-duplicated webhooks, server-owned plan/status, plan limits enforced in the database.

## Quick start (local)

```bash
npm install
cp .env.example .env.local      # fill in Supabase keys + MFB_TOKEN_SECRET
# apply supabase/migrations/*.sql to your Supabase project, expose the `mfb` schema
npm run dev
```

![Sign up](docs/screenshots/signup.png)

Full instructions for both modes, including GoDaddy DNS: **[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)**.
How this relates to the legacy app and its audit findings: **[docs/SEPARATION.md](docs/SEPARATION.md)**.

## Checks

```bash
npm run typecheck && npm run lint && npm test && npm run build
npm run test:db    # needs psql + local Postgres 15+; applies migrations to a throwaway DB
```

## Stack

Next.js 16 (App Router) · React 19 · TypeScript · Tailwind CSS 4 · Supabase (Auth, Postgres, RLS) · Stripe · Resend · Vercel.
