-- =============================================================================
-- MagicFishbowl standalone core schema
--
-- Everything lives in the dedicated `mfb` Postgres schema so this migration can
-- be applied to:
--   * a brand-new Supabase project (self-hosted / dedicated install), or
--   * a Supabase project that is shared with other apps (hosted multi-tenant),
-- without touching or depending on any other app's tables (e.g. the legacy
-- LocalRewardsCard/MagicFishbowl `public.members`, `public.merchants`, ...).
--
-- Tenant isolation: every row belongs to exactly one business. Row Level
-- Security grants access only through an active row in mfb.business_members.
-- Nothing in this schema is readable by `anon`. Public capture goes through a
-- server route that calls SECURITY DEFINER functions granted to service_role
-- only.
--
-- After applying: Supabase Dashboard -> Project Settings -> API -> "Exposed
-- schemas" -> add `mfb` (see docs/DEPLOYMENT.md).
-- =============================================================================

create extension if not exists pgcrypto with schema extensions;

create schema if not exists mfb;
revoke all on schema mfb from public;
grant usage on schema mfb to anon, authenticated, service_role;

-- Default privileges: new tables are not readable unless granted explicitly.
alter default privileges in schema mfb revoke all on tables from public, anon, authenticated;
alter default privileges in schema mfb revoke execute on functions from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Utility
-- -----------------------------------------------------------------------------
create or replace function mfb.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

create or replace function mfb.normalize_email(p text) returns text
language sql immutable set search_path = '' as $$
  select nullif(lower(btrim(p)), '')
$$;

-- US-centric E.164 normalisation; non-US numbers must be entered with "+".
create or replace function mfb.normalize_phone(p text) returns text
language plpgsql immutable set search_path = '' as $$
declare d text;
begin
  if p is null or btrim(p) = '' then return null; end if;
  d := regexp_replace(p, '[^0-9]', '', 'g');
  if btrim(p) like '+%' then return '+' || d; end if;
  if length(d) = 10 then return '+1' || d; end if;
  if length(d) = 11 and left(d, 1) = '1' then return '+' || d; end if;
  return '+' || d;
end $$;

-- -----------------------------------------------------------------------------
-- Businesses (tenants) and memberships
-- -----------------------------------------------------------------------------
create table mfb.businesses (
  id                     uuid primary key default gen_random_uuid(),
  name                   text not null check (char_length(name) between 1 and 120),
  slug                   text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,46}[a-z0-9]$'),
  category               text,
  -- Postal address is required before marketing email can be sent (CAN-SPAM).
  postal_address         text check (postal_address is null or char_length(postal_address) <= 300),
  phone                  text,
  website                text,
  reply_to_email         text,
  timezone               text not null default 'America/New_York',
  brand                  jsonb not null default '{}'::jsonb,
  -- Billing fields: server-owned. `authenticated` has no UPDATE grant on these.
  plan                   text not null default 'starter' check (plan in ('starter','pro','agency')),
  subscription_status    text not null default 'trialing'
                           check (subscription_status in ('trialing','active','past_due','canceled','unmanaged')),
  trial_ends_at          timestamptz,
  stripe_customer_id     text unique,
  stripe_subscription_id text unique,
  created_by             uuid references auth.users(id) on delete set null,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now()
);
create trigger businesses_touch before update on mfb.businesses
  for each row execute function mfb.touch_updated_at();

create table mfb.business_members (
  business_id uuid not null references mfb.businesses(id) on delete cascade,
  user_id     uuid not null references auth.users(id) on delete cascade,
  role        text not null check (role in ('owner','manager','marketer','staff','analyst')),
  status      text not null default 'active' check (status in ('active','disabled')),
  created_at  timestamptz not null default now(),
  primary key (business_id, user_id)
);
create index business_members_user_idx on mfb.business_members(user_id);

create table mfb.business_invites (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references mfb.businesses(id) on delete cascade,
  email       text not null,
  role        text not null check (role in ('manager','marketer','staff','analyst')),
  token_hash  text not null unique,
  invited_by  uuid references auth.users(id) on delete set null,
  expires_at  timestamptz not null default now() + interval '7 days',
  accepted_at timestamptz,
  created_at  timestamptz not null default now()
);
create index business_invites_business_idx on mfb.business_invites(business_id);

-- Custom domains for a business's PUBLIC pages (capture forms, preference
-- centre). In single-tenant installs the whole deployment is on the owner's
-- domain and this table is optional.
create table mfb.business_domains (
  id               uuid primary key default gen_random_uuid(),
  business_id      uuid not null references mfb.businesses(id) on delete cascade,
  hostname         text not null unique
                     check (hostname = lower(hostname) and hostname ~ '^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$'),
  status           text not null default 'pending' check (status in ('pending','active','error')),
  default_fishbowl uuid,
  verification     jsonb not null default '[]'::jsonb,
  last_checked_at  timestamptz,
  created_at       timestamptz not null default now()
);
create index business_domains_business_idx on mfb.business_domains(business_id);

-- -----------------------------------------------------------------------------
-- Role helpers (used by RLS). SECURITY DEFINER so they can read memberships
-- without recursive RLS; fixed search_path; callable by authenticated only.
-- -----------------------------------------------------------------------------
create or replace function mfb.has_role(p_business uuid, p_roles text[] default null)
returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from mfb.business_members m
    where m.business_id = p_business
      and m.user_id = (select auth.uid())
      and m.status = 'active'
      and (p_roles is null or m.role = any (p_roles))
  )
