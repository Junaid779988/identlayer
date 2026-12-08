-- M2 acceptance: updates and deletes on events, files and access_log fail in
-- the database. The same holds for every append-only table, and for
-- TRUNCATE, for an API caller, for the service role, for the table owner and
-- for a superuser.

do $$
declare
  t text;
  who text;
  n_before bigint;
  n_after bigint;
  tables text[] := array[
    'events', 'files', 'access_log', 'shares', 'decisions', 'match_decisions',
    'report_filings', 'officer_approvals', 'risk_assessments', 'emergency_access'
  ];
begin
  foreach t in array tables loop
    execute format('select count(*) from public.%I', t) into n_before;
    perform tests.ok(n_before > 0, t || ' has rows to protect');

    perform tests.ok(
      (select count(*) from pg_trigger
       where tgrelid = ('public.' || t)::regclass and tgname in (t || '_append_only', t || '_no_truncate') and tgenabled = 'A') = 2,
      t || ': the append-only triggers exist and fire in every replication mode');

    -- An API caller: the officer, who has the widest rights.
    perform tests.login('a_officer');
    perform tests.throws(format('update public.%I set id = id', t), t || ': an officer cannot update', '42501');
    perform tests.throws(format('delete from public.%I', t), t || ': an officer cannot delete', '42501');
    perform tests.throws(format('truncate public.%I cascade', t), t || ': an officer cannot truncate', '42501');
    perform tests.logout();

    -- The service role the app uses bypasses policies, but not the triggers.
    perform tests.become('service_role');
    perform tests.throws(format('update public.%I set id = id', t), t || ': the service role cannot update', 'IL001');
    perform tests.throws(format('update public.%I set created_at = now()', t), t || ': the service role cannot change a timestamp', 'IL001');
    perform tests.throws(format('delete from public.%I', t), t || ': the service role cannot delete', 'IL001');
    perform tests.throws(format('truncate public.%I cascade', t), t || ': the service role cannot truncate', '42501');
    perform tests.logout();

    -- The table owner, and a superuser, with and without replica mode.
    foreach who in array array['postgres', 'superuser', 'superuser in replica mode'] loop
      if who = 'postgres' then
        perform tests.become('postgres');
      elsif who = 'superuser in replica mode' then
        perform set_config('session_replication_role', 'replica', true);
      end if;
      perform tests.throws(format('update public.%I set id = id', t), format('%s: %s cannot update', t, who), 'IL001');
      perform tests.throws(format('delete from public.%I', t), format('%s: %s cannot delete', t, who), 'IL001');
      perform tests.throws(format('truncate public.%I cascade', t), format('%s: %s cannot truncate', t, who), 'IL001');
      perform tests.logout();
      perform set_config('session_replication_role', 'origin', true);
    end loop;

    execute format('select count(*) from public.%I', t) into n_after;
    perform tests.ok(n_after = n_before, t || ' still has every row');
  end loop;

  -- Truncating a parent with CASCADE reaches the append-only tables and is
  -- stopped there.
  perform tests.become('postgres');
  perform tests.throws('truncate public.organisations cascade', 'the owner cannot truncate everything through organisations', 'IL001');
  perform tests.throws('truncate public.parties cascade', 'the owner cannot truncate through parties', 'IL001');
  perform tests.throws(format('delete from public.organisations where id = %L', tests.id('a')),
    'an organisation with records cannot be deleted', '23503,IL001');
  perform tests.logout();
end
$$;

-- An insert is still allowed: append-only, not read-only.
do $$
begin
  perform tests.become('service_role');
  perform tests.lives(
    format('insert into public.events (org_id, subject_type, subject_id, kind, actor, summary, payload_hash) values (%L, ''deal'', %L, ''deal.updated'', ''system:test'', ''Deal updated'', %L)',
           tests.id('a'), tests.id('a.deal1'), tests.hash('y')),
    'the service role can append an event');
  perform tests.logout();
end
$$;

-- No row of any table can be moved to another organisation, by anyone.
do $$
begin
  perform tests.become('service_role');
  perform tests.throws(format('update public.deals set org_id = %L where id = %L', tests.id('b'), tests.id('a.deal1')),
    'a deal cannot move to another organisation', 'IL004,23503');
  perform tests.throws(format('update public.reports set org_id = %L where id = %L', tests.id('b'), tests.id('a.report1')),
    'a report cannot move to another organisation', 'IL004,23503');
  perform tests.throws(format('update public.memberships set org_id = %L where id = %L', tests.id('b'), tests.id('a_viewer.m')),
    'a membership cannot move to another organisation', 'IL004');
  perform tests.throws(
    format('insert into public.deal_parties (org_id, deal_id, party_id, side) values (%L, %L, %L, ''seller'')', tests.id('a'), tests.id('a.deal1'), tests.id('b.buyer1')),
    'a deal cannot take a party from another organisation', '23503');
  perform tests.logout();
end
$$;
