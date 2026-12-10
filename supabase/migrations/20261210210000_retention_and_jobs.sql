-- identlayer: retention, legal holds, the purge and the job log (jobs pass,
-- 10 December 2026).
--
-- 1. The retention event kind the packs list and the database did not:
--    investigation_completed (ER-100).
-- 2. Releasing a legal hold: who released it and why are kept on the row. A
--    hold is placed live and released once; nothing else about it changes and
--    it is never deleted.
-- 3. The retention rule of each built pack (years, and the events the period
--    runs from), as data the database can read. packages/core holds the same
--    rule; apps/compliance/src/server/jobs/retention-sql.test.ts fails if they
--    differ.
-- 4. app.retention_purge: the only way a record's personal data is removed.
--    It is off (app.retention_settings.purge_enabled is false) until the owner
--    approves (docs/OPEN_QUESTIONS.md question 137). It refuses anything under
--    a live legal hold, anything with no retention date and anything not past
--    its date, and writes every call to app.retention_purges.
-- 5. app.job_runs and app.job_marks: the scheduled jobs' log and the keys of
--    work done once (an email sent, a link recorded as expired).

-- ---------------------------------------------------------------------------
-- 1. investigation_completed
-- ---------------------------------------------------------------------------

alter type public.retention_event_kind add value if not exists 'investigation_completed';

-- ---------------------------------------------------------------------------
-- 2. Releasing a legal hold
-- ---------------------------------------------------------------------------

alter table public.legal_holds
  add column released_by uuid references auth.users (id),
  add column release_reason text;

alter table public.legal_holds
  add constraint legal_holds_release_complete check (
    (released_at is null and released_by is null and release_reason is null)
    or (released_at is not null and released_by is not null and app.visible_length(release_reason) >= 1)
  );

create function app.legal_holds_guard() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'A legal hold is never deleted' using errcode = 'IL001';
  end if;
  if tg_op = 'INSERT' then
    if new.released_at is not null or new.released_by is not null or new.release_reason is not null then
      raise exception 'A legal hold is placed live and released as a second step' using errcode = 'IL001';
    end if;
    return new;
  end if;
  if old.released_at is not null then
    raise exception 'This legal hold is already released' using errcode = 'IL001';
  end if;
  if new.org_id is distinct from old.org_id
    or new.subject_type is distinct from old.subject_type
    or new.subject_id is distinct from old.subject_id
    or new.reason is distinct from old.reason
    or new.placed_by is distinct from old.placed_by
    or new.created_at is distinct from old.created_at
  then
    raise exception 'Only the release of a legal hold may be recorded' using errcode = 'IL001';
  end if;
  if new.released_at is null then
    raise exception 'Only the release of a legal hold may be recorded' using errcode = 'IL001';
  end if;
  -- A signed-in person releases in their own name, at the database's time.
  if (select auth.uid()) is not null then
    new.released_by := (select auth.uid());
    new.released_at := clock_timestamp();
  end if;
  return new;
end
$$;

create trigger legal_holds_guard before insert or update or delete on public.legal_holds
  for each row execute function app.legal_holds_guard();
alter table public.legal_holds enable always trigger legal_holds_guard;

create trigger legal_holds_no_truncate before truncate on public.legal_holds
  for each statement execute function app.reject_change();
alter table public.legal_holds enable always trigger legal_holds_no_truncate;

grant update (released_at, released_by, release_reason) on public.legal_holds to authenticated;

-- One live hold per record. placeLegalHold checks before it inserts; this
-- makes two placed at the same moment fail instead of both landing (review
-- of the jobs pass).
create unique index legal_holds_one_live on public.legal_holds (org_id, subject_type, subject_id) where released_at is null;

-- ---------------------------------------------------------------------------
-- 3. Each built pack's retention rule
-- ---------------------------------------------------------------------------