$$;
revoke all on function mfb.has_role(uuid, text[]) from public;
grant execute on function mfb.has_role(uuid, text[]) to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Private contacts (one business only; never merged across businesses)
-- -----------------------------------------------------------------------------
create table mfb.contacts (
  id                uuid primary key default gen_random_uuid(),
  business_id       uuid not null references mfb.businesses(id) on delete cascade,
  full_name         text check (full_name is null or char_length(full_name) <= 120),
  email             text check (email is null or char_length(email) <= 254),
  phone             text check (phone is null or char_length(phone) <= 32),
  email_normalized  text generated always as (mfb.normalize_email(email)) stored,
  phone_normalized  text generated always as (mfb.normalize_phone(phone)) stored,
  notes             text check (notes is null or char_length(notes) <= 4000),
  tags              text[] not null default '{}',
  source            text not null default 'manual' check (source in ('fishbowl','import','manual')),
  source_ref        uuid,
  last_contacted_at timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  check (email is not null or phone is not null),
  unique (business_id, id)
);
create unique index contacts_business_email_uq on mfb.contacts(business_id, email_normalized) where email_normalized is not null;
create index contacts_business_phone_idx on mfb.contacts(business_id, phone_normalized) where phone_normalized is not null;
create index contacts_business_created_idx on mfb.contacts(business_id, created_at desc);
create trigger contacts_touch before update on mfb.contacts
  for each row execute function mfb.touch_updated_at();

-- Append-only consent ledger. Effective permission = latest event per
-- (contact, channel, purpose). Unknown = NOT permitted.
create table mfb.consent_events (
  id                 uuid primary key default gen_random_uuid(),
  business_id        uuid not null,
  contact_id         uuid not null,
  channel            text not null check (channel in ('email','sms')),
  purpose            text not null default 'marketing' check (purpose in ('marketing','transactional')),
  decision           text not null check (decision in ('granted','revoked')),
  source             text not null check (source in ('fishbowl','preference_center','unsubscribe_link','manual','import','provider')),
  disclosure_text    text,
  disclosure_version text,
  evidence           jsonb not null default '{}'::jsonb,
  actor_user_id      uuid references auth.users(id) on delete set null,
  occurred_at        timestamptz not null default now(),
  foreign key (business_id, contact_id) references mfb.contacts(business_id, id) on delete cascade
);
create index consent_events_contact_idx on mfb.consent_events(contact_id, channel, purpose, occurred_at desc);

create view mfb.contact_consent_status with (security_invoker = true) as
  select distinct on (contact_id, channel, purpose)
         business_id, contact_id, channel, purpose, decision, source, occurred_at
  from mfb.consent_events
  order by contact_id, channel, purpose, occurred_at desc, id desc;

create table mfb.suppressions (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references mfb.businesses(id) on delete cascade,
  channel     text not null check (channel in ('email','sms')),
  address     text not null,
  reason      text not null check (reason in ('unsubscribe','bounce','complaint','manual')),
  created_at  timestamptz not null default now(),
  unique (business_id, channel, address)
);

-- -----------------------------------------------------------------------------
-- Private offers (incentives a business gives its own customers)
-- -----------------------------------------------------------------------------
create table mfb.offers (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references mfb.businesses(id) on delete cascade,
  title       text not null check (char_length(title) between 1 and 120),
  description text check (description is null or char_length(description) <= 1000),
  terms       text check (terms is null or char_length(terms) <= 1000),
  expires_at  timestamptz,
  max_claims  integer check (max_claims is null or max_claims > 0),
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  unique (business_id, id)
);

create table mfb.offer_claims (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  offer_id    uuid not null,
  contact_id  uuid not null,
  code        text not null,
  status      text not null default 'issued' check (status in ('issued','redeemed','void')),
  issued_at   timestamptz not null default now(),
  redeemed_at timestamptz,
  redeemed_by uuid references auth.users(id) on delete set null,
  unique (business_id, code),
  unique (offer_id, contact_id),
  foreign key (business_id, offer_id) references mfb.offers(business_id, id) on delete cascade,
  foreign key (business_id, contact_id) references mfb.contacts(business_id, id) on delete cascade
);

-- -----------------------------------------------------------------------------
-- Fishbowls: the digital "drop your card in the bowl" capture forms
-- -----------------------------------------------------------------------------
create table mfb.fishbowls (
  id               uuid primary key default gen_random_uuid(),
  business_id      uuid not null references mfb.businesses(id) on delete cascade,
  slug             text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{2,62}[a-z0-9]$'),
  name             text not null check (char_length(name) between 1 and 120),
  location_label   text,
  status           text not null default 'draft' check (status in ('draft','published','archived')),
  headline         text not null default 'Join our list',
  description      text,
  ask_phone        boolean not null default true,
  require_phone    boolean not null default false,
  email_consent_text text not null default
    'Yes, email me news and special offers. I can unsubscribe at any time.',
  sms_enabled      boolean not null default false,
  sms_consent_text text,
  thank_you_text   text not null default 'Thanks! You''re in the fishbowl.',
  offer_id         uuid,
  version          integer not null default 0,
  published_at     timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (business_id, id),
  foreign key (business_id, offer_id) references mfb.offers(business_id, id) on delete set null (offer_id)
);
create index fishbowls_business_idx on mfb.fishbowls(business_id);
create trigger fishbowls_touch before update on mfb.fishbowls
  for each row execute function mfb.touch_updated_at();

alter table mfb.business_domains
  add constraint business_domains_fishbowl_fk
  foreign key (business_id, default_fishbowl) references mfb.fishbowls(business_id, id) on delete set null (default_fishbowl);

create table mfb.fishbowl_submissions (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  fishbowl_id uuid not null,
  contact_id  uuid not null,
  nonce       text not null check (char_length(nonce) between 8 and 64),
  version     integer not null,
  created_at  timestamptz not null default now(),
  unique (fishbowl_id, nonce),
  foreign key (business_id, fishbowl_id) references mfb.fishbowls(business_id, id) on delete cascade,
  foreign key (business_id, contact_id) references mfb.contacts(business_id, id) on delete cascade
);
create index fishbowl_submissions_business_idx on mfb.fishbowl_submissions(business_id, created_at desc);

