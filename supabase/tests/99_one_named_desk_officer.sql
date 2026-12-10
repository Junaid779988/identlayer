-- One named desk officer per client (workspace review, 10 December 2026;
-- supabase/migrations/20261210230000_one_named_desk_officer.sql).
--
-- The app checks for a named officer before naming another, inside one
-- transaction (system-account.ts, setManagedAssignment). Under read
-- committed two such transactions can both find none and both name one, so
-- the database keeps it: a second named assignment for the same client is
-- refused, for the service role too. Assisting assignments are not limited.
--   a has m_officer1 named (fixture); m_officer2 is added here to assist.
-- Every row this file adds or changes is put back at the end.

do $$
declare
  a uuid := tests.id('a');
  review uuid := tests.id('a.assignment.review');
begin
  perform tests.become('service_role');
  perform tests.lives(
    format('insert into public.managed_assignments (id, managed_org_id, client_org_id, user_id, named_as_officer) values (%L, %L, %L, %L, false)', review, tests.id('m'), a, tests.id('m_officer2')),
    'another desk officer can assist a client that has a named one');
  perform tests.throws(
    format('update public.managed_assignments set named_as_officer = true where id = %L', review),
    'a second desk officer cannot be named for a client that has one', '23505');
  perform tests.throws(
    format('insert into public.managed_assignments (managed_org_id, client_org_id, user_id, named_as_officer) values (%L, %L, %L, true)', tests.id('m'), a, tests.id('m_owner')),
    'nor added as named', '23505');
  perform tests.lives(
    format('update public.managed_assignments set named_as_officer = true where id = %L', tests.id('b.assignment')),
    'a client with no named desk officer can have one named');
  -- Hand-over: change the first naming, then name the next.
  perform tests.lives(format('update public.managed_assignments set named_as_officer = false where id = %L', tests.id('a.assignment')), 'the named officer is changed to assisting');
  perform tests.lives(format('update public.managed_assignments set named_as_officer = true where id = %L', review), 'and another is named');
  -- Put the fixture back for the files after this one.
  perform tests.lives(format('delete from public.managed_assignments where id = %L', review), 'fixture restored (1)');
  perform tests.lives(format('update public.managed_assignments set named_as_officer = true where id = %L', tests.id('a.assignment')), 'fixture restored (2)');
  perform tests.lives(format('update public.managed_assignments set named_as_officer = false where id = %L', tests.id('b.assignment')), 'fixture restored (3)');
  perform tests.logout();
end
$$;
