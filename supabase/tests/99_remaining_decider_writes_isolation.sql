-- The decider lock needs READ COMMITTED (dbwrites pass, 11 December 2026;
-- supabase/migrations/20261211190000_remaining_decider_writes.sql). Under
-- REPEATABLE READ every statement reads the snapshot of the transaction's
-- first statement, so the rule read after the lock could miss an approval
-- row, a legal hold or a decision committed while it waited. Every function
-- that relies on the lock refuses instead (IL007). Rolled back at the end.

begin isolation level repeatable read;

do $$
declare
  a uuid := tests.id('a');
begin
  perform tests.ok(current_setting('transaction_isolation') = 'repeatable read', 'this transaction is REPEATABLE READ');
  -- As the connection's own role, the way lockDeciders (packages/db) takes it.
  perform tests.throws(format('select app.lock_deciders(%L)', a), 'the lock is refused', 'IL007');
  perform tests.become('service_role');
  perform tests.throws(
    format('insert into public.decisions (org_id, subject_type, subject_id, decision, reason, officer_user_id) values (%L, ''deal'', %L, ''proceed'', ''Demo isolation reason'', %L)', a, tests.id('a.deal1'), tests.id('a_officer')),
    'so is a decision', 'IL007');
  perform tests.throws(
    format('insert into public.legal_holds (org_id, subject_type, subject_id, reason, placed_by) values (%L, ''deal'', %L, ''Demo isolation hold'', %L)', a, tests.id('a.deal1'), tests.id('a_officer')),
    'a legal hold', 'IL007');
  perform tests.throws(
    format('insert into public.events (org_id, subject_type, subject_id, kind, actor, summary, payload_hash) values (%L, ''party'', %L, ''file.shared'', %L, ''Demo isolation event'', %L)', a, tests.id('a.buyer1'), tests.id('a_officer')::text, tests.hash('iso-event')),
    'a deciding event', 'IL007');
  perform tests.throws(
    format('insert into public.officer_approvals (org_id, user_id, kind, moet_approval_reference) values (%L, %L, ''officer'', ''DEMO-ISOLATION'')', a, tests.id('a_officer')),
    'an officer approval row', 'IL007');
  perform tests.throws(format('select app.retention_purge(%L, ''deal'', %L, ''system:jobs.retention'')', a, tests.id('a.deal1')),
    'and the retention purge', 'IL007');
  -- Writes that do not rely on the lock are untouched.
  perform tests.lives(
    format('insert into public.events (org_id, subject_type, subject_id, kind, actor, summary, payload_hash) values (%L, ''deal'', %L, ''deal.updated'', ''system:test'', ''Demo isolation note'', %L)', a, tests.id('a.deal1'), tests.hash('iso-note')),
    'an event of another kind is still written');
  perform tests.logout();
end
$$;

rollback;