-- -----------------------------------------------------------------------------
-- Campaigns and durable outbox
-- -----------------------------------------------------------------------------
create table mfb.campaigns (
  id           uuid primary key default gen_random_uuid(),
  business_id  uuid not null references mfb.businesses(id) on delete cascade,
  name         text not null check (char_length(name) between 1 and 120),
  channel      text not null default 'email' check (channel in ('email')),
  subject      text not null default '' check (char_length(subject) <= 200),
  body_text    text not null default '' check (char_length(body_text) <= 20000),
  segment_tag  text,
  status       text not null default 'draft' check (status in ('draft','scheduled','sending','sent','canceled')),
  scheduled_at timestamptz,
  approved_by  uuid references auth.users(id) on delete set null,
  approved_at  timestamptz,
  completed_at timestamptz,
  created_by   uuid references auth.users(id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (business_id, id)
);
create index campaigns_business_idx on mfb.campaigns(business_id, created_at desc);
create trigger campaigns_touch before update on mfb.campaigns
  for each row execute function mfb.touch_updated_at();

create table mfb.message_outbox (
  id           uuid primary key default gen_random_uuid(),
  business_id  uuid not null,
  campaign_id  uuid not null,
  contact_id   uuid not null,
  channel      text not null check (channel in ('email')),
  to_address   text not null,
  status       text not null default 'queued' check (status in ('queued','sending','sent','skipped','failed')),
  attempts     integer not null default 0,
  locked_until timestamptz,
  last_error   text,
  provider_id  text,
  created_at   timestamptz not null default now(),
  sent_at      timestamptz,
  unique (campaign_id, contact_id),
  foreign key (business_id, campaign_id) references mfb.campaigns(business_id, id) on delete cascade,
  foreign key (business_id, contact_id) references mfb.contacts(business_id, id) on delete cascade
);
create index message_outbox_ready_idx on mfb.message_outbox(status, locked_until) where status in ('queued','sending');

-- -----------------------------------------------------------------------------
-- Billing webhook dedupe, rate limits and audit
-- -----------------------------------------------------------------------------
create table mfb.billing_events (
  id           text primary key,          -- Stripe event id
  type         text not null,
  received_at  timestamptz not null default now(),
  processed_at timestamptz
);

create table mfb.rate_limits (
  bucket       text not null,
  window_start timestamptz not null,
  hits         integer not null default 0,
  primary key (bucket, window_start)
);

create table mfb.audit_log (
  id            bigint generated always as identity primary key,
  business_id   uuid references mfb.businesses(id) on delete cascade,
  actor_user_id uuid references auth.users(id) on delete set null,
  action        text not null,
  target        text,
  meta          jsonb not null default '{}'::jsonb,
  created_at    timestamptz not null default now()
);
create index audit_log_business_idx on mfb.audit_log(business_id, created_at desc);

-- =============================================================================
-- Plan limits (enforced in the database so the REST API cannot bypass them)
-- =============================================================================
create or replace function mfb.plan_limit(p_business uuid, p_key text) returns integer
language sql stable security definer set search_path = '' as $$
  select case
    when b.subscription_status = 'unmanaged' or b.plan = 'agency' then null
    when p_key = 'fishbowls' then case b.plan when 'starter' then 3  else 25 end
    when p_key = 'offers'    then case b.plan when 'starter' then 3  else 25 end
    when p_key = 'members'   then case b.plan when 'starter' then 3  else 10 end
    else null end
  from mfb.businesses b where b.id = p_business
$$;
revoke all on function mfb.plan_limit(uuid, text) from public;
grant execute on function mfb.plan_limit(uuid, text) to authenticated, service_role;

create or replace function mfb.enforce_plan_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare lim integer; cnt integer;
begin
  lim := mfb.plan_limit(new.business_id, tg_argv[0]);
  if lim is null then return new; end if;
  execute format('select count(*) from mfb.%I where business_id = $1', tg_table_name) into cnt using new.business_id;
  if cnt >= lim then
    raise exception 'Plan limit reached for %: % allowed', tg_argv[0], lim using errcode = 'P0001', hint = 'plan_limit';
  end if;
  return new;
end $$;

create trigger fishbowls_limit before insert on mfb.fishbowls
  for each row execute function mfb.enforce_plan_limit('fishbowls');
create trigger offers_limit before insert on mfb.offers
  for each row execute function mfb.enforce_plan_limit('offers');
create trigger members_limit before insert on mfb.business_members
  for each row execute function mfb.enforce_plan_limit('members');

create or replace function mfb.subscription_ok(p_business uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select b.subscription_status in ('active','unmanaged')
        or (b.subscription_status = 'trialing' and (b.trial_ends_at is null or b.trial_ends_at > now()))
        or (b.subscription_status = 'past_due')
    from mfb.businesses b where b.id = p_business), false)
$$;
revoke all on function mfb.subscription_ok(uuid) from public;
grant execute on function mfb.subscription_ok(uuid) to authenticated, service_role;

-- =============================================================================
-- Row Level Security
-- =============================================================================
alter table mfb.businesses           enable row level security;
alter table mfb.business_members     enable row level security;
alter table mfb.business_invites     enable row level security;
alter table mfb.business_domains     enable row level security;
alter table mfb.contacts             enable row level security;
alter table mfb.consent_events       enable row level security;
alter table mfb.suppressions         enable row level security;
alter table mfb.offers               enable row level security;
alter table mfb.offer_claims         enable row level security;
alter table mfb.fishbowls            enable row level security;
alter table mfb.fishbowl_submissions enable row level security;
alter table mfb.campaigns            enable row level security;
alter table mfb.message_outbox       enable row level security;
alter table mfb.billing_events       enable row level security;
alter table mfb.rate_limits          enable row level security;
alter table mfb.audit_log            enable row level security;

-- businesses: members read; owner/manager update profile columns only.
create policy businesses_select on mfb.businesses for select to authenticated
  using (mfb.has_role(id));
create policy businesses_update on mfb.businesses for update to authenticated
  using (mfb.has_role(id, array['owner','manager']))
  with check (mfb.has_role(id, array['owner','manager']));
