-- identlayer: a return of an officer approval upload takes the organisation's
-- lock before its waiting row (integration of the claims gate, store, ratings
-- and timing passes, 11 December 2026).
--
-- 20261210180100_officer_approval_checked_once.sql made an acceptance and a
-- return take the same two things in the same order: the waiting row in
-- app.officer_approval_waiting, then the organisation's event chain lock. Since
-- 20261211121500_every_decider_write.sql an officer approval row takes the
-- organisation's decider lock first (officer_approvals_decider_lock, BEFORE
-- INSERT, app.lock_deciders), which is the event chain lock, and only then its
-- waiting row (officer_approval_wait, AFTER INSERT). A return still took its
-- waiting row first (events_approval_returned, BEFORE INSERT, before
-- events_chain by name) and the chain lock after it. So the platform accepting
-- and returning the same upload at the same moment could each hold one and
-- wait for the other: Postgres then broke the deadlock by failing one of the
-- two with "deadlock detected" (40P01) in place of the refusal IL006 the app
-- answers as a conflict (src/server/integrity.postgres.test.ts, "the platform
-- accepting and returning the same upload at the same moment").
--
-- Now the return takes the decider lock first, as every officer approval row
-- does, then its waiting row. Both checks take the lock first: the second waits
-- for the first to commit and is refused with IL006. events_chain takes the
-- same lock again later in the same transaction, which a transaction-level
-- advisory lock allows. Nothing else changes: who may insert the event, the
-- IL006 refusal and the trigger itself are as before.

create or replace function app.officer_approval_returned() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  closed int;
begin
  perform app.lock_deciders(new.org_id);
  delete from app.officer_approval_waiting w
  where w.org_id = new.org_id and w.submission_id = new.subject_id;
  get diagnostics closed = row_count;
  if closed = 0 and exists (
    select 1 from public.officer_approvals u
    where u.org_id = new.org_id and u.id = new.subject_id and u.kind = 'officer' and u.approved_at is null
  ) then
    raise exception 'This officer approval upload has already been checked' using errcode = 'IL006';
  end if;
  return new;
end
$$;

revoke execute on function app.officer_approval_returned() from public, anon;
