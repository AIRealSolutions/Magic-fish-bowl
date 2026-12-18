-- Platform super-admin: who can call what, what it can see, and suspension.
-- Runs after 01/02 in the same database (reuses their fixtures).
\set ON_ERROR_STOP 1

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'platform-admin@example.test'),
  ('00000000-0000-0000-0000-0000000000a2', 'second-admin@example.test');

create temp table bz as select slug, id from mfb.businesses;
grant select on bz to anon, authenticated, service_role;

-- Nobody can make themselves an admin through the API.
set role authenticated;
select t.as_user('00000000-0000-0000-0000-0000000000a1');
select t.ok(not mfb.am_platform_admin(), 'new user is not a platform admin');
select t.fails($q$insert into mfb.platform_admins (user_id) values ('00000000-0000-0000-0000-0000000000a1')$q$,
               'user cannot insert themselves into platform_admins');
select t.fails('select * from mfb.platform_admins', 'user cannot read platform_admins');
select t.fails('select * from mfb.admin_stats()', 'non-admin cannot call admin_stats');
select t.fails('select * from mfb.admin_list_businesses()', 'non-admin cannot list businesses');
select t.fails($q$select mfb.admin_grant_platform_admin('platform-admin@example.test')$q$, 'non-admin cannot grant admin');
select t.fails('select mfb.is_platform_admin(auth.uid())', 'is_platform_admin(uuid) is not callable by users');
select t.fails('select mfb.admin_require()', 'admin_require is not callable by users');
-- A business owner is not a platform admin either.
select t.as_user('00000000-0000-0000-0000-00000000000a');
select t.fails(format($q$select mfb.admin_suspend_business(%L, 'x')$q$, (select id from bz where slug = 'test-b')),
               'business owner cannot suspend another business');
reset role;
set role anon;
select t.fails('select mfb.am_platform_admin()', 'anon cannot call am_platform_admin');
select t.fails('select * from mfb.admin_stats()', 'anon cannot call admin_stats');
reset role;

-- Bootstrap (database owner), then act as the admin.
insert into mfb.platform_admins (user_id, note) values ('00000000-0000-0000-0000-0000000000a1', 'bootstrap');
set role authenticated;
select t.as_user('00000000-0000-0000-0000-0000000000a1');
select t.ok(mfb.am_platform_admin(), 'bootstrapped user is a platform admin');
select t.ok((select businesses from mfb.admin_stats()) = 2, 'admin stats count all businesses');
select t.ok((select count(*) from mfb.admin_list_businesses()) = 2, 'admin lists every business');
select t.ok((select total from mfb.admin_list_businesses('owner-b') limit 1) = 1, 'search matches owner email');
select t.ok((select owner_email from mfb.admin_list_businesses('test-a')) = 'owner-a@example.test', 'list shows owner email');
select t.ok((select contacts from mfb.admin_list_businesses('test-a')) > 0, 'list shows contact counts');

-- Admin sees account details and counts, never customer records.
select t.ok((select (mfb.admin_get_business(id) -> 'counts' ->> 'contacts')::int > 0 from bz where slug = 'test-a'),
            'business detail includes counts');
select t.ok((select jsonb_array_length(mfb.admin_get_business(id) -> 'members') = 3 from bz where slug = 'test-a'),
            'business detail includes team');
select t.ok((select not (mfb.admin_get_business(id)::text ilike '%pat@example.test%') from bz where slug = 'test-a'),
            'business detail contains no contact emails');
select t.ok((select count(*) from mfb.contacts) = 0, 'admin still cannot read contacts table directly (RLS)');
select t.fails($q$select mfb.admin_get_business('00000000-0000-0000-0000-000000000000')$q$, 'unknown business raises');