grant select on mfb.businesses to authenticated;
grant update (name, category, postal_address, phone, website, reply_to_email, timezone, brand)
  on mfb.businesses to authenticated;

-- members: everyone in the business can see the team; only owners change it.
create policy members_select on mfb.business_members for select to authenticated
  using (mfb.has_role(business_id));
create policy members_update on mfb.business_members for update to authenticated
  using (mfb.has_role(business_id, array['owner'])) with check (mfb.has_role(business_id, array['owner']));
create policy members_delete on mfb.business_members for delete to authenticated
  using (mfb.has_role(business_id, array['owner']));
grant select, delete on mfb.business_members to authenticated;
grant update (role, status) on mfb.business_members to authenticated;

create policy invites_select on mfb.business_invites for select to authenticated
  using (mfb.has_role(business_id, array['owner','manager']));
create policy invites_delete on mfb.business_invites for delete to authenticated
  using (mfb.has_role(business_id, array['owner']));
grant select (id, business_id, email, role, expires_at, accepted_at, created_at) on mfb.business_invites to authenticated;
grant delete on mfb.business_invites to authenticated;

create policy domains_select on mfb.business_domains for select to authenticated
  using (mfb.has_role(business_id));
create policy domains_update on mfb.business_domains for update to authenticated
  using (mfb.has_role(business_id, array['owner'])) with check (mfb.has_role(business_id, array['owner']));
create policy domains_delete on mfb.business_domains for delete to authenticated
  using (mfb.has_role(business_id, array['owner']));
grant select, delete on mfb.business_domains to authenticated;
grant update (default_fishbowl) on mfb.business_domains to authenticated;

-- contacts: operators can view and add; owner/manager can delete. Analysts
-- get aggregates only (no PII).
create policy contacts_select on mfb.contacts for select to authenticated
  using (mfb.has_role(business_id, array['owner','manager','marketer','staff']));
create policy contacts_insert on mfb.contacts for insert to authenticated
  with check (mfb.has_role(business_id, array['owner','manager','marketer','staff']) and source = 'manual');
create policy contacts_update on mfb.contacts for update to authenticated
  using (mfb.has_role(business_id, array['owner','manager','marketer','staff']))
  with check (mfb.has_role(business_id, array['owner','manager','marketer','staff']));
create policy contacts_delete on mfb.contacts for delete to authenticated
  using (mfb.has_role(business_id, array['owner','manager']));
grant select, delete on mfb.contacts to authenticated;
grant insert (business_id, full_name, email, phone, notes, tags, source) on mfb.contacts to authenticated;
grant update (full_name, email, phone, notes, tags) on mfb.contacts to authenticated;

-- consent: read by operators; staff may record a manual decision they witnessed
-- (attributed to themselves). Ledger is append-only for everyone.
create policy consent_select on mfb.consent_events for select to authenticated
  using (mfb.has_role(business_id, array['owner','manager','marketer','staff']));
create policy consent_insert on mfb.consent_events for insert to authenticated
  with check (
    mfb.has_role(business_id, array['owner','manager','marketer','staff'])
    and source = 'manual' and actor_user_id = (select auth.uid()));
grant select on mfb.consent_events to authenticated;
grant insert (business_id, contact_id, channel, purpose, decision, source, disclosure_text, evidence, actor_user_id)
  on mfb.consent_events to authenticated;
grant select on mfb.contact_consent_status to authenticated;

create policy suppressions_select on mfb.suppressions for select to authenticated
  using (mfb.has_role(business_id, array['owner','manager','marketer']));
create policy suppressions_insert on mfb.suppressions for insert to authenticated
  with check (mfb.has_role(business_id, array['owner','manager','marketer']) and reason = 'manual');
grant select on mfb.suppressions to authenticated;
grant insert (business_id, channel, address, reason) on mfb.suppressions to authenticated;

-- offers
create policy offers_select on mfb.offers for select to authenticated using (mfb.has_role(business_id));
create policy offers_insert on mfb.offers for insert to authenticated
  with check (mfb.has_role(business_id, array['owner','manager','marketer']));
create policy offers_update on mfb.offers for update to authenticated
  using (mfb.has_role(business_id, array['owner','manager','marketer']))
  with check (mfb.has_role(business_id, array['owner','manager','marketer']));
create policy offers_delete on mfb.offers for delete to authenticated
  using (mfb.has_role(business_id, array['owner','manager']));
grant select, delete on mfb.offers to authenticated;
grant insert (business_id, title, description, terms, expires_at, max_claims, is_active) on mfb.offers to authenticated;
grant update (title, description, terms, expires_at, max_claims, is_active) on mfb.offers to authenticated;

create policy claims_select on mfb.offer_claims for select to authenticated
  using (mfb.has_role(business_id, array['owner','manager','marketer','staff']));
grant select on mfb.offer_claims to authenticated;
-- Redemption goes through mfb.redeem_claim() (below).

-- fishbowls
create policy fishbowls_select on mfb.fishbowls for select to authenticated using (mfb.has_role(business_id));
create policy fishbowls_insert on mfb.fishbowls for insert to authenticated
  with check (mfb.has_role(business_id, array['owner','manager','marketer']) and status = 'draft');
create policy fishbowls_update on mfb.fishbowls for update to authenticated
  using (mfb.has_role(business_id, array['owner','manager','marketer']))
  with check (mfb.has_role(business_id, array['owner','manager','marketer']));
create policy fishbowls_delete on mfb.fishbowls for delete to authenticated
  using (mfb.has_role(business_id, array['owner','manager']));
grant select, delete on mfb.fishbowls to authenticated;
grant insert (business_id, slug, name, location_label, headline, description, ask_phone, require_phone,
              email_consent_text, sms_enabled, sms_consent_text, thank_you_text, offer_id, status)
  on mfb.fishbowls to authenticated;