-- years: RetentionRule.years; kinds: RetentionRule.events[].kind, from
-- packages/core/src/sectors/ae-*.ts (ER-100, FL-058, CR-021, DG-343 for real
-- estate). A pack not listed has no rule here, and the purge refuses.
create function app.retention_rule(p_pack text, out years integer, out kinds text[])
language sql immutable set search_path = ''
as $$
  select r.years, r.kinds
  from (values
    ('ae.real_estate', 5, array['relationship_ended', 'occasional_transaction_completed', 'inspection_completed', 'investigation_completed', 'final_judgment', 'entity_dissolved']),
    ('ae.dpms', 5, array['relationship_ended', 'occasional_transaction_completed', 'inspection_completed', 'investigation_completed', 'final_judgment', 'entity_dissolved']),
    ('ae.csp', 5, array['relationship_ended', 'occasional_transaction_completed', 'inspection_completed', 'investigation_completed', 'final_judgment', 'entity_dissolved']),
    ('ae.auditors', 5, array['relationship_ended', 'occasional_transaction_completed', 'inspection_completed', 'investigation_completed', 'final_judgment', 'entity_dissolved'])
  ) as r (pack, years, kinds)
  where r.pack = p_pack
$$;

-- The date a record is kept until: the pack's years from the latest of its
-- retention events, as retentionUntil in packages/core/src/engine/retention.ts
-- counts them (29 February plus years that are not a leap year gives
-- 1 March). Null while no event has happened, which means "keep".
create function app.retain_until(p_org uuid, p_subject_type public.subject_kind, p_subject_id uuid) returns date
language plpgsql stable security definer set search_path = ''
as $$
declare
  pack text;
  rule record;
  basis date;
begin
  select o.sector_pack_ids[1] into pack from public.organisations o where o.id = p_org;
  if pack is null then
    return null;
  end if;
  select * into rule from app.retention_rule(pack);
  if rule.years is null then
    return null;
  end if;
  select max(e.occurred_on) into basis
  from public.retention_events e
  where e.org_id = p_org and e.subject_type = p_subject_type and e.subject_id = p_subject_id
    and e.kind::text = any (rule.kinds);
  if basis is null then
    return null;
  end if;
  return make_date(extract(year from basis)::integer + rule.years, extract(month from basis)::integer, 1)
    + (extract(day from basis)::integer - 1);
end
$$;

-- ---------------------------------------------------------------------------
-- 4. The purge
-- ---------------------------------------------------------------------------

-- One row. Off until the owner approves (question 137). No role may change
-- it; a migration does, with the approval's date and who gave it.
create table app.retention_settings (
  id boolean primary key default true check (id),
  purge_enabled boolean not null default false,
  approved_by text,
  approved_on date,
  check (not purge_enabled or (approved_by is not null and approved_on is not null))
);
insert into app.retention_settings (id) values (true);
revoke all on table app.retention_settings from public, anon, authenticated, service_role;
grant select on table app.retention_settings to service_role;

-- Every call of the purge, refused or not. Append-only.
create table app.retention_purges (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity,
  org_id uuid not null,
  subject_type public.subject_kind not null,
  subject_id uuid not null,
  outcome text not null check (outcome in ('purged', 'refused')),
  -- For a refusal: purge_off, not_found, legal_hold, no_retention_date, not_due, no_rule.
  refusal text check (refusal ~ '^[a-z_]+$'),
  retain_until date,
  -- What was removed: table name to number of rows changed or removed.
  removed jsonb not null default '{}'::jsonb check (jsonb_typeof(removed) = 'object'),
  requested_by text not null check (requested_by ~ '^system:[a-z0-9_.:-]+$'),
  at timestamptz not null default clock_timestamp(),
  check ((outcome = 'refused') = (refusal is not null))
);
create index retention_purges_org on app.retention_purges (org_id, seq);
revoke all on table app.retention_purges from public, anon, authenticated, service_role;
grant select on table app.retention_purges to service_role;

create trigger retention_purges_append_only before update or delete on app.retention_purges
  for each row execute function app.reject_change();
create trigger retention_purges_no_truncate before truncate on app.retention_purges
  for each statement execute function app.reject_change();
alter table app.retention_purges enable always trigger retention_purges_append_only;
alter table app.retention_purges enable always trigger retention_purges_no_truncate;

create function app.retention_purge_enabled() returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce((select s.purge_enabled from app.retention_settings s), false)
$$;

