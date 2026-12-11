-- One withdrawal per share (shares pass, 11 December 2026;
-- supabase/migrations/20261211224000_one_share_withdrawal.sql). A share is
-- withdrawn by a file.share_withdrawn event about it; a second one for the
-- same share is refused for every role (23505), in a person's own session,
-- for the service role and for a database administrator. Another share's
-- withdrawal, and another organisation's, are not affected.
--
-- One brokerage of its own, sw (Demo Share Withdrawal Realty):
--   sw_officer  officer the accepted approval names
-- Rolled back at the end.

begin;

insert into auth.users (id, email)
select tests.id(u), u || '@demo.invalid'
from unnest(array['sw_officer']) as u;

insert into public.organisations (id, type, name, slug, jurisdiction_kind, licensing_authority, sector_pack_ids, plan) values
  (tests.id('sw'), 'brokerage', 'Demo Share Withdrawal Realty', 'demo-share-withdrawal-realty', 'mainland', 'Demo authority', '{ae.real_estate}', 'demo');

insert into public.memberships (id, org_id, user_id, role, mfa_required) values
  (tests.id('sw_officer.m'), tests.id('sw'), tests.id('sw_officer'), 'officer', true);

-- A withdrawal of the share p_share in org p_org, by the approved officer.
create function tests.sw_withdrawal_sql(p_org text, p_share text) returns text
language sql
as $$
  select format(
    'insert into public.events (org_id, subject_type, subject_id, kind, actor, summary, payload_hash, officer_only) values (%L, ''share'', %L, ''file.share_withdrawn'', %L, ''Sharing of a buyer file withdrawn'', %L, false)',
    tests.id(p_org), tests.id(p_share), tests.id('sw_officer')::text, tests.hash(gen_random_uuid()::text))
$$;

do $$
begin
  perform tests.approve_officer('sw', 'sw_officer');
  perform tests.ok(exists (select 1 from pg_indexes where schemaname = 'public' and indexname = 'events_one_share_withdrawal'), 'the index exists');

  perform tests.login('sw_officer', 'aal2');
  perform tests.lives(tests.sw_withdrawal_sql('sw', 'sw.share1'), 'the approved officer withdraws a share');
  perform tests.throws(tests.sw_withdrawal_sql('sw', 'sw.share1'), 'and cannot withdraw it again in their own session', '23505');
  perform tests.lives(tests.sw_withdrawal_sql('sw', 'sw.share2'), 'another share is withdrawn on its own');
  perform tests.logout();

  perform tests.become('service_role');
  perform tests.throws(tests.sw_withdrawal_sql('sw', 'sw.share1'), 'the service role cannot withdraw it again', '23505');
  perform tests.logout();
  perform tests.throws(tests.sw_withdrawal_sql('sw', 'sw.share2'), 'nor a database administrator''s session', '23505');

  perform tests.ok((select count(*) from public.events where org_id = tests.id('sw') and kind = 'file.share_withdrawn') = 2, 'two withdrawals on record, one per share');

  -- Only an event about the share withdraws it (app.share_withdrawn), so an
  -- event of that kind about another subject naming the share's id does not
  -- take the share's one withdrawal (review of the shares pass).
  perform tests.lives(replace(tests.sw_withdrawal_sql('sw', 'sw.share3'), '''share''', '''party'''), 'an event of that kind about another subject type naming a share is not a withdrawal');
  perform tests.lives(tests.sw_withdrawal_sql('sw', 'sw.share3'), 'and the share is still withdrawn by its own event');
end
$$;

rollback;