grant update (name, location_label, headline, description, ask_phone, require_phone,
              email_consent_text, sms_enabled, sms_consent_text, thank_you_text, offer_id)
  on mfb.fishbowls to authenticated;
-- status/version changes go through mfb.set_fishbowl_status().

create policy submissions_select on mfb.fishbowl_submissions for select to authenticated
  using (mfb.has_role(business_id));
grant select on mfb.fishbowl_submissions to authenticated;

-- campaigns: marketers draft; sending/scheduling is service-side after an
-- owner/manager approval (mfb.queue_campaign).
create policy campaigns_select on mfb.campaigns for select to authenticated
  using (mfb.has_role(business_id, array['owner','manager','marketer','analyst']));
create policy campaigns_insert on mfb.campaigns for insert to authenticated
  with check (mfb.has_role(business_id, array['owner','manager','marketer']) and status = 'draft');
create policy campaigns_update on mfb.campaigns for update to authenticated
  using (mfb.has_role(business_id, array['owner','manager','marketer']) and status = 'draft')
  with check (mfb.has_role(business_id, array['owner','manager','marketer']) and status = 'draft');
create policy campaigns_delete on mfb.campaigns for delete to authenticated
  using (mfb.has_role(business_id, array['owner','manager','marketer']) and status = 'draft');
grant select, delete on mfb.campaigns to authenticated;
grant insert (business_id, name, subject, body_text, segment_tag, created_by) on mfb.campaigns to authenticated;
grant update (name, subject, body_text, segment_tag) on mfb.campaigns to authenticated;

create policy outbox_select on mfb.message_outbox for select to authenticated
  using (mfb.has_role(business_id, array['owner','manager','marketer']));
grant select (id, business_id, campaign_id, contact_id, channel, status, attempts, last_error, created_at, sent_at)
  on mfb.message_outbox to authenticated;

create policy audit_select on mfb.audit_log for select to authenticated
  using (mfb.has_role(business_id, array['owner','manager']));
grant select on mfb.audit_log to authenticated;

-- billing_events and rate_limits: no client policies -> service role only.

-- Service role (server-side only) needs full access.
grant all on all tables in schema mfb to service_role;
grant usage, select on all sequences in schema mfb to service_role;

-- =============================================================================
-- Server-side operations (SECURITY DEFINER, service_role only unless noted)
-- =============================================================================

-- Create a business and its owner membership. Plan/status are server-set.
create or replace function mfb.create_business(
  p_user_id uuid, p_name text, p_slug text, p_category text, p_postal_address text,
  p_timezone text, p_status text default 'trialing', p_trial_days integer default 14)
returns uuid
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare v_id uuid;
begin
  if p_status not in ('trialing','unmanaged') then
    raise exception 'invalid initial status';
  end if;
  insert into mfb.businesses (name, slug, category, postal_address, timezone, subscription_status, trial_ends_at, created_by)
  values (p_name, p_slug, p_category, p_postal_address, coalesce(p_timezone, 'America/New_York'),
          p_status, case when p_status = 'trialing' then now() + make_interval(days => p_trial_days) end, p_user_id)
  returning id into v_id;
  insert into mfb.business_members (business_id, user_id, role) values (v_id, p_user_id, 'owner');
  insert into mfb.audit_log (business_id, actor_user_id, action) values (v_id, p_user_id, 'business.created');
  return v_id;
end $$;

-- Public read of a published fishbowl (no contact data).
create or replace function mfb.get_public_fishbowl(p_slug text)
returns table (
  fishbowl_id uuid, business_id uuid, business_name text, business_slug text, brand jsonb,
  postal_address text, headline text, description text, ask_phone boolean, require_phone boolean,
  email_consent_text text, sms_enabled boolean, sms_consent_text text, thank_you_text text,
  version integer, offer_title text, offer_description text)
language sql stable security definer set search_path = '' as $$
  select f.id, b.id, b.name, b.slug, b.brand, b.postal_address, f.headline, f.description,
         f.ask_phone, f.require_phone, f.email_consent_text, f.sms_enabled, f.sms_consent_text,
         f.thank_you_text, f.version, o.title, o.description
  from mfb.fishbowls f
  join mfb.businesses b on b.id = f.business_id
  left join mfb.offers o on o.id = f.offer_id and o.business_id = f.business_id
       and o.is_active and (o.expires_at is null or o.expires_at > now())
  where f.slug = p_slug and f.status = 'published'
$$;

-- Fixed-window rate limiter. Returns true if the call is allowed.
create or replace function mfb.rate_limit_hit(p_bucket text, p_window_seconds integer, p_max integer)
returns boolean
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare v_start timestamptz; v_hits integer;
begin
  v_start := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  insert into mfb.rate_limits (bucket, window_start, hits) values (p_bucket, v_start, 1)
  on conflict (bucket, window_start) do update set hits = mfb.rate_limits.hits + 1
  returning hits into v_hits;
  delete from mfb.rate_limits where window_start < now() - interval '1 day';
  return v_hits <= p_max;
end $$;

-- Public fishbowl submission: idempotent by (fishbowl, nonce); upserts the
-- contact for THIS business only; records consent exactly as shown.
create or replace function mfb.submit_fishbowl(
  p_slug text, p_version integer, p_nonce text, p_full_name text, p_email text, p_phone text,
  p_email_opt_in boolean, p_sms_opt_in boolean, p_evidence jsonb default '{}'::jsonb)
returns table (submission_id uuid, contact_id uuid, business_id uuid, claim_code text, duplicate boolean)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  f record; v_contact uuid; v_sub uuid; v_code text; v_email text; v_phone text;
  v_existing record; v_claims integer; v_offer record;
