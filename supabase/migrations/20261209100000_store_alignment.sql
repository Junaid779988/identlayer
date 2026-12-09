-- identlayer: align the schema with the app's Store interface.
--
-- The M2 schema was written before the app's use-cases existed. The Store
-- interface in packages/core/src/platform/store.ts is what the app writes, and
-- the Postgres implementation of it (packages/db) needs these changes to hold
-- the same rows. Every change keeps the rules of the earlier migrations:
-- append-only stays append-only, a status that records an outcome still needs
-- a matching officer decision, and nothing here widens what any role may read.
--
--   1. parties.status and deals.status are text with a format check, not a
--      closed set. The app's words (with_compliance, cleared, on_hold, ...) are
--      its own; the database rules about outcomes now know them too.
--   2. A decision may be "hold": the officer keeps the subject, nothing is
--      cleared or declined, and the reason is on record.
--   3. An event's actor may be a party link ("link:<uuid>"), as the app writes
--      for a buyer or seller acting through their link.
--   4. Columns the Store has and the schema did not: verifications.reject_type,
--      source_of_funds.amount_aed, match_decisions.list_entry_hash.
--   5. A share may name its consent event by the event's hash (the app keeps
--      the hash, which is what the person was shown), not only by its id. The
--      hash must belong to an event of the same organisation.

-- ---------------------------------------------------------------------------
-- 1. Status words
-- ---------------------------------------------------------------------------

drop trigger parties_status_needs_decision on public.parties;
drop trigger deals_status_needs_decision on public.deals;

alter table public.parties alter column status drop default;
alter table public.parties alter column status type text using status::text;
alter table public.parties alter column status set default 'draft';
alter table public.parties add constraint parties_status_format
  check (status ~ '^[a-z][a-z_]*$' and length(status) <= 40);

alter table public.deals alter column status drop default;
alter table public.deals alter column status type text using status::text;
alter table public.deals alter column status set default 'draft';
alter table public.deals add constraint deals_status_format
  check (status ~ '^[a-z][a-z_]*$' and length(status) <= 40);

-- ---------------------------------------------------------------------------
-- 2. Hold
-- ---------------------------------------------------------------------------

alter type public.decision_kind add value if not exists 'hold';

-- What each status needs, in the database's words and in the app's:
--   approved, completed, cleared   the latest decision is proceed or proceed
--                                  after enhanced checks
--   declined                       the latest decision is decline or exit
--   exited                         the latest decision is exit
-- A decline holds the status at declined, and an exit at exited or declined,
-- until an officer records another decision (a hold is another decision).
-- Any other status moves freely.
create or replace function app.status_needs_decision() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  latest text;
  wanted text := new.status::text;
  ok boolean;
begin
  if tg_op = 'UPDATE' and new.status = old.status then
    return null;
  end if;
  latest := app.latest_decision(new.org_id, tg_argv[0]::public.subject_kind, new.id)::text;

  if latest = 'decline' and wanted <> 'declined' then
    raise exception 'The latest decision is to decline. The status changes only when an officer records another decision'
      using errcode = 'IL003';
  end if;
  if latest = 'exit_relationship' and wanted not in ('exited', 'declined') then
    raise exception 'The latest decision is to exit the relationship. The status changes only when an officer records another decision'
      using errcode = 'IL003';
  end if;

  if wanted not in ('approved', 'completed', 'cleared', 'declined', 'exited') then
    return null;
  end if;
  ok := case
    when wanted in ('approved', 'completed', 'cleared') then latest in ('proceed', 'proceed_after_enhanced_checks')
    when wanted = 'declined' then latest in ('decline', 'exit_relationship')
    when wanted = 'exited' then latest = 'exit_relationship'
  end;
  if ok is not true then
    raise exception 'Status % needs a recorded decision that matches it', wanted
      using errcode = 'IL003';
  end if;
  return null;
end
$$;

create trigger parties_status_needs_decision after insert or update of status on public.parties
  for each row execute function app.status_needs_decision('party');
alter table public.parties enable always trigger parties_status_needs_decision;

create trigger deals_status_needs_decision after insert or update of status on public.deals
  for each row execute function app.status_needs_decision('deal');
alter table public.deals enable always trigger deals_status_needs_decision;

-- Recording a decision sets the status, as before. A hold leaves it to the
-- app, which writes its own word for it. An exit sets declined, not exited
-- (review, 9 December 2026): agents read the status, and the app never tells
-- anyone outside compliance which kind of refusal it was, so the database must
-- not either, not even for the moment before the app writes its own word.
create or replace function app.decisions_set_status() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  target text := case new.decision::text
    when 'proceed' then 'approved'
    when 'proceed_after_enhanced_checks' then 'approved'
    when 'decline' then 'declined'
    when 'exit_relationship' then 'declined'
  end;
begin
  if target is null then
    return null;
  end if;
  if new.subject_type = 'party' then
    update public.parties set status = target
    where id = new.subject_id and org_id = new.org_id;
  else
    update public.deals set status = target
    where id = new.subject_id and org_id = new.org_id;
  end if;
  return null;
end
$$;

-- ---------------------------------------------------------------------------
-- 3. Link actors
-- ---------------------------------------------------------------------------

alter table public.events drop constraint events_actor_check;
alter table public.events add constraint events_actor_check check (
  actor ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  or actor ~ '^system:[a-z0-9_.:-]+$'
  or actor ~ '^link:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
);

