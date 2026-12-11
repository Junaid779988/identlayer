-- identlayer: the remaining database write rules (dbwrites pass, 11 December
-- 2026). CLAUDE.md rule 1, "a named officer decides", and rule 2, evidence is
-- append-only, in the data layer. The writes pass
-- (20261211121500_every_decider_write.sql) left four things open:
--
-- 1. Service-role writes that name nobody. An inspection pack or its ZIP
--    written by the service role with no created_by, and a report the
--    service role moved to ready, had no person to ask the rule about and
--    were let through. decisions_guard asks app.is_officer_user(org,
--    officer_user_id, true) whoever writes, the service role included
--    (20261208100400_hardening.sql); these now do the same:
--      - a pack file names the person who exported it (created_by, or the
--        signed-in person) for every role, and that person decides or owns
--        the brokerage (question 180), or the write is refused (IL002);
--      - a report records who marked it ready (reports.marked_ready_by, new):
--        the signed-in person, stamped by the database; the service role must
--        name the person, and that person must decide now (IL002). A database
--        administrator's session (migrations, the SQL test fixture) that
--        names nobody keeps its old reading, as officer_approvals_stamp
--        keeps its time.
-- 2. The buyer file events. file.issued, file.shared and file.share_withdrawn
--    become deciding kinds (app.event_kind_decides, core DECIDER_EVENT_KINDS).
--    Why: issuing a buyer file is the brokerage's attestation, to a developer
--    outside it, that its named officer's decision cleared the buyer (the
--    file carries the clearing decision and the officers' names,
--    buyerFiles.ts); sharing it discloses that record outside the brokerage,
--    which brief 8 allows only with the buyer's consent and the app allows
--    only to the named officer (requireNamedOfficer in buyerFiles.ts);
--    withdrawing a share undoes that disclosure, as releasing a legal hold
--    undoes a hold (already a deciding kind). CLAUDE.md rule 1 says the
--    software recommends and a named officer decides; a former officer, or
--    anyone while a newer approval upload waits (question 283), could write
--    these events with their own access token through the Data API though the
--    app refused them. Whether a share may be withdrawn while nobody decides
--    is open question 341: until the owner answers, the database follows the
--    app, which refuses it.
-- 3. A legal hold and the retention purge of the same subject were not
--    ordered. The purge took a lock per subject and read the holds, then took
--    the event chain lock only when it wrote its retention.purged event; a
--    hold placed and committed between the read and the write was not seen,
--    and the record was purged under a live hold. The purge now takes the
--    organisation's decider lock (app.lock_deciders, the event chain's key,
--    which every legal hold write takes before it is written) before it reads
--    the holds, and reads them in a statement after the lock.
-- 4. The lock assumes READ COMMITTED. Under READ COMMITTED each statement
--    sees the rows committed before it starts, so a read after the lock sees
--    every write that held the lock before (PostgreSQL 16 documentation,
--    "Transaction Isolation", 13.2.1 Read Committed Isolation Level). Under
--    REPEATABLE READ or SERIALIZABLE every statement sees the snapshot taken
--    at the transaction's first statement (13.2.2, 13.2.3), so the rule read
--    after the lock could miss an approval row, a hold or a decision committed
--    while it waited. app.lock_deciders now refuses to take the lock in any
--    other isolation level (IL007), so every function that relies on it (the
--    decider writes, the officer approval stamp, the purge) fails closed
--    rather than read a stale answer. The app's transactions are READ
--    COMMITTED (postgres.js `begin` with no level, packages/db/src/driver.ts;
--    the server default). The documentation could not be fetched from this
--    sandbox (www.postgresql.org is not reachable); the behaviour is shown by
--    supabase/tests/99_remaining_decider_writes.sql and
--    packages/db/src/decider-locks.test.ts.
--
-- Nothing here changes who reads what. Events, files and officer approvals
-- stay append-only; who marked a report ready is set once.

-- 4. The lock, only under READ COMMITTED.
create or replace function app.lock_deciders(p_org uuid) returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'The decider rule is read after the organisation''s lock, which needs READ COMMITTED (this transaction is %)',
      current_setting('transaction_isolation')
      using errcode = 'IL007';
  end if;
  -- The same key as app.events_chain (20261208100200_integrity.sql).
  perform pg_advisory_xact_lock(hashtextextended('identlayer.events.' || p_org::text, 0));
end
$$;

