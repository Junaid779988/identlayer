-- Brief, section 5: an agent creates deals and links, and sees parties and
-- checks only on their own deals. A viewer reads and changes nothing. A
-- developer organisation cannot create deals.

do $$
begin
  perform tests.login('a_agent1', 'aal1');

  perform tests.ok(
    (select array_agg(id order by id) from public.parties)
      = (select array_agg(x order by x) from unnest(array[tests.id('a.buyer1'), tests.id('a.company1'), tests.id('a.ubo1')]) x),
    'agent 1 sees the parties of their own deal, and the owner behind the company, and no others');
  perform tests.ok(tests.rows(format('select 1 from public.parties where id = %L', tests.id('a.buyer2'))) = 0,
    'agent 1 cannot see the buyer on agent 2''s deal');
  perform tests.ok((select array_agg(id) from public.deals) = array[tests.id('a.deal1')], 'agent 1 sees only their own deal');
  perform tests.ok(tests.rows('select 1 from public.deal_parties') = 2, 'agent 1 sees the two parties on their deal');
  perform tests.ok((select array_agg(id) from public.party_links) = array[tests.id('a.link1')], 'agent 1 sees the ownership link under their deal');
  perform tests.ok((select array_agg(id) from public.payments) = array[tests.id('a.pay1')], 'agent 1 sees only the payments on their deal');
  perform tests.ok((select array_agg(id) from public.links) = array[tests.id('a.linkrow1')], 'agent 1 sees only their own links');
  perform tests.ok((select array_agg(id) from public.verifications) = array[tests.id('a.ver1')], 'agent 1 sees only the identity checks on their deal');
  perform tests.ok((select array_agg(id) from public.source_of_funds) = array[tests.id('a.sof1')], 'agent 1 sees only the source of funds on their deal');
  perform tests.ok((select array_agg(id) from public.files) = array[tests.id('a.file1')], 'agent 1 sees only the buyer file of their deal');
  perform tests.ok((select array_agg(id) from public.programme_documents) = array[tests.id('a.doc1')], 'agent 1 reads the approved policy and no other programme document');
  perform tests.ok((select array_agg(id) from public.training_records) = array[tests.id('a.train1')], 'agent 1 sees their own training record');

  -- Officer material is closed to an agent.
  perform tests.ok(tests.rows('select 1 from public.screenings') = 0, 'agent 1 sees no screening hits');
  perform tests.ok(tests.rows('select 1 from public.match_decisions') = 0, 'agent 1 sees no match decisions');
  perform tests.ok(tests.rows('select 1 from public.decisions') = 0, 'agent 1 sees no decision reasons');
  perform tests.ok(tests.rows('select 1 from public.risk_assessments') = 0, 'agent 1 sees no risk assessments');
  perform tests.ok(tests.rows('select 1 from public.enhanced_checks') = 0, 'agent 1 sees no enhanced checks');
  perform tests.ok(tests.rows('select 1 from public.retention_events') = 0, 'agent 1 sees no retention events');
  perform tests.ok(tests.rows('select 1 from public.access_log') = 0, 'agent 1 sees no access log');
  perform tests.ok(tests.rows('select 1 from public.emergency_access') = 0, 'agent 1 sees no emergency access');
  perform tests.ok(tests.rows('select 1 from public.officer_approvals') = 0, 'agent 1 sees no officer approvals');
  perform tests.logout();

  perform tests.login('a_agent2');
  perform tests.ok((select array_agg(id) from public.parties) = array[tests.id('a.buyer2')], 'agent 2 sees only the buyer on their own deal');
  perform tests.ok((select array_agg(id) from public.deals) = array[tests.id('a.deal2')], 'agent 2 sees only their own deal');
  perform tests.logout();
end
$$;

-- What an agent can and cannot write.
do $$
declare
  me uuid := tests.id('a_agent1');
  org uuid := tests.id('a');
  deal uuid := tests.id('a.deal.new');
  party uuid := tests.id('a.party.new');
  owner_party uuid := tests.id('a.party.new.owner');
  got uuid;
