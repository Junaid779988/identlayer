-- The pre-check before events_one_share_withdrawal (shares leftovers pass,
-- 11 December 2026; supabase/migrations/20261211224000_one_share_withdrawal.sql).
-- On a database that already holds two withdrawals of one share, the
-- migration must stop with its own clear words before create unique index,
-- and remove nothing (events are append-only). Here the index is dropped
-- inside the transaction to stand in for a database the migration has not
-- reached yet, two withdrawals of one share are written, and the check is
-- run as the migration runs it.
--
-- One brokerage of its own, pc (Demo Precheck Realty):
--   pc_officer  officer the accepted approval names
-- Rolled back at the end, the index included.

begin;

insert into auth.users (id, email)
select tests.id(u), u || '@demo.invalid'
from unnest(array['pc_officer']) as u;

insert into public.organisations (id, type, name, slug, jurisdiction_kind, licensing_authority, sector_pack_ids, plan) values
  (tests.id('pc'), 'brokerage', 'Demo Precheck Realty', 'demo-precheck-realty', 'mainland', 'Demo authority', '{ae.real_estate}', 'demo');

insert into public.memberships (id, org_id, user_id, role, mfa_required) values
  (tests.id('pc_officer.m'), tests.id('pc'), tests.id('pc_officer'), 'officer', true);

create function tests.pc_withdrawal(p_share text) returns void
language sql
as $$
  insert into public.events (org_id, subject_type, subject_id, kind, actor, summary, payload_hash, officer_only)
  values (tests.id('pc'), 'share', tests.id(p_share), 'file.share_withdrawn', tests.id('pc_officer')::text, 'Sharing of a buyer file withdrawn', tests.hash(gen_random_uuid()::text), false)
$$;

do $$
declare
  state text;
  message text;
  detail text;
  hint text;
  failed boolean := false;
begin
  perform tests.approve_officer('pc', 'pc_officer');
  perform tests.ok(exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'app' and p.proname = 'assert_one_share_withdrawal_each'), 'the pre-check exists');
  perform tests.lives('select app.assert_one_share_withdrawal_each()', 'with one withdrawal per share the check passes');
  -- Review of the shares leftovers pass: the check holds events against
  -- writers until the transaction ends, so no second withdrawal can be
  -- committed between the check and create unique index (which would then
  -- fail with Postgres's own words after the check had passed).
  perform tests.ok(exists (
    select 1 from pg_locks l
    where l.pid = pg_backend_pid() and l.relation = 'public.events'::regclass and l.mode in ('ShareLock', 'ShareRowExclusiveLock', 'ExclusiveLock', 'AccessExclusiveLock') and l.granted
  ), 'the check holds events against writers until the migration ends');

  -- A database the migration has not reached: no index, and a share withdrawn twice.
  drop index public.events_one_share_withdrawal;
  perform tests.pc_withdrawal('pc.share1');
  perform tests.pc_withdrawal('pc.share1');
  perform tests.pc_withdrawal('pc.share2');
  -- An event of that kind about another subject is not a withdrawal and is not counted.
  insert into public.events (org_id, subject_type, subject_id, kind, actor, summary, payload_hash, officer_only)
  values (tests.id('pc'), 'party', tests.id('pc.share2'), 'file.share_withdrawn', tests.id('pc_officer')::text, 'Demo mistyped withdrawal', tests.hash('pc.mistyped'), false);

  begin
    perform app.assert_one_share_withdrawal_each();
  exception when others then
    failed := true;
    get stacked diagnostics state = returned_sqlstate, message = message_text, detail = pg_exception_detail, hint = pg_exception_hint;
  end;
  perform tests.ok(failed, 'with a share withdrawn twice the check refuses');
  perform tests.ok(state = '23505', 'as a unique violation (23505), got ' || coalesce(state, 'none'));
  perform tests.ok(message like 'events_one_share_withdrawal was not created: 1 share(s) already have more than one file.share_withdrawn event%', 'the message names the index and counts the shares: ' || coalesce(message, ''));
  perform tests.ok(detail like '%' || tests.id('pc.share1')::text || '%' || tests.id('pc')::text || '%', 'the detail names the first share and its organisation');
  perform tests.ok(detail like '%removes neither withdrawal%', 'the detail says nothing is removed');
  perform tests.ok(hint like '%question 383%', 'the hint points at the open question');
  perform tests.ok((select count(*) from public.events where org_id = tests.id('pc') and kind = 'file.share_withdrawn' and subject_type = 'share') = 3, 'every withdrawal is still on record');

  -- Run as the migration runs it: the check comes before the index, so the index is never attempted.
  perform tests.throws('select app.assert_one_share_withdrawal_each(); create unique index events_one_share_withdrawal on public.events (org_id, subject_id) where kind = ''file.share_withdrawn'' and subject_type = ''share''',
    'the migration''s statements stop at the check', '23505');
  perform tests.ok(not exists (select 1 from pg_indexes where schemaname = 'public' and indexname = 'events_one_share_withdrawal'), 'and the index is not created');

  -- No signed-in role may run it.
  perform tests.become('authenticated');
  perform tests.throws('select app.assert_one_share_withdrawal_each()', 'a signed-in role cannot run the check', '42501');
  perform tests.logout();
  perform tests.become('service_role');
  perform tests.throws('select app.assert_one_share_withdrawal_each()', 'nor the service role', '42501');
  perform tests.logout();
end
$$;

rollback;