-- Still closed to every API role (97_attack_catalogue.sql). The server's own
-- read-then-write under the lock (the desk officer upload, deskOfficerApproval.ts)
-- takes it as the connection's own role (lockDeciders in
-- packages/db/src/row-locks.ts), which owns the function.
revoke execute on function app.lock_deciders(uuid) from public, anon, authenticated, service_role;

-- 1a. Who marked a report ready.
alter table public.reports add column marked_ready_by uuid references auth.users (id);
alter table public.reports add constraint reports_marked_ready_by_not_on_draft
  check (status <> 'draft' or marked_ready_by is null);
comment on column public.reports.marked_ready_by is
  'The person who marked the report ready: stamped from the session for a signed-in person, named by the service role (dbwrites pass).';

create or replace function app.reports_ready_by_decider() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  becomes_ready boolean := new.status = 'ready' and old.status is distinct from 'ready';
  signed_in uuid := (select auth.uid());
begin
  if new.trigger_key is distinct from old.trigger_key then
    raise exception 'The trigger a report was drafted for cannot be changed' using errcode = 'IL003';
  end if;
  if not becomes_ready then
    if new.marked_ready_by is distinct from old.marked_ready_by then
      raise exception 'Who marked a report ready cannot be changed' using errcode = 'IL003';
    end if;
    return case when tg_when = 'BEFORE' then new end;
  end if;
  if tg_when = 'BEFORE' then
    if signed_in is not null then
      new.marked_ready_by := signed_in;
    elsif current_setting('role', true) = 'service_role' and new.marked_ready_by is null then
      -- The session's role (Supabase sets it per request), as officer_approvals_stamp reads it.
      raise exception 'A report marked ready must name the person who marked it' using errcode = 'IL002';
    end if;
    if new.marked_ready_by is not null then
      perform app.lock_deciders(new.org_id);
    end if;
    return new;
  end if;
  -- After row-level security, so a person the policy refuses reads its refusal.
  if new.marked_ready_by is not null then
    perform app.require_decider(new.org_id, new.marked_ready_by, 'A report marked ready');
  end if;
  return null;
end
$$;

-- 1b. A pack names its person, whoever writes it.
create or replace function app.files_pack_by_decider() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  person uuid := coalesce((select auth.uid()), new.created_by);
begin
  if new.kind not in ('inspection_pack', 'inspection_pack_zip') then
    return case when tg_when = 'BEFORE' then new end;
  end if;
  if tg_when = 'BEFORE' then
    perform app.lock_deciders(new.org_id);
    return new;
  end if;
  if person is null then
    raise exception 'An inspection pack must name the person who exported it' using errcode = 'IL002';
  end if;
  if app.decides_for(new.org_id, person) or app.owns_brokerage(new.org_id, person) then
    return null;
  end if;
  raise exception 'An inspection pack is exported by someone who may decide for the organisation now, or its owner'
    using errcode = 'IL002';
end
$$;

-- 2. The buyer file events are deciding kinds (core DECIDER_EVENT_KINDS,
-- packages/core/src/platform/deciders.ts; deciders-parity.test.ts holds the two).
create or replace function app.event_kind_decides(p_kind text) returns boolean
language sql immutable set search_path = ''
as $$
  select p_kind like 'decision.%'
      or p_kind in (
        'match.decision_recorded',
        'report.marked_ready',
        'report.filed',
        'report_filing.recorded',
        'legal_hold.placed',
        'legal_hold.released',
        'source_of_funds.verified',
        'source_of_wealth.verified',
        'engagement.red_flag_recorded',
        'engagement.control_confirmed',
        'programme.policy.approved',
        'programme.risk_assessment.signed_off',
        'file.issued',
        'file.shared',
        'file.share_withdrawn'
      )
$$;

-- 3. The purge takes the organisation's lock before it reads the holds. The
-- body is 20261210283500_retention_dubai_date.sql's with the lock added after
-- the subject's own lock (the order every caller takes them in: nothing takes
-- the subject's lock after the organisation's).
create or replace function app.retention_purge(p_org uuid, p_subject_type public.subject_kind, p_subject_id uuid, p_requested_by text) returns jsonb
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
  -- Ordered against legal holds (placed and released under the same lock,
  -- app.legal_holds_by_decider) and retention events' decisions: the reads
  -- below see every hold committed before the lock was granted.
  perform app.lock_deciders(p_org);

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
  elsif until >= app.business_date()
     or exists (select 1 from public.files f where f.org_id = p_org and f.subject_type::text = p_subject_type::text and f.subject_id = p_subject_id and f.retain_until >= app.business_date()) then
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