begin
  perform tests.login('a_agent1');

  perform tests.lives(
    format('insert into public.deals (id, org_id, sector, type, agent_user_id) values (%L, %L, ''ae.real_estate'', ''purchase'', %L)', deal, org, me),
    'an agent creates a deal of their own');
  perform tests.throws(
    format('insert into public.deals (org_id, sector, type, agent_user_id) values (%L, ''ae.real_estate'', ''sale'', %L)', org, tests.id('a_agent2')),
    'an agent cannot create a deal for another agent', '42501');
  perform tests.throws(
    format('insert into public.deals (org_id, sector, type, agent_user_id) values (%L, ''ae.real_estate'', ''sale'', %L)', tests.id('b'), me),
    'an agent cannot create a deal in another organisation', '42501,IL004');
  perform tests.ok(
    tests.affected(format('update public.deals set agent_user_id = %L where id = %L', me, tests.id('a.deal2'))) = 0,
    'an agent cannot take over another agent''s deal');
  perform tests.throws(
    format('update public.deals set agent_user_id = %L where id = %L', tests.id('a_agent2'), deal),
    'an agent cannot hand their deal to someone else', '42501');

  -- A new company buyer with its owner, built before it is attached.
  insert into public.parties (id, org_id, kind, display_name, created_by)
  values (party, org, 'company', 'Demo Holdings New', me)
  returning id into got;
  perform tests.ok(got = party, 'an agent creates a party and reads it back');
  insert into public.parties (id, org_id, kind, display_name, created_by)
  values (owner_party, org, 'individual', 'Demo Owner New', me);
  perform tests.lives(
    format('insert into public.party_links (org_id, parent_party_id, child_party_id, role, ownership_percent, control_basis) values (%L, %L, %L, ''owner'', 100, ''shares'')', org, party, owner_party),
    'an agent records who owns the company');
  perform tests.ok(tests.rows(format('select 1 from public.parties where id in (%L, %L)', party, owner_party)) = 2,
    'the agent still sees both before the company is on a deal');
  perform tests.lives(
    format('insert into public.deal_parties (org_id, deal_id, party_id, side) values (%L, %L, %L, ''buyer'')', org, deal, party),
    'an agent adds their party to their deal');
  perform tests.ok(tests.rows(format('select 1 from public.parties where id in (%L, %L)', party, owner_party)) = 2,
    'the agent sees the company and its owner through the deal');

  perform tests.throws(
    format('insert into public.parties (org_id, kind, display_name, created_by) values (%L, ''individual'', ''Demo Person'', %L)', org, tests.id('a_agent2')),
    'an agent cannot create a party in someone else''s name', '42501');
  perform tests.throws(
    format('insert into public.deal_parties (org_id, deal_id, party_id, side) values (%L, %L, %L, ''seller'')', org, deal, tests.id('a.buyer2')),
    'an agent cannot pull another agent''s party onto their deal', '42501');
  perform tests.throws(
    format('insert into public.deal_parties (org_id, deal_id, party_id, side) values (%L, %L, %L, ''seller'')', org, tests.id('a.deal2'), party),
    'an agent cannot add a party to another agent''s deal', '42501');
  perform tests.throws(
    format('insert into public.party_links (org_id, parent_party_id, child_party_id, role) values (%L, %L, %L, ''director'')', org, party, tests.id('a.buyer2')),
    'an agent cannot reach another agent''s party through an ownership link', '42501');

  perform tests.lives(
    format('insert into public.links (org_id, party_id, deal_id, purpose, token_hash, expires_at, created_by) values (%L, %L, %L, ''onboarding'', %L, now() + interval ''1 day'', %L)',
           org, party, deal, tests.hash('new-token'), me),
    'an agent sends a link for their own deal');
  perform tests.throws(
    format('insert into public.links (org_id, party_id, deal_id, purpose, token_hash, expires_at, created_by) values (%L, %L, %L, ''onboarding'', %L, now() + interval ''1 day'', %L)',
           org, tests.id('a.buyer2'), tests.id('a.deal2'), tests.hash('other-token'), me),
    'an agent cannot send a link for another agent''s deal', '42501');
  perform tests.throws(
    format('update public.links set used_at = now() where id = %L', tests.id('a.linkrow1')),
    'an agent cannot mark a link as used', '42501');

  perform tests.lives(
    format('insert into public.payments (org_id, deal_id, payer_party_id, method, amount_aed) values (%L, %L, %L, ''cash'', 60000)', org, deal, party),
    'an agent records a payment on their own deal');
  perform tests.throws(
    format('insert into public.payments (org_id, deal_id, method, amount_aed) values (%L, %L, ''cash'', 60000)', org, tests.id('a.deal2')),
    'an agent cannot record a payment on another agent''s deal', '42501');
  perform tests.ok(
    tests.affected(format('update public.payments set amount_aed = 100 where id = %L', tests.id('a.pay1'))) = 0,
    'an agent cannot change a recorded payment');
  perform tests.throws(
    format('insert into public.source_of_funds (org_id, party_id, deal_id, source_type, verified_by, verified_at) values (%L, %L, %L, ''savings'', %L, now())', org, party, deal, me),
    'an agent cannot mark a source of funds as verified', '42501');
  perform tests.lives(
    format('insert into public.source_of_funds (org_id, party_id, deal_id, source_type) values (%L, %L, %L, ''savings'')', org, party, deal),
    'an agent records a source of funds on their own deal');

  -- Rule 1: the agent cannot approve anything.
  perform tests.throws(
    format('update public.parties set status = ''approved'' where id = %L', party),
    'an agent cannot approve a party', 'IL003');
  perform tests.throws(
    format('update public.deals set status = ''approved'' where id = %L', deal),
    'an agent cannot approve a deal', 'IL003');
  perform tests.throws(
    format('update public.deals set status = ''completed'' where id = %L', deal),
    'an agent cannot complete a deal that has no decision', 'IL003');
  perform tests.throws(
    format('update public.parties set risk_rating = ''low'' where id = %L', party),
    'an agent cannot set a risk rating', '42501');
  perform tests.throws(
    format('insert into public.decisions (org_id, subject_type, subject_id, decision, reason, officer_user_id) values (%L, ''deal'', %L, ''proceed'', ''Looks fine'', %L)', org, deal, me),
    'an agent cannot record a decision', '42501,IL002');
  perform tests.throws(
    format('insert into public.match_decisions (org_id, party_id, list_entry_reference, decision, reason, decided_by) values (%L, %L, ''DEMO-ENTRY-1'', ''false_positive'', ''Not them'', %L)', org, tests.id('a.buyer1'), me),
    'an agent cannot record a match decision', '42501,IL002');
  perform tests.throws(
    format('insert into public.risk_assessments (org_id, subject_type, subject_id, score, rating, engine_version, pack_version) values (%L, ''party'', %L, 1, ''low'', ''x'', ''x'')', org, party),
    'an agent cannot record a risk assessment', '42501');
  perform tests.ok(
    tests.affected(format('update public.memberships set role = ''officer'' where user_id = %L', me)) = 0,
    'an agent cannot promote themselves');
  perform tests.throws(
    format('insert into public.memberships (org_id, user_id, role) values (%L, %L, ''officer'')', org, tests.id('nobody')),
    'an agent cannot add a member', '42501');
  perform tests.ok(
    tests.affected(format('update public.organisations set name = ''Demo Renamed'' where id = %L', org)) = 0,
    'an agent cannot change the organisation');
  perform tests.logout();

  -- Agent 2 sees none of it.
  perform tests.login('a_agent2');
  perform tests.ok(tests.rows(format('select 1 from public.parties where id in (%L, %L)', party, owner_party)) = 0,
    'agent 2 sees neither the new company nor its owner');
  perform tests.ok(tests.rows(format('select 1 from public.deals where id = %L', deal)) = 0, 'agent 2 does not see the new deal');
  perform tests.logout();

  -- The officer decides, and the agent sees the outcome as a status.
  perform tests.login('a_officer');
  perform tests.lives(
    format('insert into public.decisions (org_id, subject_type, subject_id, decision, reason, officer_user_id) values (%L, ''deal'', %L, ''proceed'', ''Checks complete'', %L)', org, deal, tests.id('a_officer')),
    'the officer records a decision on the deal');
  perform tests.logout();

  perform tests.login('a_agent1');
  perform tests.ok((select status = 'approved' from public.deals where id = deal), 'the agent sees the deal as approved');
  perform tests.ok(
    tests.affected(format('update public.deals set status = ''completed'' where id = %L', deal)) = 1,
    'the agent completes a deal the officer approved');
  perform tests.logout();