begin
  select fb.*, b.id as b_id into f
  from mfb.fishbowls fb join mfb.businesses b on b.id = fb.business_id
  where fb.slug = p_slug and fb.status = 'published';
  if not found then raise exception 'fishbowl_not_found' using errcode = 'P0002'; end if;
  if p_version is distinct from f.version then
    raise exception 'fishbowl_version_changed' using errcode = 'P0001';
  end if;

  -- Idempotency: replay returns the original receipt.
  select s.id, s.contact_id into v_existing from mfb.fishbowl_submissions s
   where s.fishbowl_id = f.id and s.nonce = p_nonce;
  if found then
    select c.code into v_code from mfb.offer_claims c
     where c.business_id = f.business_id and c.contact_id = v_existing.contact_id and c.offer_id = f.offer_id;
    return query select v_existing.id, v_existing.contact_id, f.business_id, v_code, true;
    return;
  end if;

  v_email := mfb.normalize_email(p_email);
  v_phone := mfb.normalize_phone(p_phone);
  if v_email is null and v_phone is null then raise exception 'contact_required' using errcode = 'P0001'; end if;
  if f.require_phone and v_phone is null then raise exception 'phone_required' using errcode = 'P0001'; end if;

  if v_email is not null then
    select c.id into v_contact from mfb.contacts c where c.business_id = f.business_id and c.email_normalized = v_email;
  elsif v_phone is not null then
    select c.id into v_contact from mfb.contacts c
     where c.business_id = f.business_id and c.phone_normalized = v_phone and c.email_normalized is null
     order by c.created_at limit 1;
  end if;

  if v_contact is null then
    insert into mfb.contacts (business_id, full_name, email, phone, source, source_ref)
    values (f.business_id, nullif(btrim(p_full_name), ''), nullif(btrim(p_email), ''), nullif(btrim(p_phone), ''), 'fishbowl', f.id)
    on conflict (business_id, email_normalized) where email_normalized is not null
      do update set full_name = coalesce(mfb.contacts.full_name, excluded.full_name)
    returning id into v_contact;
  else
    update mfb.contacts c set
      full_name = coalesce(nullif(btrim(p_full_name), ''), c.full_name),
      phone     = coalesce(c.phone, nullif(btrim(p_phone), ''))
    where c.id = v_contact;
  end if;

  insert into mfb.fishbowl_submissions (business_id, fishbowl_id, contact_id, nonce, version)
  values (f.business_id, f.id, v_contact, p_nonce, f.version)
  on conflict (fishbowl_id, nonce) do nothing
  returning id into v_sub;
  if v_sub is null then
    -- Lost a concurrent race with the same nonce.
    select s.id into v_sub from mfb.fishbowl_submissions s where s.fishbowl_id = f.id and s.nonce = p_nonce;
    return query select v_sub, v_contact, f.business_id, null::text, true;
    return;
  end if;

  -- Consent: only an affirmative, unchecked-by-default box counts.
  if p_email_opt_in and v_email is not null then
    insert into mfb.consent_events (business_id, contact_id, channel, purpose, decision, source,
                                    disclosure_text, disclosure_version, evidence)
    values (f.business_id, v_contact, 'email', 'marketing', 'granted', 'fishbowl',
            f.email_consent_text, f.id::text || ':v' || f.version, coalesce(p_evidence, '{}'::jsonb) || jsonb_build_object('submission_id', v_sub));
    delete from mfb.suppressions s where s.business_id = f.business_id and s.channel = 'email'
      and s.address = v_email and s.reason = 'unsubscribe';
  end if;
  if p_sms_opt_in and f.sms_enabled and v_phone is not null and f.sms_consent_text is not null then
    insert into mfb.consent_events (business_id, contact_id, channel, purpose, decision, source,
                                    disclosure_text, disclosure_version, evidence)
    values (f.business_id, v_contact, 'sms', 'marketing', 'granted', 'fishbowl',
            f.sms_consent_text, f.id::text || ':v' || f.version, coalesce(p_evidence, '{}'::jsonb) || jsonb_build_object('submission_id', v_sub));
  end if;

  -- Optional private incentive.
  if f.offer_id is not null then
    select o.* into v_offer from mfb.offers o
     where o.id = f.offer_id and o.business_id = f.business_id and o.is_active
       and (o.expires_at is null or o.expires_at > now())
     for update;
    if found then
      select count(*) into v_claims from mfb.offer_claims c where c.offer_id = v_offer.id;
      if v_offer.max_claims is null or v_claims < v_offer.max_claims then
        v_code := upper(substr(encode(extensions.gen_random_bytes(6), 'hex'), 1, 8));
        insert into mfb.offer_claims (business_id, offer_id, contact_id, code)
        values (f.business_id, v_offer.id, v_contact, v_code)
        on conflict (offer_id, contact_id) do nothing;
        select c.code into v_code from mfb.offer_claims c where c.offer_id = v_offer.id and c.contact_id = v_contact;
      end if;
    end if;
  end if;

  return query select v_sub, v_contact, f.business_id, v_code, false;
end $$;

-- Publish / unpublish / archive (bumps version on publish so stale forms are
-- rejected and consent evidence references the exact text shown).
create or replace function mfb.set_fishbowl_status(p_fishbowl uuid, p_status text)
returns integer
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare v_business uuid; v_version integer;
begin
  select business_id into v_business from mfb.fishbowls where id = p_fishbowl;
  if v_business is null or not mfb.has_role(v_business, array['owner','manager','marketer']) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_status not in ('draft','published','archived') then raise exception 'invalid status'; end if;
  update mfb.fishbowls set
    status = p_status,
    version = case when p_status = 'published' then version + 1 else version end,
    published_at = case when p_status = 'published' then now() else published_at end
  where id = p_fishbowl
  returning version into v_version;
  insert into mfb.audit_log (business_id, actor_user_id, action, target)
  values (v_business, auth.uid(), 'fishbowl.' || p_status, p_fishbowl::text);
  return v_version;
end $$;
revoke all on function mfb.set_fishbowl_status(uuid, text) from public;
grant execute on function mfb.set_fishbowl_status(uuid, text) to authenticated;

