-- identlayer: the platform's check closes a waiting officer approval upload
-- once (writes review, 10 December 2026).
--
-- recordOfficerApprovalCheck (apps/compliance/src/server/system-account.ts)
-- reads that the upload still waits, then writes the acceptance (the row
-- approvedRowId(<upload>)) or a return (an officer_approval.returned.<reason>
-- event). Two platform staff checking the same upload at the same moment both
-- read "waiting", and one accepted it while the other returned it: the record
-- then held both outcomes.
--
-- The waiting upload is kept in app.officer_approval_waiting
-- (20261210170000_one_waiting_officer_approval.sql). Now the acceptance of an
-- officer upload and a return of one must each take its row out of that
-- table; when the row is gone (the upload was already accepted or returned)
-- the write is refused with IL006. The second of two checks at the same
-- moment waits for the first on the row and is refused once it commits, under
-- every isolation level and for every role.
--
-- Rows that are not the acceptance of an officer upload (an approval the
-- platform records directly, a deputy's row) and events about anything else
-- are not touched.

create or replace function app.officer_approval_wait() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  closed int;
begin
  if new.kind <> 'officer' then
    return null;
  end if;
  if new.approved_at is null then
    insert into app.officer_approval_waiting (org_id, submission_id) values (new.org_id, new.id);
    return null;
  end if;
  delete from app.officer_approval_waiting w
  where w.org_id = new.org_id and app.officer_acceptance_id(w.submission_id) = new.id;
  get diagnostics closed = row_count;
  if closed = 0 and exists (
    select 1 from public.officer_approvals u
    where u.org_id = new.org_id and u.kind = 'officer' and u.approved_at is null and app.officer_acceptance_id(u.id) = new.id
  ) then
    raise exception 'This officer approval upload has already been checked' using errcode = 'IL006';
  end if;
  return null;
end
$$;

-- The return now closes the wait in a trigger before the event is chained,
-- not after: the acceptance takes the waiting row and then the organisation's
-- chain (its event), so a return must take them in the same order, or two
-- checks at once can each hold one and wait for the other. Before-insert
-- triggers fire in name order, and events_approval_returned comes before
-- events_chain.
drop trigger officer_approval_returned on public.events;
drop function app.officer_approval_returned();

create function app.officer_approval_returned() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  closed int;
begin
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

create trigger events_approval_returned
  before insert on public.events
  for each row
  when (new.kind like 'officer\_approval.returned.%')
  execute function app.officer_approval_returned();
alter table public.events enable always trigger events_approval_returned;

revoke execute on function app.officer_approval_wait(), app.officer_approval_returned() from public, anon;