end
$$;

-- Viewer: reads the organisation, changes nothing, never sees reports.
do $$
declare
  org uuid := tests.id('a');
  me uuid := tests.id('a_viewer');
begin
  perform tests.login('a_viewer', 'aal1');
  perform tests.ok(tests.rows('select 1 from public.parties') >= 4, 'a viewer reads every party in the organisation');
  perform tests.ok(tests.rows('select 1 from public.deals') >= 2, 'a viewer reads every deal');
  perform tests.ok(tests.rows('select 1 from public.screenings') = 2, 'a viewer reads the checks');
  perform tests.ok(tests.rows('select 1 from public.reports') = 0, 'a viewer reads no reports');
  perform tests.throws(
    format('insert into public.deals (org_id, sector, type, agent_user_id) values (%L, ''ae.real_estate'', ''sale'', %L)', org, me),
    'a viewer cannot create a deal', '42501,IL004');
  perform tests.throws(
    format('insert into public.parties (org_id, kind, display_name, created_by) values (%L, ''individual'', ''Demo Person'', %L)', org, me),
    'a viewer cannot create a party', '42501');
  perform tests.ok(tests.affected('update public.parties set display_name = ''Demo Changed''') = 0, 'a viewer updates no party');
  perform tests.ok(tests.affected('update public.deals set community = ''Demo''') = 0, 'a viewer updates no deal');
  perform tests.throws(
    format('insert into public.links (org_id, party_id, purpose, token_hash, expires_at, created_by) values (%L, %L, ''onboarding'', %L, now() + interval ''1 day'', %L)',
           org, tests.id('a.buyer1'), tests.hash('viewer-token'), me),
    'a viewer cannot send a link', '42501');
  perform tests.throws(
    format('insert into public.events (org_id, subject_type, subject_id, kind, actor, summary, payload_hash) values (%L, ''deal'', %L, ''deal.note'', %L, ''Note added'', %L)',
           org, tests.id('a.deal1'), me, tests.hash('x')),
    'a viewer cannot write an event', '42501');
  perform tests.logout();