-- Removes the personal data of one deal or party whose retention date has
-- passed. What it removes is the mutable data that names or reaches the
-- person; the evidence (events, decisions, match decisions, risk
-- assessments, files, access log, report filings) is append-only and stays,
-- and so do the stored files (question 126). For a party: its links and
-- identity check rows are deleted, its name becomes "Removed under
-- retention", its countries and provider reference are cleared, and the
-- descriptions and document paths of its source of funds are cleared. For a
-- deal: its links are deleted and its community, unit and permit or title
-- reference are cleared.
--
-- Refused, and logged, when: the purge is off; the subject is not in the
-- organisation; a live legal hold is on it, on a deal it is on, or on a party
-- of the deal; the pack has no rule; it has no retention date; the date has
-- not passed (today is not after it), for it or for a file issued about it.
create function app.retention_purge(p_org uuid, p_subject_type public.subject_kind, p_subject_id uuid, p_requested_by text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  until date;
  pack text;
  refusal text := null;
  removed jsonb := '{}'::jsonb;
  n integer;
begin
  if p_requested_by is null or p_requested_by !~ '^system:[a-z0-9_.:-]+$' then
    raise exception 'The purge is run by a named job' using errcode = '22023';
  end if;
  -- One purge per subject at a time.
  perform pg_advisory_xact_lock(hashtextextended('identlayer.purge.' || p_subject_id::text, 0));

  until := app.retain_until(p_org, p_subject_type, p_subject_id);
  select o.sector_pack_ids[1] into pack from public.organisations o where o.id = p_org;

  if not app.retention_purge_enabled() then
    refusal := 'purge_off';
  elsif (p_subject_type = 'party' and not exists (select 1 from public.parties p where p.org_id = p_org and p.id = p_subject_id))
     or (p_subject_type = 'deal' and not exists (select 1 from public.deals d where d.org_id = p_org and d.id = p_subject_id)) then
    refusal := 'not_found';
  elsif exists (
      select 1 from public.legal_holds h
      where h.org_id = p_org and h.released_at is null
        and (
          (h.subject_type = p_subject_type and h.subject_id = p_subject_id)
          or (p_subject_type = 'party' and h.subject_type = 'deal'
              and h.subject_id in (select dp.deal_id from public.deal_parties dp where dp.org_id = p_org and dp.party_id = p_subject_id))
          or (p_subject_type = 'deal' and h.subject_type = 'party'
              and h.subject_id in (select dp.party_id from public.deal_parties dp where dp.org_id = p_org and dp.deal_id = p_subject_id))
        )
    ) then
    refusal := 'legal_hold';
  elsif pack is null or (select r.years from app.retention_rule(pack) r) is null then
    refusal := 'no_rule';
  elsif until is null then
    refusal := 'no_retention_date';
  elsif until >= current_date
     or exists (select 1 from public.files f where f.org_id = p_org and f.subject_type::text = p_subject_type::text and f.subject_id = p_subject_id and f.retain_until >= current_date) then
    refusal := 'not_due';
  end if;

  if refusal is not null then
    insert into app.retention_purges (org_id, subject_type, subject_id, outcome, refusal, retain_until, requested_by)
    values (p_org, p_subject_type, p_subject_id, 'refused', refusal, until, p_requested_by);
    return jsonb_build_object('outcome', 'refused', 'refusal', refusal, 'retainUntil', until);
  end if;

  if p_subject_type = 'party' then
    delete from public.links l where l.org_id = p_org and l.party_id = p_subject_id;
    get diagnostics n = row_count;
    removed := removed || jsonb_build_object('links', n);
    delete from public.verifications v where v.org_id = p_org and v.party_id = p_subject_id;
    get diagnostics n = row_count;
    removed := removed || jsonb_build_object('verifications', n);
    update public.source_of_funds s set description = null, document_paths = '{}'
      where s.org_id = p_org and s.party_id = p_subject_id;
    get diagnostics n = row_count;
    removed := removed || jsonb_build_object('source_of_funds', n);
    update public.parties p
      set display_name = 'Removed under retention', residence_country = null, nationality_country = null, sumsub_applicant_id = null
      where p.org_id = p_org and p.id = p_subject_id;
    get diagnostics n = row_count;
    removed := removed || jsonb_build_object('parties', n);
  else
    delete from public.links l where l.org_id = p_org and l.deal_id = p_subject_id;
    get diagnostics n = row_count;
    removed := removed || jsonb_build_object('links', n);
    update public.deals d set community = null, unit = null, permit_or_title_reference = null
      where d.org_id = p_org and d.id = p_subject_id;
    get diagnostics n = row_count;
    removed := removed || jsonb_build_object('deals', n);
  end if;

  insert into app.retention_purges (org_id, subject_type, subject_id, outcome, retain_until, removed, requested_by)
  values (p_org, p_subject_type, p_subject_id, 'purged', until, removed, p_requested_by);
  perform app.write_event(p_org, p_subject_type::text, p_subject_id, 'retention.purged', p_requested_by,
    'Personal data removed after the retention period', removed::text, true);
  return jsonb_build_object('outcome', 'purged', 'retainUntil', until, 'removed', removed);
end
$$;

revoke execute on function app.retention_purge(uuid, public.subject_kind, uuid, text) from public, anon, authenticated;
grant execute on function app.retention_purge(uuid, public.subject_kind, uuid, text) to service_role;
revoke execute on function app.retain_until(uuid, public.subject_kind, uuid) from public, anon;
grant execute on function app.retain_until(uuid, public.subject_kind, uuid) to service_role;
revoke execute on function app.retention_purge_enabled() from public, anon, authenticated;
grant execute on function app.retention_purge_enabled() to service_role;
grant execute on function app.retention_rule(text) to service_role;

-- ---------------------------------------------------------------------------
-- 5. The job log and the work done once
-- ---------------------------------------------------------------------------

-- One row when a run starts and one when it ends. Counts only: no names, no
-- addresses, no ids of people.
create table app.job_runs (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity,
  run_id uuid not null,
  job text not null check (job ~ '^[a-z_]+$'),
  run_key text not null check (length(run_key) between 1 and 40),
  phase text not null check (phase in ('started', 'finished', 'failed')),
  counts jsonb not null default '{}'::jsonb check (jsonb_typeof(counts) = 'object'),
  at timestamptz not null default clock_timestamp(),
  constraint job_runs_phase_once unique (run_id, phase)
);
create index job_runs_job_key on app.job_runs (job, run_key, seq);

-- A key per piece of work done once: `reminder:<id>:<stage>`,
-- `link_expired:<link id>`, `agent_update:<user id>:<date>`. Unique, so the
-- same work is recorded once however often a job runs.
create table app.job_marks (
  key text primary key check (length(key) between 1 and 200),
  job text not null check (job ~ '^[a-z_]+$'),
  at timestamptz not null default clock_timestamp()
);

revoke all on table app.job_runs, app.job_marks from public, anon, authenticated, service_role;
grant select, insert on table app.job_runs, app.job_marks to service_role;

do $$
declare
  t text;
begin
  foreach t in array array['job_runs', 'job_marks', 'retention_settings']
  loop
    if t <> 'retention_settings' then
      execute format('create trigger %I before update or delete on app.%I for each row execute function app.reject_change()', t || '_append_only', t);
      execute format('alter table app.%I enable always trigger %I', t, t || '_append_only');
    end if;
    execute format('create trigger %I before truncate on app.%I for each statement execute function app.reject_change()', t || '_no_truncate', t);
    execute format('alter table app.%I enable always trigger %I', t, t || '_no_truncate');
  end loop;
end
$$;

-- Who recorded a retention event. The store does not send recorded_by, and
-- retention_events_insert requires it to be the signed-in person, so the
-- database fills it in. Decline and exit decisions now write a retention
-- event as the officer (recordDecision).
alter table public.retention_events alter column recorded_by set default auth.uid();

-- Who reads retention events. A kind such as investigation_completed,
-- inspection_completed or final_judgment gives an investigation away, so
-- they are read where reports are (officers, the owner, the managed officer
-- and emergency access), no longer by viewers and admins (CLAUDE.md rule 3;
-- review of the jobs pass). The app's officer mask hides them the same way.
drop policy retention_events_select on public.retention_events;
create policy retention_events_select on public.retention_events
  for select to authenticated
  using (app.can_read_reports(org_id));