-- ---------------------------------------------------------------------------
-- 4. Columns the Store has
-- ---------------------------------------------------------------------------

alter table public.verifications add column reject_type text check (reject_type in ('RETRY', 'FINAL'));
alter table public.source_of_funds add column amount_aed numeric(18,2) check (amount_aed >= 0);
alter table public.match_decisions add column list_entry_hash text check (list_entry_hash ~ '^[0-9a-f]{64}$');

grant insert (amount_aed), update (amount_aed) on public.source_of_funds to authenticated;
grant insert (list_entry_hash) on public.match_decisions to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Consent by hash
-- ---------------------------------------------------------------------------

alter table public.shares alter column consent_event_id drop not null;
alter table public.shares add column consent_event_hash text check (consent_event_hash ~ '^[0-9a-f]{64}$');
alter table public.shares add constraint shares_name_their_consent
  check (consent_event_id is not null or consent_event_hash is not null);
grant insert (consent_event_hash) on public.shares to authenticated;

create index events_hash_idx on public.events (org_id, hash);

create function app.shares_consent_guard() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.consent_event_hash is not null and not exists (
    select 1 from public.events e where e.org_id = new.org_id and e.hash = new.consent_event_hash
  ) then
    raise exception 'The consent named by a share must be an event of the same organisation' using errcode = 'IL004';
  end if;
  return null;
end
$$;
revoke execute on function app.shares_consent_guard() from public;

-- An AFTER trigger, like the other guards, so a refused caller learns nothing.
create trigger shares_consent_guard after insert on public.shares
  for each row execute function app.shares_consent_guard();
alter table public.shares enable always trigger shares_consent_guard;

-- ---------------------------------------------------------------------------
-- 6. Status words never name a report (review, 9 December 2026)
-- ---------------------------------------------------------------------------
--
-- The status columns were a closed set of words before step 1 made them text.
-- Agents read the status of their own deals and parties, so a status must
-- never say that a report exists or is being considered (no tipping off).
-- The check refuses any status with a word that names one, whoever writes it.

alter table public.parties add constraint parties_status_names_no_report
  check (status !~ '(^|_)(str|sar|rear|hrc|hrca|cnmr|pnmr|aif|aift|goaml|fiu|report|reported|reporting|reports|suspicious|suspicion)(_|$)');
alter table public.deals add constraint deals_status_names_no_report
  check (status !~ '(^|_)(str|sar|rear|hrc|hrca|cnmr|pnmr|aif|aift|goaml|fiu|report|reported|reporting|reports|suspicious|suspicion)(_|$)');

-- ---------------------------------------------------------------------------
-- 7. Only the named officer marks a report as filed (review, 9 December 2026)
-- ---------------------------------------------------------------------------
--
-- A managed officer assigned to a client but not named as its officer could
-- insert a filing straight into the database: the insert policy used
-- can_write_reports and the guard accepted any assigned managed officer. The
-- store and the app allow only an officer, a deputy officer or the managed
-- officer named for the organisation, the same people who may record a
-- decision. The database now says the same.

drop policy report_filings_insert on public.report_filings;
create policy report_filings_insert on public.report_filings
  for insert to authenticated
  with check (filed_by = (select auth.uid()) and app.can_write_reports(org_id) and app.can_decide(org_id));

create or replace function app.report_filings_guard() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  current_status public.report_status;
begin
  if not app.is_officer_user(new.org_id, new.filed_by, true) then
    raise exception 'A filing must be recorded by an officer or deputy officer of the organisation, or the managed officer named for it'
      using errcode = 'IL002';
  end if;
  select r.status into current_status
  from public.reports r
  where r.id = new.report_id and r.org_id = new.org_id
  for update;
  if current_status is distinct from 'ready' then
    raise exception 'Only a report that is ready can be marked as filed' using errcode = 'IL003';
  end if;
  return null;
end
$$;

-- ---------------------------------------------------------------------------
-- 8. A party's rating is the one everyone may see (review, 9 December 2026)
-- ---------------------------------------------------------------------------
--
-- risk_assessments_set_rating copied the rating of every new assessment onto
-- parties.risk_rating, and parties_rating_guard refused any other value. The
-- assessment's rating is the officer's: it counts officer-only reasons (a
-- possible sanctions match, a report under consideration). Agents read
-- parties.risk_rating for the parties on their deals. The app writes there the
-- rating worked out from the reasons everyone may see
-- (assessmentVisibleToAll in packages/core), which the guard refused, so the
-- officer's rating stayed on the party for agents to read (tipping off).
--
-- Now the database no longer copies the rating, and a party's rating must come
-- from an assessment and may not be higher than the latest one. The view
-- everyone may see drops reasons and floors, so it is never higher.

drop trigger risk_assessments_set_rating on public.risk_assessments;

create or replace function app.parties_rating_guard() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  latest public.risk_rating;
begin
  if tg_op = 'UPDATE' and new.risk_rating is not distinct from old.risk_rating then
    return new;
  end if;
  if new.risk_rating is null then
    return new;
  end if;
  select ra.rating into latest
  from public.risk_assessments ra
  where ra.org_id = new.org_id and ra.subject_type = 'party' and ra.subject_id = new.id
  order by ra.created_at desc, ra.id desc
  limit 1;
  if latest is null or new.risk_rating > latest then
    raise exception 'A risk rating comes from a risk assessment and never says more than it'
      using errcode = 'IL003';
  end if;
  return new;
end
$$;