end
$$;

-- Owner and developer.
do $$
begin
  perform tests.login('a_owner');
  perform tests.lives(
    format('insert into public.deals (org_id, sector, type, agent_user_id) values (%L, ''ae.real_estate'', ''sale'', %L)', tests.id('a'), tests.id('a_agent2')),
    'the owner creates a deal and gives it to an agent');
  perform tests.ok(tests.rows('select 1 from public.parties') >= 4, 'the owner reads every party');
  perform tests.ok(
    tests.affected(format('update public.organisations set name = ''Demo Realty'' where id = %L', tests.id('a'))) = 1,
    'the owner manages the organisation');
  perform tests.throws(
    format('update public.organisations set plan = ''free_forever'' where id = %L', tests.id('a')),
    'the owner cannot change the plan directly', '42501');
  perform tests.throws(
    format('update public.organisations set type = ''platform'' where id = %L', tests.id('a')),
    'the owner cannot change the organisation type', '42501');
  perform tests.logout();

  perform tests.login('d_owner');
  perform tests.throws(
    format('insert into public.deals (org_id, sector, type, agent_user_id) values (%L, ''ae.real_estate'', ''sale'', %L)', tests.id('d'), tests.id('d_owner')),
    'a developer organisation cannot create deals', '42501');
  perform tests.throws(
    format('insert into public.parties (org_id, kind, display_name, created_by) values (%L, ''individual'', ''Demo Person'', %L)', tests.id('d'), tests.id('d_owner')),
    'a developer organisation cannot create parties', '42501');
  perform tests.throws(
    format('insert into public.reports (org_id, type, created_by) values (%L, ''STR'', %L)', tests.id('d'), tests.id('d_owner')),
    'a developer organisation cannot hold reports, even its own', '42501');
  perform tests.ok(
    tests.affected(format('update public.organisations set name = ''Demo Developments'' where id = %L', tests.id('d'))) = 1,
    'a developer owner manages their own organisation');
  perform tests.logout();
end
$$;
