-- identlayer: one officer approval upload waiting for the platform's check per
-- organisation (writes pass, 10 December 2026).
--
-- submitOfficerApproval (apps/compliance/src/server/usecases/onboarding.ts)
-- refused an upload while another waited for its check, but it read the
-- approval state and then wrote the new row in two steps. Two uploads at the
-- same moment both read "nothing waiting" and were both written: two waiting
-- uploads, two officers named, one check.
--
-- An upload waits while it has neither an acceptance (the row whose id is
-- approvedRowId(<upload id>), packages/core/src/platform/account.ts) nor a
-- return (an officer_approval.returned.<reason> event about it). Those are
-- other rows, so no index on officer_approvals alone can say "waiting". The
-- waiting upload is kept here instead, one row per organisation under a
-- unique key, by triggers on the rows that open and close the wait:
--
--   - an upload of kind officer (approved_at null) adds its row; a second
--     while one waits breaks officer_approval_one_waiting (23505). Under every
--     isolation level and for every role, the second of two concurrent
--     uploads waits for the first and is refused once it commits;
--   - the platform's acceptance of the upload removes it;
--   - a return event about the upload removes it.
--
-- The table lives in the app schema, closed to every role: only the triggers
-- (security definer) write it. It is not evidence; the uploads, acceptances
-- and events stay append-only.

create table app.officer_approval_waiting (
  org_id uuid not null,
  submission_id uuid not null unique,
  constraint officer_approval_one_waiting primary key (org_id)
);

comment on table app.officer_approval_waiting is
  'The officer approval upload of each organisation that waits for the platform''s check. Written only by triggers.';

revoke all on table app.officer_approval_waiting from public, anon, authenticated, service_role;

-- approvedRowId in packages/core/src/platform/account.ts: a version 5 uuid
-- from the SHA-256 of 'officer-approval:<upload id>:approved'.
create function app.officer_acceptance_id(p_submission uuid) returns uuid
language sql immutable set search_path = ''
as $$
  with h as (select app.sha256_hex('officer-approval:' || p_submission::text || ':approved') as hex)
  select (
    substr(hex, 1, 8) || '-' || substr(hex, 9, 4) || '-5' || substr(hex, 14, 3) || '-'
    || to_hex(((('x' || substr(hex, 17, 1))::bit(4)::int) & 3) | 8) || substr(hex, 18, 3) || '-' || substr(hex, 21, 12)
  )::uuid
  from h
$$;

create function app.officer_approval_wait() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.kind <> 'officer' then
    return null;
  end if;
  if new.approved_at is null then
    insert into app.officer_approval_waiting (org_id, submission_id) values (new.org_id, new.id);
  else
    delete from app.officer_approval_waiting w
    where w.org_id = new.org_id and app.officer_acceptance_id(w.submission_id) = new.id;
  end if;
  return null;
end
$$;

create trigger officer_approval_wait
  after insert on public.officer_approvals
  for each row execute function app.officer_approval_wait();
alter table public.officer_approvals enable always trigger officer_approval_wait;

create function app.officer_approval_returned() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  delete from app.officer_approval_waiting w
  where w.org_id = new.org_id and w.submission_id = new.subject_id;
  return null;
end
$$;

create trigger officer_approval_returned
  after insert on public.events
  for each row
  when (new.kind like 'officer\_approval.returned.%')
  execute function app.officer_approval_returned();
alter table public.events enable always trigger officer_approval_returned;

revoke execute on function app.officer_acceptance_id(uuid), app.officer_approval_wait(), app.officer_approval_returned() from public, anon;

-- Uploads already waiting: the latest of each organisation.
insert into app.officer_approval_waiting (org_id, submission_id)
select distinct on (u.org_id) u.org_id, u.id
from public.officer_approvals u
where u.kind = 'officer'
  and u.approved_at is null
  and not exists (select 1 from public.officer_approvals a where a.id = app.officer_acceptance_id(u.id))
  and not exists (
    select 1 from public.events e
    where e.org_id = u.org_id and e.subject_id = u.id and e.kind like 'officer\_approval.returned.%'
  )
order by u.org_id, u.created_at desc, u.id desc;
