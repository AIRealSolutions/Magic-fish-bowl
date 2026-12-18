-- =============================================================================
-- Platform super-admin
--
-- Platform admins operate the hosted service: they can see every business's
-- account details (plan, status, team, domains, counts) and suspend or
-- re-plan a business. They are deliberately NOT given access to any
-- business's customer data (contacts, submissions, consent, messages):
-- the admin functions return counts only.
--
-- Granting the FIRST admin is done directly in SQL by the database owner:
--   insert into mfb.platform_admins (user_id, note)
--   select id, 'bootstrap' from auth.users where lower(email) = lower('you@example.com');
-- After that, admins can grant/revoke other admins from /admin.
--
-- Suspension: a suspended business keeps its data and dashboard access
-- (owners can still export), but its public capture pages, custom domains
-- and outbound email stop working until an admin lifts the suspension.
-- =============================================================================

create table mfb.platform_admins (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  note       text check (note is null or char_length(note) <= 200),
  granted_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
-- RLS on, no policies, no grants: only SECURITY DEFINER functions and the
-- service role can read it. Nobody can make themselves an admin via the API.
alter table mfb.platform_admins enable row level security;
grant all on mfb.platform_admins to service_role;

alter table mfb.businesses
  add column suspended_at     timestamptz,
  add column suspended_reason text check (suspended_reason is null or char_length(suspended_reason) <= 500);
-- No UPDATE grant to `authenticated` for these columns (column-level grants
-- from the core migration list only profile columns).

create index audit_log_platform_idx on mfb.audit_log(created_at desc) where action like 'platform.%';

-- -----------------------------------------------------------------------------
-- Checks
-- -----------------------------------------------------------------------------
create or replace function mfb.is_platform_admin(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_user is not null and exists (select 1 from mfb.platform_admins a where a.user_id = p_user)
$$;

-- For the signed-in user only (no argument, so it cannot be used to probe others).
create or replace function mfb.am_platform_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select mfb.is_platform_admin(auth.uid())
$$;

create or replace function mfb.admin_require() returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare v uuid := auth.uid();
begin
  if not mfb.is_platform_admin(v) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return v;
end $$;

-- -----------------------------------------------------------------------------
-- Read
-- -----------------------------------------------------------------------------
create or replace function mfb.admin_stats()
returns table (businesses bigint, active bigint, trialing bigint, past_due bigint, canceled bigint,
               unmanaged bigint, suspended bigint, users bigint, contacts bigint, submissions_30d bigint,
               new_businesses_30d bigint)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform mfb.admin_require();
  return query select
    (select count(*) from mfb.businesses),
    (select count(*) from mfb.businesses b where b.subscription_status = 'active'),
    (select count(*) from mfb.businesses b where b.subscription_status = 'trialing'),
    (select count(*) from mfb.businesses b where b.subscription_status = 'past_due'),
    (select count(*) from mfb.businesses b where b.subscription_status = 'canceled'),
    (select count(*) from mfb.businesses b where b.subscription_status = 'unmanaged'),
    (select count(*) from mfb.businesses b where b.suspended_at is not null),
    (select count(*) from auth.users),
    (select count(*) from mfb.contacts),
    (select count(*) from mfb.fishbowl_submissions s where s.created_at > now() - interval '30 days'),
    (select count(*) from mfb.businesses b where b.created_at > now() - interval '30 days');
end $$;

create or replace function mfb.admin_list_businesses(p_search text default null, p_limit integer default 50, p_offset integer default 0)
returns table (id uuid, name text, slug text, plan text, subscription_status text, trial_ends_at timestamptz,
               suspended_at timestamptz, created_at timestamptz, owner_email text, members bigint,
               contacts bigint, fishbowls bigint, domains bigint, total bigint)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare q text := nullif(btrim(coalesce(p_search, '')), '');
begin
  perform mfb.admin_require();
  return query
  with base as (
    select b.* from mfb.businesses b
    where q is null
       or b.name ilike '%' || q || '%'
       or b.slug ilike '%' || q || '%'
       or exists (select 1 from mfb.business_members m join auth.users u on u.id = m.user_id
                  where m.business_id = b.id and u.email ilike '%' || q || '%')
  )
  select b.id, b.name, b.slug, b.plan, b.subscription_status, b.trial_ends_at, b.suspended_at, b.created_at,
    (select u.email::text from mfb.business_members m join auth.users u on u.id = m.user_id
      where m.business_id = b.id and m.role = 'owner' order by m.created_at limit 1),
    (select count(*) from mfb.business_members m where m.business_id = b.id and m.status = 'active'),
    (select count(*) from mfb.contacts c where c.business_id = b.id),
    (select count(*) from mfb.fishbowls f where f.business_id = b.id),
    (select count(*) from mfb.business_domains d where d.business_id = b.id),
    count(*) over ()
  from base b
  order by b.created_at desc
  limit least(greatest(coalesce(p_limit, 50), 1), 200) offset greatest(coalesce(p_offset, 0), 0);
end $$;

-- One business: account details, team, domains, counts and its audit trail.
-- Never returns contacts, submissions, consent records or message content.
create or replace function mfb.admin_get_business(p_business uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r jsonb;
begin
  perform mfb.admin_require();
  select jsonb_build_object(
    'business', to_jsonb(b) - 'brand',
    'members', coalesce((select jsonb_agg(jsonb_build_object('user_id', m.user_id, 'email', u.email, 'role', m.role,
                          'status', m.status, 'created_at', m.created_at) order by m.created_at)
                         from mfb.business_members m left join auth.users u on u.id = m.user_id
                         where m.business_id = b.id), '[]'::jsonb),
    'domains', coalesce((select jsonb_agg(jsonb_build_object('hostname', d.hostname, 'status', d.status,
                          'created_at', d.created_at) order by d.created_at)
                         from mfb.business_domains d where d.business_id = b.id), '[]'::jsonb),
    'counts', jsonb_build_object(
      'contacts',  (select count(*) from mfb.contacts c where c.business_id = b.id),
      'fishbowls', (select count(*) from mfb.fishbowls f where f.business_id = b.id),
      'published', (select count(*) from mfb.fishbowls f where f.business_id = b.id and f.status = 'published'),
      'offers',    (select count(*) from mfb.offers o where o.business_id = b.id),
      'campaigns', (select count(*) from mfb.campaigns c where c.business_id = b.id),
      'submissions_30d', (select count(*) from mfb.fishbowl_submissions s
                           where s.business_id = b.id and s.created_at > now() - interval '30 days'),
      'emails_sent_30d', (select count(*) from mfb.message_outbox o
                           where o.business_id = b.id and o.status = 'sent' and o.sent_at > now() - interval '30 days')),
    'audit', coalesce((select jsonb_agg(x order by x.created_at desc) from (
                select a.action, a.target, a.meta, a.created_at, u.email as actor_email
                from mfb.audit_log a left join auth.users u on u.id = a.actor_user_id
                where a.business_id = b.id order by a.created_at desc limit 50) x), '[]'::jsonb))
  into r
  from mfb.businesses b where b.id = p_business;
  if r is null then raise exception 'business_not_found' using errcode = 'P0002'; end if;
  return r;
end $$;

create or replace function mfb.admin_list_platform_admins()
returns table (user_id uuid, email text, note text, granted_by_email text, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform mfb.admin_require();
  return query
  select a.user_id, u.email::text, a.note, g.email::text, a.created_at
  from mfb.platform_admins a
  left join auth.users u on u.id = a.user_id
  left join auth.users g on g.id = a.granted_by
  order by a.created_at;
end $$;

create or replace function mfb.admin_platform_audit(p_limit integer default 100)
returns table (action text, business_id uuid, business_name text, target text, meta jsonb,
               actor_email text, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform mfb.admin_require();
  return query
  select a.action, a.business_id, b.name, a.target, a.meta, u.email::text, a.created_at
  from mfb.audit_log a
  left join mfb.businesses b on b.id = a.business_id
  left join auth.users u on u.id = a.actor_user_id
  where a.action like 'platform.%'
  order by a.created_at desc
  limit least(greatest(coalesce(p_limit, 100), 1), 500);
end $$;

-- -----------------------------------------------------------------------------
-- Write (every change is written to the audit log)
-- -----------------------------------------------------------------------------
create or replace function mfb.admin_set_plan(p_business uuid, p_plan text, p_status text,
                                              p_trial_ends_at timestamptz default null, p_note text default null)
returns void
language plpgsql security definer set search_path = '' as $$
declare v_admin uuid := mfb.admin_require(); old record;
begin
  if p_plan not in ('starter','pro','agency') then raise exception 'invalid_plan' using errcode = '22023'; end if;
  if p_status not in ('trialing','active','past_due','canceled','unmanaged') then
    raise exception 'invalid_status' using errcode = '22023';
  end if;
  select b.plan, b.subscription_status, b.trial_ends_at into old from mfb.businesses b where b.id = p_business for update;
  if not found then raise exception 'business_not_found' using errcode = 'P0002'; end if;
  update mfb.businesses set plan = p_plan, subscription_status = p_status,
         trial_ends_at = case when p_status = 'trialing' then coalesce(p_trial_ends_at, trial_ends_at, now() + interval '14 days')
                              else trial_ends_at end
   where id = p_business;
  insert into mfb.audit_log (business_id, actor_user_id, action, meta)
  values (p_business, v_admin, 'platform.plan_changed', jsonb_build_object(
    'from', jsonb_build_object('plan', old.plan, 'status', old.subscription_status, 'trial_ends_at', old.trial_ends_at),
    'to',   jsonb_build_object('plan', p_plan, 'status', p_status, 'trial_ends_at', p_trial_ends_at),
    'note', nullif(btrim(coalesce(p_note, '')), '')));
end $$;

create or replace function mfb.admin_suspend_business(p_business uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_admin uuid := mfb.admin_require();
begin
  if nullif(btrim(coalesce(p_reason, '')), '') is null then raise exception 'reason_required' using errcode = '22023'; end if;
  update mfb.businesses set suspended_at = coalesce(suspended_at, now()), suspended_reason = btrim(p_reason)
   where id = p_business;
  if not found then raise exception 'business_not_found' using errcode = 'P0002'; end if;
  insert into mfb.audit_log (business_id, actor_user_id, action, meta)
  values (p_business, v_admin, 'platform.business_suspended', jsonb_build_object('reason', btrim(p_reason)));
end $$;

create or replace function mfb.admin_unsuspend_business(p_business uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_admin uuid := mfb.admin_require();
begin
  update mfb.businesses set suspended_at = null, suspended_reason = null where id = p_business;
  if not found then raise exception 'business_not_found' using errcode = 'P0002'; end if;
  insert into mfb.audit_log (business_id, actor_user_id, action)
  values (p_business, v_admin, 'platform.business_unsuspended');
end $$;

create or replace function mfb.admin_grant_platform_admin(p_email text, p_note text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_admin uuid := mfb.admin_require(); v_user uuid;
begin
  select u.id into v_user from auth.users u where lower(u.email) = lower(btrim(p_email)) limit 1;
  if v_user is null then raise exception 'user_not_found' using errcode = 'P0002'; end if;
  insert into mfb.platform_admins (user_id, note, granted_by) values (v_user, nullif(btrim(coalesce(p_note, '')), ''), v_admin)
  on conflict (user_id) do nothing;
  insert into mfb.audit_log (actor_user_id, action, target) values (v_admin, 'platform.admin_granted', v_user::text);
  return v_user;
end $$;

create or replace function mfb.admin_revoke_platform_admin(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_admin uuid := mfb.admin_require();
begin
  -- Serialize revokes so two admins cannot remove each other at once.
  lock table mfb.platform_admins in share row exclusive mode;
  if (select count(*) from mfb.platform_admins) <= 1 then
    raise exception 'last_admin' using errcode = 'P0001';
  end if;
  delete from mfb.platform_admins where user_id = p_user;
  if not found then raise exception 'not_an_admin' using errcode = 'P0002'; end if;
  insert into mfb.audit_log (actor_user_id, action, target) values (v_admin, 'platform.admin_revoked', p_user::text);
end $$;

-- -----------------------------------------------------------------------------
-- Suspension takes effect: public pages, custom domains, sending, campaigns.
-- (Bodies identical to the core migration apart from the suspended_at checks.)
-- -----------------------------------------------------------------------------
create or replace function mfb.subscription_ok(p_business uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select b.subscription_status in ('active','unmanaged')
        or (b.subscription_status = 'trialing' and (b.trial_ends_at is null or b.trial_ends_at > now()))
        or (b.subscription_status = 'past_due')
    from mfb.businesses b where b.id = p_business and b.suspended_at is null), false)
$$;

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
  where f.slug = p_slug and f.status = 'published' and b.suspended_at is null
$$;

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
  where fb.slug = p_slug and fb.status = 'published' and b.suspended_at is null;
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
    join mfb.businesses bz on bz.id = o.business_id
    where cp.status = 'sending' and bz.suspended_at is null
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
  where d.hostname = lower(p_host) and d.status = 'active' and b.suspended_at is null
$$;

-- -----------------------------------------------------------------------------
-- Grants
-- -----------------------------------------------------------------------------
revoke all on function mfb.is_platform_admin(uuid) from public, anon, authenticated;
revoke all on function mfb.admin_require() from public, anon, authenticated;
revoke all on function mfb.am_platform_admin() from public, anon;
revoke all on function mfb.admin_stats() from public, anon;
revoke all on function mfb.admin_list_businesses(text, integer, integer) from public, anon;
revoke all on function mfb.admin_get_business(uuid) from public, anon;
revoke all on function mfb.admin_list_platform_admins() from public, anon;
revoke all on function mfb.admin_platform_audit(integer) from public, anon;
revoke all on function mfb.admin_set_plan(uuid, text, text, timestamptz, text) from public, anon;
revoke all on function mfb.admin_suspend_business(uuid, text) from public, anon;
revoke all on function mfb.admin_unsuspend_business(uuid) from public, anon;
revoke all on function mfb.admin_grant_platform_admin(text, text) from public, anon;
revoke all on function mfb.admin_revoke_platform_admin(uuid) from public, anon;

-- Callable by signed-in users; each one checks auth.uid() is a platform admin.
grant execute on function mfb.am_platform_admin() to authenticated;
grant execute on function mfb.admin_stats() to authenticated;
grant execute on function mfb.admin_list_businesses(text, integer, integer) to authenticated;
grant execute on function mfb.admin_get_business(uuid) to authenticated;
grant execute on function mfb.admin_list_platform_admins() to authenticated;
grant execute on function mfb.admin_platform_audit(integer) to authenticated;
grant execute on function mfb.admin_set_plan(uuid, text, text, timestamptz, text) to authenticated;
grant execute on function mfb.admin_suspend_business(uuid, text) to authenticated;
grant execute on function mfb.admin_unsuspend_business(uuid) to authenticated;
grant execute on function mfb.admin_grant_platform_admin(text, text) to authenticated;
grant execute on function mfb.admin_revoke_platform_admin(uuid) to authenticated;
grant execute on all functions in schema mfb to service_role;
