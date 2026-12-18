-- Tenant isolation, role permissions, capture, consent and outbox behaviour.
-- Every assertion raises on failure (run with ON_ERROR_STOP).
\set ON_ERROR_STOP 1

create schema if not exists t;
grant usage on schema t to anon, authenticated, service_role;

create or replace function t.ok(cond boolean, msg text) returns void language plpgsql as $$
begin
  if cond is not true then raise exception 'FAIL: %', msg; end if;
  raise notice 'ok - %', msg;
end $$;

-- Runs SQL and asserts that it fails (or affects zero rows when p_zero_rows).
create or replace function t.fails(p_sql text, msg text) returns void language plpgsql as $$
declare n integer;
begin
  begin
    execute p_sql;
    get diagnostics n = row_count;
  exception when others then
    raise notice 'ok - % (%)', msg, sqlerrm;
    return;
  end;
  if n = 0 then raise notice 'ok - % (0 rows)', msg; return; end if;
  raise exception 'FAIL: expected failure: %', msg;
end $$;

create or replace function t.as_user(p uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(p::text, ''), false);
end $$;
grant execute on all functions in schema t to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Fixtures (run as the migration owner, like the service role would)
-- ---------------------------------------------------------------------------
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'owner-a@example.test'),
  ('00000000-0000-0000-0000-00000000000b', 'owner-b@example.test'),
  ('00000000-0000-0000-0000-00000000005a', 'staff-a@example.test'),
  ('00000000-0000-0000-0000-0000000000aa', 'analyst-a@example.test'),
  ('00000000-0000-0000-0000-0000000000ff', 'outsider@example.test');

create temp table ids (k text primary key, v uuid);
grant select on ids to authenticated, anon, service_role;
insert into ids values
  ('biz_a', mfb.create_business('00000000-0000-0000-0000-00000000000a', 'Lightkeeper Test A', 'test-a', 'real_estate', '1 Main St, Wilmington, NC', null)),
  ('biz_b', mfb.create_business('00000000-0000-0000-0000-00000000000b', 'Other Biz B', 'test-b', 'retail', null, null));

insert into mfb.business_members (business_id, user_id, role) values
  ((select v from ids where k='biz_a'), '00000000-0000-0000-0000-00000000005a', 'staff'),
  ((select v from ids where k='biz_a'), '00000000-0000-0000-0000-0000000000aa', 'analyst');

select t.ok((select plan = 'starter' and subscription_status = 'trialing' and trial_ends_at > now()
             from mfb.businesses where id = (select v from ids where k='biz_a')), 'business created with server-set trial');

-- ---------------------------------------------------------------------------
-- Owner A
-- ---------------------------------------------------------------------------
set role authenticated;
select t.as_user('00000000-0000-0000-0000-00000000000a');

select t.ok((select count(*) from mfb.businesses) = 1, 'owner A sees only their own business');
select t.ok((select count(*) from mfb.business_members) = 3, 'owner A sees only their own team');
select t.fails($q$update mfb.businesses set plan = 'agency'$q$, 'owner cannot change plan (billing field)');
select t.fails($q$update mfb.businesses set subscription_status = 'active'$q$, 'owner cannot change subscription status');
with u as (update mfb.businesses set phone = '910-555-0100' returning 1)
  select t.ok(count(*) = 1, 'owner can update profile fields') from u;
select t.fails(format($q$update mfb.businesses set name = 'hijack' where id = %L$q$, (select v from ids where k='biz_b')),
               'owner A cannot update business B');

insert into mfb.offers (business_id, title) values ((select v from ids where k='biz_a'), 'Free coffee');
insert into mfb.fishbowls (business_id, slug, name, offer_id)
  values ((select v from ids where k='biz_a'), 'open-house-a', 'Open house',
          (select id from mfb.offers where title = 'Free coffee'));
select t.fails(format($q$insert into mfb.fishbowls (business_id, slug, name) values (%L, 'sneaky-b', 'x')$q$,
                      (select v from ids where k='biz_b')), 'owner A cannot create a fishbowl in business B');
select t.fails(format($q$insert into mfb.fishbowls (business_id, slug, name, status) values (%L, 'pre-published', 'x', 'published')$q$,
                      (select v from ids where k='biz_a')), 'fishbowl cannot be inserted already published');
select t.fails($q$update mfb.fishbowls set status = 'published'$q$, 'status column not directly writable');
select t.ok(mfb.set_fishbowl_status((select id from mfb.fishbowls where slug='open-house-a'), 'published') = 1,
            'owner publishes fishbowl (version 1)');

