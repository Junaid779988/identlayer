-- The remaining database write rules (dbwrites pass, 11 December 2026;
-- supabase/migrations/20261211190000_remaining_decider_writes.sql). Core
-- decidersOf (packages/core/src/platform/deciders.ts) is the rule.
--
-- One brokerage of its own, dw (Demo Remaining Writes Realty), so no other
-- file's rows move:
--   dw_officer  officer the accepted approval names
--   dw_other    officer the approval does not name
--   dw_owner    owner (exports the inspection pack)
--   dw_agent    agent
-- Attacks: the service role writing a pack or marking a report ready in
-- nobody's name, or in the name of someone who may not decide; a person
-- naming someone else as who marked a report ready, or rewriting it; the
-- buyer file events by anyone who may not decide now. Rolled back at the end.
-- The isolation level is tested in 99_remaining_decider_writes_isolation.sql.

begin;

insert into auth.users (id, email)
select tests.id(u), u || '@demo.invalid'
from unnest(array['dw_owner', 'dw_officer', 'dw_other', 'dw_agent']) as u;

insert into public.organisations (id, type, name, slug, jurisdiction_kind, licensing_authority, sector_pack_ids, plan) values
  (tests.id('dw'), 'brokerage', 'Demo Remaining Writes Realty', 'demo-remaining-writes-realty', 'mainland', 'Demo authority', '{ae.real_estate}', 'demo');

insert into public.memberships (id, org_id, user_id, role, mfa_required) values
  (tests.id('dw_owner.m'), tests.id('dw'), tests.id('dw_owner'), 'owner', true),
  (tests.id('dw_officer.m'), tests.id('dw'), tests.id('dw_officer'), 'officer', true),
  (tests.id('dw_other.m'), tests.id('dw'), tests.id('dw_other'), 'officer', true),
  (tests.id('dw_agent.m'), tests.id('dw'), tests.id('dw_agent'), 'agent', false);

insert into public.parties (id, org_id, kind, display_name, residence_country, created_by) values
  (tests.id('dw.buyer'), tests.id('dw'), 'individual', 'Demo Remaining Writes Buyer', 'AE', tests.id('dw_agent'));

-- A fresh draft report, written by the table owner as the fixture writes one.
create function tests.dw_draft() returns uuid
language plpgsql
as $$
declare
  report uuid := gen_random_uuid();
begin
  insert into public.reports (id, org_id, type, party_id, payload, created_by)
  values (report, tests.id('dw'), 'STR', tests.id('dw.buyer'), '{}', tests.id('dw_officer'));
  return report;
end
$$;

-- An inspection pack insert, created_by p_person (null for nobody).
create function tests.dw_pack_sql(p_person text) returns text
language sql
as $$
  select format(
    'insert into public.files (org_id, kind, subject_type, subject_id, manifest, root_hash, storage_path, created_by) values (%L, ''inspection_pack'', ''organisation'', %L, ''{"version":1}'', %L, %L, %L)',
    tests.id('dw'), tests.id('dw'), tests.hash(gen_random_uuid()::text), 'files/dw/' || gen_random_uuid() || '.zip',
    case when p_person is null then null else tests.id(p_person) end)
$$;

-- A buyer file event of p_kind by p_person.
create function tests.dw_file_event_sql(p_kind text, p_person text) returns text
language sql
as $$
  select format(
    'insert into public.events (org_id, subject_type, subject_id, kind, actor, summary, payload_hash, officer_only) values (%L, ''party'', %L, %L, %L, ''Demo buyer file event'', %L, false)',
    -- A share is withdrawn once (events_one_share_withdrawal, 20261211224000_one_share_withdrawal.sql), so each withdrawal names its own share.
    tests.id('dw'), case when p_kind = 'file.share_withdrawn' then gen_random_uuid() else tests.id('dw.buyer') end, p_kind, tests.id(p_person)::text, tests.hash(gen_random_uuid()::text))
$$;

do $$
declare
  dw uuid := tests.id('dw');
  report uuid;
  kind text;