-- Staff redeem an issued claim code at the counter.
create or replace function mfb.redeem_claim(p_business uuid, p_code text)
returns table (claim_id uuid, offer_title text, contact_name text, status text)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare v record;
begin
  if not mfb.has_role(p_business, array['owner','manager','marketer','staff']) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select c.id, c.status, o.title, ct.full_name into v
  from mfb.offer_claims c join mfb.offers o on o.id = c.offer_id join mfb.contacts ct on ct.id = c.contact_id
  where c.business_id = p_business and c.code = upper(btrim(p_code))
  for update of c;
  if not found then raise exception 'claim_not_found' using errcode = 'P0002'; end if;
  if v.status <> 'issued' then
    return query select v.id, v.title, v.full_name, v.status; return;
  end if;
  update mfb.offer_claims set status = 'redeemed', redeemed_at = now(), redeemed_by = auth.uid() where id = v.id;
  return query select v.id, v.title, v.full_name, 'redeemed'::text;
end $$;
revoke all on function mfb.redeem_claim(uuid, text) from public;
grant execute on function mfb.redeem_claim(uuid, text) to authenticated;

-- Can this contact receive marketing on this channel right now?
create or replace function mfb.can_send_marketing(p_business uuid, p_contact uuid, p_channel text)
returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select s.decision = 'granted'
    from mfb.contact_consent_status s
    where s.business_id = p_business and s.contact_id = p_contact and s.channel = p_channel and s.purpose = 'marketing'
  ), false)
  and not exists (
    select 1 from mfb.contacts c join mfb.suppressions x
      on x.business_id = c.business_id and x.channel = p_channel
     and x.address = case p_channel when 'email' then c.email_normalized else c.phone_normalized end
    where c.id = p_contact and c.business_id = p_business)
$$;

-- Approve + queue a draft campaign. Recipients = contacts with current email
-- marketing consent, not suppressed, optionally filtered by tag.
create or replace function mfb.queue_campaign(p_user uuid, p_campaign uuid, p_scheduled_at timestamptz)
returns integer
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare c record; n integer;
begin
  select cp.*, b.postal_address into c from mfb.campaigns cp join mfb.businesses b on b.id = cp.business_id
   where cp.id = p_campaign for update of cp;
  if not found then raise exception 'campaign_not_found' using errcode = 'P0002'; end if;
  if not exists (select 1 from mfb.business_members m where m.business_id = c.business_id and m.user_id = p_user
                 and m.status = 'active' and m.role in ('owner','manager')) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if c.status <> 'draft' then raise exception 'campaign_not_draft' using errcode = 'P0001'; end if;
  if coalesce(btrim(c.postal_address), '') = '' then raise exception 'postal_address_required' using errcode = 'P0001'; end if;
  if btrim(c.subject) = '' or btrim(c.body_text) = '' then raise exception 'content_required' using errcode = 'P0001'; end if;
  if not mfb.subscription_ok(c.business_id) then raise exception 'subscription_inactive' using errcode = 'P0001'; end if;

  insert into mfb.message_outbox (business_id, campaign_id, contact_id, channel, to_address)
  select ct.business_id, c.id, ct.id, 'email', ct.email_normalized
  from mfb.contacts ct
  where ct.business_id = c.business_id
    and ct.email_normalized is not null
    and (c.segment_tag is null or c.segment_tag = any (ct.tags))
    and mfb.can_send_marketing(ct.business_id, ct.id, 'email')
  on conflict (campaign_id, contact_id) do nothing;
  get diagnostics n = row_count;

  update mfb.campaigns set status = 'scheduled', scheduled_at = coalesce(p_scheduled_at, now()),
         approved_by = p_user, approved_at = now()
   where id = c.id;
  insert into mfb.audit_log (business_id, actor_user_id, action, target, meta)
  values (c.business_id, p_user, 'campaign.queued', c.id::text, jsonb_build_object('recipients', n));
  return n;
end $$;

create or replace function mfb.cancel_campaign(p_user uuid, p_campaign uuid)
returns void
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare v_business uuid;
begin
  select business_id into v_business from mfb.campaigns where id = p_campaign;
  if not exists (select 1 from mfb.business_members m where m.business_id = v_business and m.user_id = p_user
                 and m.status = 'active' and m.role in ('owner','manager')) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  update mfb.campaigns set status = 'canceled', completed_at = now()
   where id = p_campaign and status in ('scheduled','sending');
  update mfb.message_outbox set status = 'skipped', last_error = 'campaign_canceled'
   where campaign_id = p_campaign and status = 'queued';
  insert into mfb.audit_log (business_id, actor_user_id, action, target) values (v_business, p_user, 'campaign.canceled', p_campaign::text);
end $$;

-- Lease a batch of due messages. Consent/suppression is re-checked at claim
-- time; anything no longer permitted is skipped, never sent.
create or replace function mfb.claim_outbox(p_limit integer default 50)
returns table (
  id uuid, business_id uuid, campaign_id uuid, contact_id uuid, to_address text,
  subject text, body_text text, business_name text, postal_address text, reply_to_email text,
  contact_name text, brand jsonb)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
begin
  update mfb.campaigns set status = 'sending'
   where status = 'scheduled' and scheduled_at <= now();

  -- Leases that expired after the final attempt (worker crashed) are failed.
  update mfb.message_outbox o set status = 'failed', last_error = coalesce(o.last_error, 'lease_expired')
   where o.status = 'sending' and o.locked_until < now() and o.attempts >= 5;

  update mfb.message_outbox o set status = 'skipped', last_error = 'consent_or_suppression'
   where o.status = 'queued'
     and exists (select 1 from mfb.campaigns cp where cp.id = o.campaign_id and cp.status = 'sending')
     and not mfb.can_send_marketing(o.business_id, o.contact_id, 'email');

  return query
  with due as (
    select o.id from mfb.message_outbox o
    join mfb.campaigns cp on cp.id = o.campaign_id
    where cp.status = 'sending'
      and ((o.status = 'queued' and (o.locked_until is null or o.locked_until < now()))
           or (o.status = 'sending' and o.locked_until < now()))
      and o.attempts < 5
    order by o.created_at
    limit p_limit
    for update of o skip locked
  ), leased as (
    update mfb.message_outbox o set status = 'sending', attempts = o.attempts + 1,
           locked_until = now() + interval '5 minutes'
    from due where o.id = due.id
    returning o.*
  )
  select l.id, l.business_id, l.campaign_id, l.contact_id, l.to_address,
         cp.subject, cp.body_text, b.name, b.postal_address, b.reply_to_email, ct.full_name, b.brand
  from leased l
  join mfb.campaigns cp on cp.id = l.campaign_id
  join mfb.businesses b on b.id = l.business_id
  join mfb.contacts ct on ct.id = l.contact_id;