-- ---------------------------------------------------------------------------
-- Owner B cannot touch A
-- ---------------------------------------------------------------------------
select t.as_user('00000000-0000-0000-0000-00000000000b');
select t.ok((select count(*) from mfb.fishbowls) = 0, 'owner B cannot see A fishbowls');
select t.fails(format($q$select mfb.set_fishbowl_status(%L, 'archived')$q$, (select id from mfb.fishbowls where false)), 'noop guard');
reset role;
create temp table fb as select id from mfb.fishbowls where slug = 'open-house-a';
grant select on fb to authenticated, anon, service_role;
set role authenticated;
select t.fails(format($q$select mfb.set_fishbowl_status(%L, 'archived')$q$, (select id from fb)),
               'owner B cannot archive A fishbowl');

-- ---------------------------------------------------------------------------
-- Public capture (server route -> service_role)
-- ---------------------------------------------------------------------------
reset role;
set role service_role;
select t.ok((select count(*) from mfb.get_public_fishbowl('open-house-a')) = 1, 'published fishbowl is publicly readable via RPC');
create temp table sub1 as
  select * from mfb.submit_fishbowl('open-house-a', 1, 'nonce-0001', 'Pat Buyer', 'Pat@Example.test ', '(910) 555-0199',
                                    true, false, '{"ua":"test"}');
grant select on sub1 to authenticated;
select t.ok((select not duplicate and claim_code is not null from sub1), 'submission creates contact and claim code');
select t.ok((select duplicate from mfb.submit_fishbowl('open-house-a', 1, 'nonce-0001', 'Pat Buyer', 'pat@example.test', null, true, false)),
            'same nonce is idempotent');
select t.fails($q$select * from mfb.submit_fishbowl('open-house-a', 0, 'nonce-0002', 'X', 'x@example.test', null, true, false)$q$,
               'stale form version rejected');
select * from mfb.submit_fishbowl('open-house-a', 1, 'nonce-0003', 'Quiet Visitor', 'quiet@example.test', null, false, false);
select * from mfb.submit_fishbowl('open-house-a', 1, 'nonce-0004', 'Pat B.', 'pat@example.test', null, true, false);
select t.ok((select count(*) from mfb.contacts where business_id = (select v from ids where k='biz_a')) = 2,
            'repeat visitor deduped by normalized email within the business');
select t.ok((select phone_normalized = '+19105550199' from mfb.contacts where email_normalized = 'pat@example.test'),
            'phone normalized to E.164');
select t.ok((select count(*) from mfb.consent_events where contact_id =
             (select id from mfb.contacts where email_normalized = 'quiet@example.test')) = 0,
            'no consent recorded when box unchecked');
reset role;

-- ---------------------------------------------------------------------------
-- Anonymous and cross-tenant reads
-- ---------------------------------------------------------------------------
set role anon;
select t.fails('select count(*) from mfb.contacts', 'anon cannot read contacts');
select t.fails('select count(*) from mfb.businesses', 'anon cannot read businesses');
select t.fails($q$select * from mfb.submit_fishbowl('open-house-a', 1, 'nonce-anon1', 'a', 'a@example.test', null, true, false)$q$,
               'anon cannot call submit RPC directly');
reset role;

set role authenticated;
select t.as_user('00000000-0000-0000-0000-00000000000b');
select t.ok((select count(*) from mfb.contacts) = 0, 'owner B sees zero of A contacts');
select t.ok((select count(*) from mfb.consent_events) = 0, 'owner B sees zero of A consent events');
reset role;
create temp table pat as select id from mfb.contacts where email_normalized = 'pat@example.test';
grant select on pat to authenticated, service_role;
set role authenticated;
select t.fails(format($q$insert into mfb.consent_events (business_id, contact_id, channel, decision, source, actor_user_id)
                         values (%L, %L, 'email', 'granted', 'manual', auth.uid())$q$,
                      (select v from ids where k='biz_b'), (select id from pat)),
               'cross-tenant consent pointer rejected');

select t.as_user('00000000-0000-0000-0000-0000000000ff');
select t.ok((select count(*) from mfb.businesses) = 0 and (select count(*) from mfb.contacts) = 0,
            'non-member sees nothing');

-- Analyst: aggregates only
select t.as_user('00000000-0000-0000-0000-0000000000aa');
select t.ok((select count(*) from mfb.contacts) = 0, 'analyst cannot read contact PII');
select t.ok((select count(*) from mfb.fishbowl_submissions) = 3, 'analyst can read submission counts');