-- Plan changes
select mfb.admin_set_plan((select id from bz where slug = 'test-b'), 'pro', 'active', null, 'comp account');
select t.ok((select plan = 'pro' and subscription_status = 'active' from mfb.admin_list_businesses('test-b')), 'admin can change plan');
select t.fails($q$select mfb.admin_set_plan((select id from bz where slug = 'test-b'), 'gold', 'active')$q$, 'invalid plan rejected');
select t.fails($q$select mfb.admin_set_plan((select id from bz where slug = 'test-b'), 'pro', 'free')$q$, 'invalid status rejected');

-- Suspension
select t.fails($q$select mfb.admin_suspend_business((select id from bz where slug = 'test-a'), '  ')$q$, 'suspension needs a reason');
select mfb.admin_suspend_business((select id from bz where slug = 'test-a'), 'Spam complaints');
select t.ok((select suspended_at is not null from mfb.admin_list_businesses('test-a')), 'business suspended');
reset role;
set role anon;
select t.ok((select count(*) from mfb.resolve_domain('join.lightkeeper.test')) = 0, 'suspended business: custom domain stops resolving');
reset role;
set role service_role;
select t.ok((select count(*) from mfb.get_public_fishbowl('open-house-a')) = 0, 'suspended business: public page hidden');
select t.fails($q$select * from mfb.submit_fishbowl('open-house-a', 2, 'nonce-susp', 'X', 'susp@example.test', null, true, false)$q$,
               'suspended business: capture rejected');
select t.ok(not mfb.subscription_ok((select id from bz where slug = 'test-a')), 'suspended business: cannot send');
reset role;
-- Queued mail for a suspended business is held, not sent.
update mfb.message_outbox set status = 'queued', attempts = 0, locked_until = null, sent_at = null
 where campaign_id = (select id from mfb.campaigns where name = 'Summer');
update mfb.campaigns set status = 'sending' where name = 'Summer';
select t.ok((select count(*) from mfb.claim_outbox(10) where business_id = (select id from bz where slug = 'test-a')) = 0,
            'suspended business: outbox held');
-- Owner still sees their business and the suspension.
set role authenticated;
select t.as_user('00000000-0000-0000-0000-00000000000a');
select t.ok((select suspended_reason = 'Spam complaints' from mfb.businesses where slug = 'test-a'), 'owner sees suspension reason');
select t.fails($q$update mfb.businesses set suspended_at = null$q$, 'owner cannot lift their own suspension');
select t.ok((select count(*) from mfb.audit_log where action = 'platform.business_suspended') = 1, 'owner can see the suspension in their audit log');

select t.as_user('00000000-0000-0000-0000-0000000000a1');
select mfb.admin_unsuspend_business((select id from bz where slug = 'test-a'));
reset role;
set role anon;
select t.ok((select count(*) from mfb.resolve_domain('join.lightkeeper.test')) = 1, 'unsuspended: domain resolves again');
reset role;
select t.ok((select count(*) from mfb.claim_outbox(10) where business_id = (select id from bz where slug = 'test-a')) = 1,
            'unsuspended: held mail is released');

-- Managing admins
set role authenticated;
select t.as_user('00000000-0000-0000-0000-0000000000a1');
select t.fails($q$select mfb.admin_revoke_platform_admin('00000000-0000-0000-0000-0000000000a1')$q$, 'cannot remove the last admin');
select t.fails($q$select mfb.admin_grant_platform_admin('nobody@example.test')$q$, 'grant needs an existing account');
select mfb.admin_grant_platform_admin('Second-Admin@example.test');
select t.ok((select count(*) from mfb.admin_list_platform_admins()) = 2, 'second admin granted');
select t.as_user('00000000-0000-0000-0000-0000000000a2');
select t.ok(mfb.am_platform_admin(), 'second admin is an admin');
select mfb.admin_revoke_platform_admin('00000000-0000-0000-0000-0000000000a1');
select t.ok((select count(*) from mfb.admin_list_platform_admins()) = 1, 'admin revoked');
select t.ok((select count(*) from mfb.admin_platform_audit()) >= 5, 'platform actions are audited');
reset role;

\echo 'platform admin tests: PASS'