begin
  -- 1. An inspection pack names its person, whoever writes it.
  perform tests.approve_officer('dw', 'dw_officer');
  perform tests.become('service_role');
  perform tests.throws(tests.dw_pack_sql(null), 'the service role cannot write a pack naming nobody', 'IL002');
  perform tests.throws(tests.dw_pack_sql('dw_other'), 'nor one naming an officer the approval does not name', 'IL002');
  perform tests.throws(tests.dw_pack_sql('dw_agent'), 'nor one naming an agent', 'IL002');
  perform tests.lives(tests.dw_pack_sql('dw_officer'), 'the service role writes a pack naming the approved officer');
  perform tests.lives(tests.dw_pack_sql('dw_owner'), 'or the brokerage''s owner (question 180)');
  perform tests.logout();
  perform tests.throws(tests.dw_pack_sql(null), 'a database administrator''s session cannot write a pack naming nobody either', 'IL002');

  -- 2. A report marked ready names who marked it.
  report := tests.dw_draft();
  perform tests.become('service_role');
  perform tests.throws(format('update public.reports set status = ''ready'' where id = %L', report),
    'the service role cannot mark a report ready naming nobody', 'IL002');
  perform tests.throws(format('update public.reports set status = ''ready'', marked_ready_by = %L where id = %L', tests.id('dw_other'), report),
    'nor naming an officer the approval does not name', 'IL002');
  perform tests.throws(format('update public.reports set status = ''ready'', marked_ready_by = %L where id = %L', tests.id('dw_owner'), report),
    'nor naming the owner', 'IL002');
  perform tests.lives(format('update public.reports set status = ''ready'', marked_ready_by = %L where id = %L', tests.id('dw_officer'), report),
    'the service role marks it ready naming the approved officer');
  perform tests.ok((select marked_ready_by = tests.id('dw_officer') from public.reports where id = report), 'and the report records them');
  perform tests.throws(format('update public.reports set marked_ready_by = %L where id = %L', tests.id('dw_other'), report),
    'who marked it ready cannot be rewritten', 'IL003');
  perform tests.throws(format('update public.reports set marked_ready_by = null where id = %L', report),
    'nor cleared', 'IL003');
  perform tests.throws(
    format('insert into public.reports (org_id, type, party_id, payload, created_by, marked_ready_by) values (%L, ''STR'', %L, ''{}'', %L, %L)', dw, tests.id('dw.buyer'), tests.id('dw_officer'), tests.id('dw_officer')),
    'a draft names nobody as having marked it ready', '23514');
  perform tests.logout();

  -- In a person's own session the database stamps them, whatever is sent.
  report := tests.dw_draft();
  perform tests.login('dw_officer', 'aal2');
  perform tests.throws(format('update public.reports set status = ''ready'', marked_ready_by = %L where id = %L', tests.id('dw_other'), report),
    'a person cannot name someone else as who marked a report ready', '42501');
  perform tests.ok(tests.affected(format('update public.reports set status = ''ready'' where id = %L', report)) = 1,
    'the approved officer marks a report ready in their own session');
  perform tests.logout();
  perform tests.ok((select marked_ready_by = tests.id('dw_officer') from public.reports where id = report), 'stamped with the signed-in person');

  -- A database administrator's session naming nobody keeps its old reading
  -- (the SQL fixture marks reports ready this way); naming someone, it is checked.
  report := tests.dw_draft();
  perform tests.lives(format('update public.reports set status = ''ready'' where id = %L', report), 'the table owner''s session still marks a report ready naming nobody');
  report := tests.dw_draft();
  perform tests.throws(format('update public.reports set status = ''ready'', marked_ready_by = %L where id = %L', tests.id('dw_other'), report),
    'but not naming someone who may not decide', 'IL002');

  -- 3. Issuing, sharing and withdrawing a buyer file are decisions.
  foreach kind in array array['file.issued', 'file.shared', 'file.share_withdrawn'] loop
    perform tests.ok(app.event_kind_decides(kind), kind || ' is a deciding kind');
    perform tests.become('service_role');
    perform tests.lives(tests.dw_file_event_sql(kind, 'dw_officer'), kind || ' by the approved officer');
    perform tests.throws(tests.dw_file_event_sql(kind, 'dw_other'), kind || ' by an officer the approval does not name is refused', 'IL002');
    perform tests.throws(tests.dw_file_event_sql(kind, 'dw_owner'), kind || ' by the owner is refused', 'IL002');
    perform tests.logout();
    perform tests.login('dw_other', 'aal2');
    perform tests.throws(tests.dw_file_event_sql(kind, 'dw_other'), kind || ' in the other officer''s own session is refused', '42501');
    perform tests.logout();
    perform tests.login('dw_agent', 'aal2');
    perform tests.throws(tests.dw_file_event_sql(kind, 'dw_agent'), kind || ' in an agent''s own session is refused', '42501');
    perform tests.logout();
    perform tests.login('dw_officer', 'aal2');
    perform tests.lives(tests.dw_file_event_sql(kind, 'dw_officer'), kind || ' in the approved officer''s own session');
    perform tests.logout();
  end loop;
  -- While a newer upload waits, nobody (question 283), the approved officer included.
  perform tests.upload_officer('dw', 'dw_other');
  foreach kind in array array['file.issued', 'file.shared', 'file.share_withdrawn'] loop
    perform tests.become('service_role');
    perform tests.throws(tests.dw_file_event_sql(kind, 'dw_officer'), kind || ' while an upload waits is refused', 'IL002');
    perform tests.logout();
  end loop;
  perform tests.ok(not app.event_kind_decides('file.viewed'), 'other file events are not deciding kinds');

  -- 4. The lock under READ COMMITTED, as the connection's own role (lockDeciders in packages/db); no API role may take it.
  perform tests.lives(format('select app.lock_deciders(%L)', dw), 'the decider lock is taken under READ COMMITTED');
  perform tests.become('service_role');
  perform tests.throws(format('select app.lock_deciders(%L)', dw), 'the service role still cannot take it', '42501');
  perform tests.logout();
end
$$;

rollback;