-- Staff
select t.as_user('00000000-0000-0000-0000-00000000005a');
select t.ok((select count(*) from mfb.contacts) = 2, 'staff can view contacts');
select t.fails('delete from mfb.contacts', 'staff cannot delete contacts');
select t.fails(format($q$update mfb.business_members set role = 'owner' where user_id = %L$q$, '00000000-0000-0000-0000-00000000005a'),
               'staff cannot promote themselves');
select t.ok((select status = 'redeemed' from mfb.redeem_claim((select v from ids where k='biz_a'), lower((select claim_code from sub1)))),
            'staff redeems a claim code');
select t.ok((select status = 'redeemed' from mfb.redeem_claim((select v from ids where k='biz_a'), (select claim_code from sub1))),
            'second redemption reports already redeemed');
reset role;

-- ---------------------------------------------------------------------------
-- Campaign approval, consent recheck, unsubscribe
-- ---------------------------------------------------------------------------
set role authenticated;
select t.as_user('00000000-0000-0000-0000-00000000000a');
insert into mfb.campaigns (business_id, name, subject, body_text, created_by)
  values ((select v from ids where k='biz_a'), 'Spring', 'Hello', 'New listings!', auth.uid());
reset role;

select t.fails(format($q$select mfb.queue_campaign(%L, (select id from mfb.campaigns where name='Spring'), null)$q$,
                      '00000000-0000-0000-0000-00000000005a'), 'staff cannot approve a campaign');
select t.ok(mfb.queue_campaign('00000000-0000-0000-0000-00000000000a', (select id from mfb.campaigns where name='Spring'), null) = 1,
            'only the consenting contact is queued');

set role authenticated;
select t.as_user('00000000-0000-0000-0000-00000000000a');
select t.fails($q$update mfb.campaigns set body_text = 'changed after approval' where name = 'Spring'$q$,
               'approved campaign content is immutable');
reset role;

select mfb.set_email_preference((select v from ids where k='biz_a'), (select id from pat), false, 'unsubscribe_link', '{}');
select t.ok((select count(*) from mfb.claim_outbox(10)) = 0, 'unsubscribe before dispatch prevents the send');
select t.ok((select status from mfb.message_outbox limit 1) = 'skipped', 'queued message skipped');
select t.ok(not mfb.can_send_marketing((select v from ids where k='biz_a'), (select id from pat), 'email'),
            'suppressed address is not sendable');

-- Business B queueing with no postal address must fail.
insert into mfb.campaigns (business_id, name, subject, body_text)
  values ((select v from ids where k='biz_b'), 'NoAddr', 's', 'b');
select t.fails(format($q$select mfb.queue_campaign(%L, (select id from mfb.campaigns where name='NoAddr'), null)$q$,
                      '00000000-0000-0000-0000-00000000000b'), 'postal address required before sending');

-- ---------------------------------------------------------------------------
-- Plan limits and domain routing
-- ---------------------------------------------------------------------------
set role authenticated;
select t.as_user('00000000-0000-0000-0000-00000000000a');
insert into mfb.fishbowls (business_id, slug, name) values ((select v from ids where k='biz_a'), 'bowl-two', 'Two');
insert into mfb.fishbowls (business_id, slug, name) values ((select v from ids where k='biz_a'), 'bowl-three', 'Three');
select t.fails(format($q$insert into mfb.fishbowls (business_id, slug, name) values (%L, 'bowl-four', 'Four')$q$,
                      (select v from ids where k='biz_a')), 'starter plan limited to 3 fishbowls');
reset role;

insert into mfb.business_domains (business_id, hostname, status, default_fishbowl)
  values ((select v from ids where k='biz_a'), 'join.lightkeeper.test', 'active', (select id from fb));
insert into mfb.business_domains (business_id, hostname, status)
  values ((select v from ids where k='biz_b'), 'pending.example.test', 'pending');
set role anon;
select t.ok((select fishbowl_slug from mfb.resolve_domain('JOIN.lightkeeper.test')) = 'open-house-a',
            'anon proxy resolves active custom domain');
select t.ok((select count(*) from mfb.resolve_domain('pending.example.test')) = 0, 'pending domain does not resolve');
select t.fails('select * from mfb.business_domains', 'anon cannot list domains');
reset role;

\echo 'tenant isolation tests: PASS'
