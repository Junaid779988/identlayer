-- The buyer file rows themselves (review of the dbwrites pass, 11 December
-- 2026; supabase/migrations/20261211200000_buyer_file_rows_by_decider.sql).
-- The dbwrites pass made file.issued, file.shared and file.share_withdrawn
-- deciding kinds, but the rows they describe were still checked by
-- membership only (files_insert and shares_insert asked app.is_officer). An
-- officer the accepted approval does not name, or anyone while a newer
-- upload waits (question 283), wrote a buyer file and shared it with a
-- developer through the Data API with no event at all, and the developer
-- read it (app.file_shared_with_me reads the share row). CLAUDE.md rule 1 and
-- brief 8: sharing discloses the record outside the brokerage, so only a
-- person who may decide now writes the file or the share, whoever writes it.
--
-- One brokerage of its own, dr (Demo Remaining Rows Realty), and the
-- fixture's developer d. Rolled back at the end.

begin;

insert into auth.users (id, email)
select tests.id(u), u || '@demo.invalid'
from unnest(array['dr_owner', 'dr_officer', 'dr_other', 'dr_agent']) as u;

insert into public.organisations (id, type, name, slug, jurisdiction_kind, licensing_authority, sector_pack_ids, plan) values
  (tests.id('dr'), 'brokerage', 'Demo Remaining Rows Realty', 'demo-remaining-rows-realty', 'mainland', 'Demo authority', '{ae.real_estate}', 'demo');

insert into public.memberships (id, org_id, user_id, role, mfa_required) values
  (tests.id('dr_owner.m'), tests.id('dr'), tests.id('dr_owner'), 'owner', true),
  (tests.id('dr_officer.m'), tests.id('dr'), tests.id('dr_officer'), 'officer', true),
  (tests.id('dr_other.m'), tests.id('dr'), tests.id('dr_other'), 'officer', true),
  (tests.id('dr_agent.m'), tests.id('dr'), tests.id('dr_agent'), 'agent', false);

insert into public.parties (id, org_id, kind, display_name, residence_country, created_by) values
  (tests.id('dr.buyer'), tests.id('dr'), 'individual', 'Demo Remaining Rows Buyer', 'AE', tests.id('dr_agent'));

-- The buyer's consent to share, written by the table owner as the link writes it.
insert into public.events (id, org_id, subject_type, subject_id, kind, actor, summary, payload_hash, officer_only)
values (tests.id('dr.consent'), tests.id('dr'), 'party', tests.id('dr.buyer'), 'consent.share_with_developer', 'system:link', 'Demo consent', tests.hash('dr-consent'), false);

-- A buyer file insert of p_id, created_by p_person (null for nobody).
create function tests.dr_file_sql(p_id text, p_person text) returns text
language sql
as $$
  select format(
    'insert into public.files (id, org_id, kind, subject_type, subject_id, manifest, root_hash, storage_path, created_by) values (%L, %L, ''buyer_file'', ''party'', %L, ''{"version":1}'', %L, %L, %L)',
    tests.id(p_id), tests.id('dr'), tests.id('dr.buyer'), tests.hash(p_id), 'files/dr/' || p_id,
    case when p_person is null then null else tests.id(p_person) end)
$$;

-- A share of file p_file with the developer d, shared_by p_person.
create function tests.dr_share_sql(p_file text, p_person text) returns text
language sql
as $$
  select format(
    'insert into public.shares (org_id, file_id, to_org_id, consent_event_id, shared_by) values (%L, %L, %L, %L, %L)',
    tests.id('dr'), tests.id(p_file), tests.id('d'), tests.id('dr.consent'), tests.id(p_person))
$$;

do $$
begin
  perform tests.approve_officer('dr', 'dr_officer');

  -- A buyer file: only by someone who may decide now.
  perform tests.login('dr_other', 'aal2');
  perform tests.throws(tests.dr_file_sql('dr.f.other', 'dr_other'), 'an officer the approval does not name cannot issue a buyer file in their own session', '42501');
  perform tests.logout();
  perform tests.become('service_role');
  perform tests.throws(tests.dr_file_sql('dr.f.svc.other', 'dr_other'), 'the service role cannot write a buyer file naming that officer', 'IL002');
  perform tests.throws(tests.dr_file_sql('dr.f.svc.owner', 'dr_owner'), 'nor naming the owner', 'IL002');
  perform tests.throws(tests.dr_file_sql('dr.f.svc.nobody', null), 'nor naming nobody', 'IL002');
  perform tests.lives(tests.dr_file_sql('dr.f.svc', 'dr_officer'), 'the service role writes one naming the approved officer');
  perform tests.logout();
  perform tests.login('dr_officer', 'aal2');
  perform tests.lives(tests.dr_file_sql('dr.f1', 'dr_officer'), 'the approved officer issues a buyer file');
  perform tests.lives(tests.dr_file_sql('dr.f2', 'dr_officer'), 'and a second one');
  perform tests.logout();

  -- A share with a developer: only by someone who may decide now.
  perform tests.login('dr_other', 'aal2');
  perform tests.throws(tests.dr_share_sql('dr.f1', 'dr_other'), 'an officer the approval does not name cannot share a buyer file with a developer', '42501');
  perform tests.logout();
  perform tests.become('service_role');
  perform tests.throws(tests.dr_share_sql('dr.f1', 'dr_other'), 'nor can the service role share one in that officer''s name', 'IL002');
  perform tests.throws(tests.dr_share_sql('dr.f1', 'dr_owner'), 'nor in the owner''s name', 'IL002');
  perform tests.logout();
  perform tests.login('d_owner', 'aal2');
  perform tests.ok(tests.rows(format('select 1 from public.files where id = %L', tests.id('dr.f1'))) = 0, 'so the developer reads nothing');
  perform tests.logout();
  perform tests.login('dr_officer', 'aal2');
  perform tests.lives(tests.dr_share_sql('dr.f1', 'dr_officer'), 'the approved officer shares the file');
  perform tests.logout();
  perform tests.login('d_owner', 'aal2');
  perform tests.ok(tests.rows(format('select 1 from public.files where id = %L', tests.id('dr.f1'))) = 1, 'and the developer reads it');
  perform tests.logout();

  -- While a newer upload waits, nobody decides (question 283): no file, no share.
  perform tests.upload_officer('dr', 'dr_other');
  perform tests.login('dr_officer', 'aal2');
  perform tests.throws(tests.dr_file_sql('dr.f.waiting', 'dr_officer'), 'no buyer file is issued while an upload waits', '42501');
  perform tests.throws(tests.dr_share_sql('dr.f2', 'dr_officer'), 'and none is shared', '42501');
  perform tests.logout();
  perform tests.become('service_role');
  perform tests.throws(tests.dr_share_sql('dr.f2', 'dr_officer'), 'not by the service role either', 'IL002');
  perform tests.logout();
  perform tests.login('d_owner', 'aal2');
  perform tests.ok(tests.rows(format('select 1 from public.files where id = %L', tests.id('dr.f2'))) = 0, 'the developer reads nothing shared while nobody decides');
  perform tests.logout();
end
$$;

rollback;
