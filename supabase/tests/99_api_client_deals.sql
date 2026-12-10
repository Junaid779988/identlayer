-- Deals the public API starts (bound store coverage of the API, 10 December
-- 2026) (supabase/migrations/20261210140100_api_client_deals.sql):
--   a deal has an agent who is a working member, or is the API client's,
--   never both and never neither; nobody signed in marks a deal as the API
--   client's or takes one over; no agent reads one.

do $$
declare
  org uuid := tests.id('a');
  api_deal uuid := tests.id('a.api.deal');
  agent_deal uuid := tests.id('a.api.agentdeal');
begin
  perform tests.become('service_role');
  perform tests.lives(
    format('insert into public.deals (id, org_id, sector, type, status, api_client) values (%L, %L, ''ae.real_estate'', ''sale'', ''with_compliance'', true)', api_deal, org),
    'the server writes a deal the API started, with no agent row');
  perform tests.throws(
    format('insert into public.deals (org_id, sector, type, status) values (%L, ''ae.real_estate'', ''sale'', ''with_compliance'')', org),
    'a deal with no agent that is not the API client''s is refused', '23514');
  perform tests.throws(
    format('insert into public.deals (org_id, sector, type, status, agent_user_id, api_client) values (%L, ''ae.real_estate'', ''sale'', ''with_compliance'', %L, true)', org, tests.id('a_agent1')),
    'a deal is not both an agent''s and the API client''s', '23514');
  perform tests.throws(
    format('insert into public.deals (org_id, sector, type, status, agent_user_id) values (%L, ''ae.real_estate'', ''sale'', ''with_compliance'', %L)', org, tests.id('d_owner')),
    'the agent must still be a working member', 'IL004');
  insert into public.deals (id, org_id, sector, type, status, agent_user_id)
  values (agent_deal, org, 'ae.real_estate', 'sale', 'with_compliance', tests.id('a_agent1'));

  -- The API client's deal is read by compliance and by no agent.
  perform tests.login('a_officer', 'aal2');
  perform tests.ok(tests.rows(format('select 1 from public.deals where id = %L', api_deal)) = 1, 'the officer reads a deal the API started');
  perform tests.throws(format('update public.deals set agent_user_id = %L where id = %L', tests.id('a_agent1'), api_deal),
    'the officer cannot hand the API client''s deal to an agent', '23514');
  perform tests.login('a_agent1', 'aal1');
  perform tests.ok(tests.rows(format('select 1 from public.deals where id = %L', api_deal)) = 0, 'an agent reads no deal the API started');
  perform tests.ok(tests.affected(format('update public.deals set unit = ''x'' where id = %L', api_deal)) = 0, 'an agent changes no deal the API started');
  perform tests.throws(
    format('insert into public.deals (org_id, sector, type, status, api_client) values (%L, ''ae.real_estate'', ''sale'', ''with_compliance'', true)', tests.id('a')),
    'nobody signed in marks a deal as the API client''s', '42501');
  perform tests.throws(format('update public.deals set api_client = true where id = %L', agent_deal),
    'nobody signed in turns a deal into the API client''s', '42501');
  perform tests.throws(format('update public.deals set agent_user_id = null where id = %L', agent_deal),
    'an agent cannot leave their deal without an agent (row-level security refuses it before the check)', '42501');
  perform tests.logout();
end
$$;
