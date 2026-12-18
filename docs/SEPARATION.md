# Separation from LocalRewardsCard

This repository (`AIRealSolutions/Magic-fish-bowl`) is a clean, standalone
rebuild of MagicFishbowl. It reuses the legacy app's look (Tailwind brand
palette, `/biz` route layout, pricing) but **none of its network data model**.

## What changed versus the legacy `magicfishbowl` repo

| Legacy (shared with LRC) | Standalone |
|---|---|
| Global `members` table, consumer QR/NFC identity | Removed. Contacts belong to one business only. |
| Public `merchants`/`offers` readable for discovery | No anonymous table access at all. Public pages go through narrow server RPCs. |
| `subdomain_orgs` white-label network | Replaced by per-business custom domains and per-install white label (`NEXT_PUBLIC_APP_NAME`). |
| Trigger copies member data into CRM on redemption | Removed. Consent is recorded only from an affirmative, unchecked box or an attributed staff record. |
| Tables in `public` | Tables in a dedicated `mfb` schema, so they coexist with legacy tables during cutover. |

## Audit findings (MF-01 … MF-12) addressed in code

| ID | Status |
|---|---|
| MF-01 network coupling | Done: separate schema, no member identity, no LRC calls. Deploy to a new Supabase + Vercel project. |
| MF-02 failing build | Done: fresh Next 16 app; `useSearchParams` wrapped in Suspense; CI builds on every PR. |
| MF-03 merchant creation trusted client user_id/plan | Done: user comes from the session; plan/status set server-side in `mfb.create_business`. |
| MF-04 public merchant/offer reads | Done: no anon grants; column-level grants; billing columns not client-writable (tested). |
| MF-05 schema drift / consent column missing | Done: single migration source; append-only `consent_events`; normalized per-business unique email. |
| MF-06 automatic CRM copy | Done: removed. |
| MF-07 non-compliant email | Done: escaped content, postal address required, signed one-click unsubscribe, suppression, per-message provider results. |
| MF-08 cookie-carrying service client, cross-tenant FKs | Done: stateless admin client; composite `(business_id, id)` FKs (tested). |
| MF-09 CSV export | Done: formula-safe cells, consent columns, owner/manager only, audit log. |
| MF-10 Stripe webhook | Done: event de-duplication, subscription re-fetched from Stripe (order-safe), DB errors return 500 so Stripe retries. |
| MF-11 terms/privacy | Rewritten for standalone use; marked as drafts for counsel. |
| MF-12 missing capture/campaign features | Fishbowls, offers, campaigns and team are built. AI studio, social scheduling and booking are next (phases 3–5). |

## Moving existing customers (not automated, by design)

The plan's stop gates still apply: there is no automatic import from the legacy
database. When the legacy production database is identified:

1. Back it up and inventory `merchants`, `crm_contacts` and Stripe subscription ids.
2. For each business that opts in, create it in the new app (or insert into
   `mfb.businesses` with its existing `stripe_customer_id`/`stripe_subscription_id`
   so billing continues), add the owner membership, and import contacts with
   `source = 'import'` and **no consent events**. Unknown historic consent means
   *not opted in*. Ask those contacts to opt in through a fishbowl.
3. Point Stripe's webhook to the new deployment only after the subscriptions are mapped.
4. Keep the legacy app read-only until both product owners sign off.