end $$;

create or replace function mfb.complete_outbox(p_id uuid, p_ok boolean, p_provider_id text, p_error text,
                                                p_permanent boolean default false)
returns void
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare v_campaign uuid; v_contact uuid;
begin
  update mfb.message_outbox set
    status = case when p_ok then 'sent' when p_permanent or attempts >= 5 then 'failed' else 'queued' end,
    provider_id = coalesce(p_provider_id, provider_id),
    last_error = case when p_ok then null else left(p_error, 500) end,
    sent_at = case when p_ok then now() else sent_at end,
    -- Exponential-ish backoff before a retry: 2, 4, 8, 16 minutes.
    locked_until = case when p_ok or p_permanent then null else now() + make_interval(mins => power(2, attempts)::int) end
  where id = p_id
  returning campaign_id, contact_id into v_campaign, v_contact;
  if p_ok then
    update mfb.contacts set last_contacted_at = now() where id = v_contact;
  end if;
  -- Close out campaigns with nothing left in flight.
  update mfb.campaigns cp set status = 'sent', completed_at = now()
   where cp.id = v_campaign and cp.status = 'sending'
     and not exists (select 1 from mfb.message_outbox o where o.campaign_id = cp.id and o.status in ('queued','sending'));
end $$;

-- Preference centre / unsubscribe (token is verified by the server before
-- calling). Revocation also suppresses the address for this business only.
create or replace function mfb.set_email_preference(p_business uuid, p_contact uuid, p_opt_in boolean, p_source text, p_evidence jsonb)
returns void
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare v_email text;
begin
  select email_normalized into v_email from mfb.contacts where id = p_contact and business_id = p_business;
  if not found then raise exception 'contact_not_found' using errcode = 'P0002'; end if;
  if p_source not in ('preference_center','unsubscribe_link') then raise exception 'invalid source'; end if;
  insert into mfb.consent_events (business_id, contact_id, channel, purpose, decision, source, evidence)
  values (p_business, p_contact, 'email', 'marketing', case when p_opt_in then 'granted' else 'revoked' end, p_source, coalesce(p_evidence, '{}'::jsonb));
  if v_email is not null then
    if p_opt_in then
      delete from mfb.suppressions where business_id = p_business and channel = 'email' and address = v_email and reason = 'unsubscribe';
    else
      insert into mfb.suppressions (business_id, channel, address, reason) values (p_business, 'email', v_email, 'unsubscribe')
      on conflict (business_id, channel, address) do nothing;
      update mfb.message_outbox set status = 'skipped', last_error = 'unsubscribed'
       where business_id = p_business and contact_id = p_contact and status = 'queued';
    end if;
  end if;
end $$;

-- Invites
create or replace function mfb.accept_invite(p_user uuid, p_email text, p_token_hash text)
returns uuid
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare i record;
begin
  select * into i from mfb.business_invites
   where token_hash = p_token_hash and accepted_at is null and expires_at > now() for update;
  if not found then raise exception 'invite_invalid' using errcode = 'P0002'; end if;
  if lower(i.email) <> lower(p_email) then raise exception 'invite_email_mismatch' using errcode = '42501'; end if;
  insert into mfb.business_members (business_id, user_id, role) values (i.business_id, p_user, i.role)
  on conflict (business_id, user_id) do update set role = excluded.role, status = 'active';
  update mfb.business_invites set accepted_at = now() where id = i.id;
  insert into mfb.audit_log (business_id, actor_user_id, action, meta)
  values (i.business_id, p_user, 'member.joined', jsonb_build_object('role', i.role));
  return i.business_id;
end $$;

-- Custom-domain lookup used by the edge proxy. Returns only public routing
-- information for ACTIVE domains. Safe for anon.
create or replace function mfb.resolve_domain(p_host text)
returns table (business_slug text, fishbowl_slug text)
language sql stable security definer set search_path = '' as $$
  select b.slug, coalesce(f.slug, latest.slug)
  from mfb.business_domains d
  join mfb.businesses b on b.id = d.business_id
  left join mfb.fishbowls f on f.id = d.default_fishbowl and f.status = 'published'
  left join lateral (
    select x.slug from mfb.fishbowls x
    where x.business_id = d.business_id and x.status = 'published'
    order by x.published_at desc nulls last limit 1) latest on true
  where d.hostname = lower(p_host) and d.status = 'active'
$$;

-- Function grants
revoke all on all functions in schema mfb from public, anon, authenticated;
grant execute on function mfb.has_role(uuid, text[]) to authenticated, service_role;
grant execute on function mfb.plan_limit(uuid, text) to authenticated, service_role;
grant execute on function mfb.subscription_ok(uuid) to authenticated, service_role;
grant execute on function mfb.set_fishbowl_status(uuid, text) to authenticated;
grant execute on function mfb.redeem_claim(uuid, text) to authenticated;
grant execute on function mfb.resolve_domain(text) to anon, authenticated, service_role;
grant execute on function mfb.normalize_email(text) to authenticated, service_role;
grant execute on function mfb.normalize_phone(text) to authenticated, service_role;
grant execute on all functions in schema mfb to service_role;
