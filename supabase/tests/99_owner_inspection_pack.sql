-- Desk pass (10 December 2026), brief section 5:
--   1. the owner of a brokerage exports the inspection pack: the pack and its
--      ZIP (20261210270000_owner_inspection_pack.sql); nobody else outside the
--      officers does, and no owner writes any other kind of issued file;
--   2. our managed officer creates deals and sends links for the client they
--      are assigned to, as the deal's agent, and never for another client.
-- Rolled back at the end.

begin;

-- 1. The owner's export ----------------------------------------------------

do $$
declare
  a uuid := tests.id('a');
  insert_sql text := 'insert into public.files (id, org_id, kind, subject_type, subject_id, manifest, root_hash, storage_path, created_by) values (%L, %L, %L, %L, %L, ''{"version":1}'', %L, ''x/1'', %L)';
  who text;
begin
  perform tests.login('a_owner', 'aal2');
  perform tests.lives(format(insert_sql, tests.id('a.ownerpack'), a, 'inspection_pack', 'organisation', a, tests.hash('op1'), tests.id('a_owner')), 'the owner writes an inspection pack');
  perform tests.lives(format(insert_sql, tests.id('a.ownerzip'), a, 'inspection_pack_zip', 'file', tests.id('a.ownerpack'), tests.hash('oz1'), tests.id('a_owner')), 'the owner writes its ZIP');
  perform tests.lives(
    format('insert into public.access_log (org_id, file_id, viewer_user_id, viewer_org_id) values (%L, %L, %L, %L)', a, tests.id('a.ownerpack'), tests.id('a_owner'), a),
    'the owner logs the export in the access log');
  perform tests.throws(format(insert_sql, tests.id('a.ownerbf'), a, 'buyer_file', 'party', tests.id('a.buyer1'), tests.hash('ob1'), tests.id('a_owner')), 'the owner cannot issue a buyer file', '42501');
  perform tests.throws(format(insert_sql, tests.id('a.ownerzip2'), a, 'inspection_pack_zip', 'file', tests.id('a.ownerpack'), tests.hash('oz2'), tests.id('a_officer')), 'the owner cannot write a file in an officer''s name', '42501');

  -- Review of the desk pass: the owner's ZIP is for the owner's own pack. A
  -- download reads a pack's latest ZIP (openZip), so a ZIP the owner added to
  -- an officer's pack would take that pack's download away.
  perform tests.login('a_officer', 'aal2');
  perform tests.lives(format(insert_sql, tests.id('a.officerpack'), a, 'inspection_pack', 'organisation', a, tests.hash('ofp1'), tests.id('a_officer')), 'the officer writes an inspection pack');
  perform tests.login('a_owner', 'aal2');
  perform tests.throws(format(insert_sql, tests.id('a.ownerzip4'), a, 'inspection_pack_zip', 'file', tests.id('a.officerpack'), tests.hash('oz4'), tests.id('a_owner')), 'the owner cannot add a ZIP to an officer''s pack', '42501');

  perform tests.login('a_owner', 'aal1');
  perform tests.throws(format(insert_sql, tests.id('a.ownerzip3'), a, 'inspection_pack_zip', 'file', tests.id('a.ownerpack'), tests.hash('oz3'), tests.id('a_owner')), 'the owner before the second factor cannot write a pack ZIP', '42501');

  foreach who in array array['a_admin', 'a_agent1', 'a_viewer', 'b_owner', 'm_owner', 'd_owner'] loop
    perform tests.login(who, 'aal2');
    perform tests.throws(format(insert_sql, tests.id('a.zip.' || who), a, 'inspection_pack_zip', 'file', tests.id('a.ownerpack'), tests.hash('z' || who), tests.id(who)), who || ' cannot write a pack ZIP for a', '42501');
    perform tests.throws(format(insert_sql, tests.id('a.pack.' || who), a, 'inspection_pack', 'organisation', a, tests.hash('p' || who), tests.id(who)), who || ' cannot write a pack for a', '42501');
  end loop;
  perform tests.logout();
end
$$;

-- 2. Deals and links by our managed officer ------------------------------------

do $$
declare
  a uuid := tests.id('a');
  b uuid := tests.id('b');
begin
  perform tests.login('m_officer1', 'aal2');
  perform tests.lives(
    format('insert into public.deals (id, org_id, sector, type, emirate, tenure, price_aed, agent_user_id) values (%L, %L, ''ae.real_estate'', ''sale'', ''Dubai'', ''freehold'', 900000, %L)', tests.id('a.deskdeal'), a, tests.id('m_officer1')),
    'the managed officer starts a deal for the assigned client, as its agent');
  perform tests.lives(
    format('insert into public.parties (id, org_id, kind, display_name, residence_country, created_by) values (%L, %L, ''individual'', ''Demo Desk Buyer'', ''AE'', %L)', tests.id('a.deskbuyer'), a, tests.id('m_officer1')),
    'and adds a party');
  perform tests.lives(
    format('insert into public.deal_parties (org_id, deal_id, party_id, side) values (%L, %L, %L, ''buyer'')', a, tests.id('a.deskdeal'), tests.id('a.deskbuyer')),
    'puts the party on the deal');
  perform tests.lives(
    format('insert into public.links (org_id, party_id, deal_id, purpose, token_hash, expires_at, created_by) values (%L, %L, %L, ''party_checks'', %L, now() + interval ''3 days'', %L)', a, tests.id('a.deskbuyer'), tests.id('a.deskdeal'), tests.hash('desklink'), tests.id('m_officer1')),
    'and creates the party''s link');

  -- Never across clients.
  perform tests.throws(
    format('insert into public.deals (org_id, sector, type, emirate, tenure, price_aed, agent_user_id) values (%L, ''ae.real_estate'', ''sale'', ''Dubai'', ''freehold'', 900000, %L)', b, tests.id('m_officer1')),
    'the managed officer cannot start a deal for a client they are not assigned to', '42501');
  perform tests.throws(
    format('insert into public.links (org_id, party_id, deal_id, purpose, token_hash, expires_at, created_by) values (%L, %L, %L, ''party_checks'', %L, now() + interval ''3 days'', %L)', b, tests.id('b.buyer1'), tests.id('b.deal1'), tests.hash('desklink2'), tests.id('m_officer1')),
    'nor send a link for a party of another client', '42501');
  perform tests.logout();

  -- The managed service's owner, assigned to nobody, starts nothing.
  perform tests.login('m_owner', 'aal2');
  perform tests.throws(
    format('insert into public.deals (org_id, sector, type, emirate, tenure, price_aed, agent_user_id) values (%L, ''ae.real_estate'', ''sale'', ''Dubai'', ''freehold'', 900000, %L)', a, tests.id('m_owner')),
    'the managed service owner cannot start a deal for a client', '42501');
  perform tests.logout();
end
$$;

rollback;
