-- Happy path for the durable outbox: lease -> complete -> campaign closes.
-- Runs after 01 in the same database (reuses its fixtures).
\set ON_ERROR_STOP 1
set role service_role;
select * from mfb.submit_fishbowl('open-house-a', 1, 'nonce-1001', 'Opted In', 'optin@example.test', null, true, false);
reset role;

insert into mfb.campaigns (business_id, name, subject, body_text)
  select business_id, 'Summer', 'Hi', 'Body' from mfb.fishbowls where slug = 'open-house-a';
select t.ok(mfb.queue_campaign('00000000-0000-0000-0000-00000000000a',
            (select id from mfb.campaigns where name = 'Summer'), now() + interval '1 hour') = 1,
            'future-scheduled campaign queues one consenting recipient');
select t.ok((select count(*) from mfb.claim_outbox(10)) = 0, 'nothing leased before scheduled time');

update mfb.campaigns set scheduled_at = now() - interval '1 minute' where name = 'Summer';
create temp table leased as select * from mfb.claim_outbox(10);
select t.ok((select count(*) from leased) = 1, 'due message leased once');
select t.ok((select count(*) from mfb.claim_outbox(10)) = 0, 'leased message is not double-claimed');
select t.ok((select postal_address is not null and to_address = 'optin@example.test' from leased),
            'lease carries footer data and address');

select mfb.complete_outbox((select id from leased), false, null, 'provider 500');
select t.ok((select status = 'queued' and attempts = 1 from mfb.message_outbox where id = (select id from leased)),
            'transient failure re-queues for retry');
select t.ok((select count(*) from mfb.claim_outbox(10)) = 0, 'retry waits for backoff');
update mfb.message_outbox set locked_until = now() - interval '1 second' where id = (select id from leased);
create temp table leased2 as select * from mfb.claim_outbox(10);
select mfb.complete_outbox((select id from leased2), true, 're_123', null);
select t.ok((select status = 'sent' and provider_id = 're_123' from mfb.message_outbox where id = (select id from leased2)),
            'success recorded with provider id');
select t.ok((select status = 'sent' from mfb.campaigns where name = 'Summer'), 'campaign closes when outbox drains');
select t.ok((select last_contacted_at is not null from mfb.contacts where email_normalized = 'optin@example.test'),
            'contact last_contacted_at updated');
-- Permanent failure closes the message and the campaign.
insert into mfb.campaigns (business_id, name, subject, body_text)
  select business_id, 'Bounce', 'Hi', 'Body' from mfb.fishbowls where slug = 'open-house-a';
select mfb.queue_campaign('00000000-0000-0000-0000-00000000000a', (select id from mfb.campaigns where name = 'Bounce'), null);
create temp table leased3 as select * from mfb.claim_outbox(10);
select mfb.complete_outbox((select id from leased3), false, null, 'permanent: 422', true);
select t.ok((select status from mfb.message_outbox where id = (select id from leased3)) = 'failed', 'permanent failure not retried');
select t.ok((select status from mfb.campaigns where name = 'Bounce') = 'sent', 'campaign closes after permanent failure');
\echo 'outbox dispatch tests: PASS'
