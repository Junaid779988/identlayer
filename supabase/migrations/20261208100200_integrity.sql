-- identlayer M2: integrity that holds for every role.
--
-- Everything here is a trigger, so it binds the table owner and service_role
-- as well as API callers. The triggers are ENABLE ALWAYS, so they also fire
-- when session_replication_role is replica. Only a role that can ALTER the
-- table can switch them off, and verify_event_chain() exists to notice what
-- such a role did to events.
--
-- Error codes raised here:
--   IL001  the table is append-only
--   IL002  the named person is not an officer of the organisation
--   IL003  a report or status change is not allowed
--   IL004  a row points at something outside its organisation

-- ---------------------------------------------------------------------------
-- 1. Append-only tables
-- ---------------------------------------------------------------------------

create function app.reject_change() returns trigger
language plpgsql set search_path = ''
as $$
begin
  raise exception '% is append-only: % is refused', tg_table_name, lower(tg_op)
    using errcode = 'IL001';
end
$$;

do $$
declare
  t text;
begin
  foreach t in array array[
    'events', 'files', 'access_log', 'shares', 'decisions', 'match_decisions',
    'report_filings', 'officer_approvals', 'risk_assessments', 'emergency_access'
  ]
  loop
    execute format(
      'create trigger %I before update or delete on public.%I for each row execute function app.reject_change()',
      t || '_append_only', t);
    execute format(
      'create trigger %I before truncate on public.%I for each statement execute function app.reject_change()',
      t || '_no_truncate', t);
    execute format('alter table public.%I enable always trigger %I', t, t || '_append_only');
    execute format('alter table public.%I enable always trigger %I', t, t || '_no_truncate');
  end loop;
end
$$;

-- ---------------------------------------------------------------------------
-- 2. org_id never changes
-- ---------------------------------------------------------------------------

create function app.reject_org_change() returns trigger
language plpgsql set search_path = ''
as $$
begin
  raise exception 'A row of % cannot move to another organisation', tg_table_name
    using errcode = 'IL004';
end
$$;

do $$
declare
  r record;
begin
  for r in
    select c.table_name, c.column_name
    from information_schema.columns c
    join information_schema.tables t
      on t.table_schema = c.table_schema and t.table_name = c.table_name
    where c.table_schema = 'public'
      and t.table_type = 'BASE TABLE'
      and c.column_name in ('org_id', 'managed_org_id', 'client_org_id', 'to_org_id', 'viewer_org_id')
  loop
    execute format(
      'create trigger %I before update of %I on public.%I for each row when (old.%I is distinct from new.%I) execute function app.reject_org_change()',
      r.table_name || '_' || r.column_name || '_fixed', r.column_name, r.table_name, r.column_name, r.column_name);
    execute format('alter table public.%I enable always trigger %I',
      r.table_name, r.table_name || '_' || r.column_name || '_fixed');
  end loop;
end
$$;

-- ---------------------------------------------------------------------------
-- 3. The events hash chain
-- ---------------------------------------------------------------------------
--
-- One chain per organisation. For every row:
--
--   seq        1 for the organisation's first event, then previous seq + 1
--   prev_hash  the previous row's hash, or 64 zeros for the first event
--   hash       lowercase hex of sha256( utf8( prev_hash || canonical text ) )
--
-- prev_hash is used as its 64-character hex text, not as raw bytes.
--
-- CANONICAL TEXT. It is exactly the output of canonicalJson(body(event)) in
-- packages/core/src/platform/events.ts and hash.ts: one JSON object, keys in
-- this order (UTF-16 code unit order), no whitespace anywhere outside strings:
--
--   {"actor":A,"at":"T","kind":K,"officerOnly":B,"orgId":"O","payloadHash":"P","seq":N,"subjectId":"S","subjectType":Y,"summary":M}
--
--   A  events.actor as a JSON string: a user id as lowercase uuid text, or a
--      system actor such as system:cron
--   T  events.created_at in UTC with exactly three decimals of seconds,
--      YYYY-MM-DDTHH:MM:SS.mmmZ, which is what Date.prototype.toISOString()
--      returns. The trigger truncates created_at to whole milliseconds.
--   K  events.kind as a JSON string
--   B  true or false, from events.officer_only
--   O  events.org_id as lowercase uuid text
--   P  events.payload_hash, 64 lowercase hex characters
--   N  events.seq as a decimal integer with no quotes
--   S  events.subject_id as lowercase uuid text
--   Y  events.subject_type as a JSON string
--   M  events.summary as a JSON string
--
-- JSON strings are escaped as JSON.stringify does: \" \\ \b \f \n \r \t,
-- other characters below U+0020 as \u00xx with lowercase hex, and nothing
-- else. Postgres to_json(text) produces the same bytes. id, prev_hash and
-- hash are not part of the canonical text.
--
-- Example (a test checks it against the value packages/core computes):
--   prev_hash  64 zeros
--   canonical  {"actor":"system:test","at":"2026-12-08T09:30:00.123Z","kind":"deal.created","officerOnly":false,"orgId":"11111111-1111-4111-8111-111111111111","payloadHash":"e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855","seq":1,"subjectId":"22222222-2222-4222-8222-222222222222","subjectType":"deal","summary":"Deal \"created\""}

create function app.sha256_hex(p_text text) returns text
language sql immutable set search_path = ''
as $$
  select encode(extensions.digest(convert_to(p_text, 'UTF8'), 'sha256'), 'hex')
$$;

create function app.event_canonical_text(
  p_actor text,
  p_at timestamptz,
  p_kind text,
  p_officer_only boolean,
  p_org_id uuid,
  p_payload_hash text,
  p_seq bigint,
  p_subject_id uuid,
  p_subject_type text,
  p_summary text
) returns text
language sql stable set search_path = ''
as $$
  select '{"actor":' || to_json(p_actor)::text
      || ',"at":"' || to_char(p_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') || '"'
      || ',"kind":' || to_json(p_kind)::text
      || ',"officerOnly":' || case when p_officer_only then 'true' else 'false' end
      || ',"orgId":"' || p_org_id::text || '"'
      || ',"payloadHash":"' || p_payload_hash || '"'
      || ',"seq":' || p_seq::text
      || ',"subjectId":"' || p_subject_id::text || '"'
      || ',"subjectType":' || to_json(p_subject_type)::text
      || ',"summary":' || to_json(p_summary)::text
      || '}'
$$;

create function app.event_hash(p_prev_hash text, p_canonical text) returns text
language sql immutable set search_path = ''
as $$
  select app.sha256_hex(p_prev_hash || p_canonical)
$$;

create function app.events_chain() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  last_seq bigint;
  last_hash text;
  last_at timestamptz;
begin
  if new.org_id is null then
    raise exception 'An event needs an organisation' using errcode = '23502';
  end if;

  -- One writer per organisation at a time, until the transaction ends, so two
  -- concurrent inserts cannot both read the same last row and fork the chain.
  -- Under REPEATABLE READ or SERIALIZABLE a waiting insert may still see a
  -- stale last row; unique (org_id, seq) then rejects it, so the chain cannot
  -- fork there either. The caller retries.
  perform pg_advisory_xact_lock(hashtextextended('identlayer.events.' || new.org_id::text, 0));

  select e.seq, e.hash, e.created_at
    into last_seq, last_hash, last_at
  from public.events e
  where e.org_id = new.org_id
  order by e.seq desc
  limit 1;

  -- Whatever the caller sent for these four is discarded.
  new.seq := coalesce(last_seq, 0) + 1;
  new.prev_hash := coalesce(last_hash, repeat('0', 64));
  new.created_at := date_trunc('milliseconds', clock_timestamp());
  if last_at is not null and new.created_at < last_at then
    new.created_at := last_at;
  end if;
  new.hash := app.event_hash(
    new.prev_hash,
    app.event_canonical_text(
      new.actor, new.created_at, new.kind, new.officer_only, new.org_id,
      new.payload_hash, new.seq, new.subject_id, new.subject_type, new.summary
    )
  );
  return new;
end
$$;

create trigger events_chain before insert on public.events
  for each row execute function app.events_chain();
alter table public.events enable always trigger events_chain;

-- Returns the seq of the first event that does not fit the chain, or null
-- when the chain holds. A row fails when its seq is not the previous seq + 1
-- (a deleted or inserted row), when prev_hash is not the previous hash, or
-- when hash is not the hash of its own content (an edited row).
--
-- Limit: removing rows from the end of a chain leaves a shorter chain that
-- still verifies. Catching that needs the latest hash to be kept somewhere
-- this database's owner cannot reach.
--
-- Callers through the API must be allowed to read officer-only content,
-- because a caller who sees only part of the chain would get a false alarm.
create function public.verify_event_chain(org uuid) returns bigint
language plpgsql stable set search_path = ''
as $$
declare
  r record;
  expected_seq bigint := 1;
  expected_prev text := repeat('0', 64);
begin
  if current_user in ('authenticated', 'anon') and not app.can_read_reports(org) then
    raise exception 'Not allowed to verify this event chain' using errcode = '42501';
  end if;

  for r in
    select e.* from public.events e where e.org_id = org order by e.seq
  loop
    if r.seq <> expected_seq
      or r.prev_hash <> expected_prev
      or r.hash <> app.event_hash(
        r.prev_hash,
        app.event_canonical_text(
          r.actor, r.created_at, r.kind, r.officer_only, r.org_id,
          r.payload_hash, r.seq, r.subject_id, r.subject_type, r.summary
        )
      )
    then
      return r.seq;
    end if;
    expected_seq := r.seq + 1;
    expected_prev := r.hash;
  end loop;
  return null;
end
$$;

-- Writes an audit event from inside another trigger. The summary must carry
-- no personal data.
create function app.write_event(
  p_org uuid,
  p_subject_type text,
  p_subject_id uuid,
  p_kind text,
  p_actor text,
  p_summary text,
  p_payload_canonical text,
  p_officer_only boolean
) returns void
language sql security definer set search_path = ''
as $$
  insert into public.events (org_id, subject_type, subject_id, kind, actor, summary, payload_hash, officer_only, seq, prev_hash, hash)
  values (p_org, p_subject_type, p_subject_id, p_kind, p_actor, p_summary,
          app.sha256_hex(p_payload_canonical), p_officer_only, 1, repeat('0', 64), repeat('0', 64))
$$;

-- The acting user, or the database itself when there is no signed-in user
-- (service role and migrations).
create function app.current_actor() returns text
language sql stable set search_path = ''
as $$
  select coalesce((select auth.uid())::text, 'system:database')
$$;

-- ---------------------------------------------------------------------------
-- 4. Only an officer decides
-- ---------------------------------------------------------------------------

-- Whether a person is an officer of the organisation, whatever session is
-- asking: officer or deputy_officer in memberships, or a managed officer
-- assigned to it (with p_named_only, the one named as its officer).
create function app.is_officer_user(p_org uuid, p_user uuid, p_named_only boolean) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.memberships m
    join public.organisations o on o.id = m.org_id
    where m.org_id = p_org
      and m.user_id = p_user
      and m.role in ('officer', 'deputy_officer')
      and o.type = 'brokerage'
  ) or exists (
    select 1
    from public.managed_assignments a
    join public.organisations managed on managed.id = a.managed_org_id
    join public.organisations client on client.id = a.client_org_id
    join public.memberships m on m.org_id = a.managed_org_id and m.user_id = a.user_id
    where a.client_org_id = p_org
      and a.user_id = p_user
      and managed.type = 'managed_service'
      and client.type = 'brokerage'
      and m.role in ('officer', 'deputy_officer')
      and (a.named_as_officer or not p_named_only)
  )
$$;

-- The deal, party or organisation a row is about must exist in the row's own
-- organisation.
create function app.subject_in_org(p_org uuid, p_subject_type text, p_subject_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select case p_subject_type
    when 'deal' then exists (select 1 from public.deals d where d.id = p_subject_id and d.org_id = p_org)
    when 'party' then exists (select 1 from public.parties p where p.id = p_subject_id and p.org_id = p_org)
    when 'organisation' then p_subject_id = p_org
    else false
  end
$$;

create function app.check_subject() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if not app.subject_in_org(new.org_id, new.subject_type::text, new.subject_id) then
    raise exception 'The % this row is about does not exist in its organisation', new.subject_type
      using errcode = 'IL004';
  end if;
  return new;
end
$$;

do $$
declare
  t text;
begin
  foreach t in array array['decisions', 'risk_assessments', 'enhanced_checks', 'retention_events', 'legal_holds', 'files']
  loop
    execute format(
      'create trigger %I before insert or update of subject_type, subject_id on public.%I for each row execute function app.check_subject()',
      t || '_subject_in_org', t);
    execute format('alter table public.%I enable always trigger %I', t, t || '_subject_in_org');
  end loop;
end
$$;

create function app.decisions_guard() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if not app.is_officer_user(new.org_id, new.officer_user_id, true) then
    raise exception 'A decision must be recorded by an officer or deputy officer of the organisation, or the managed officer named for it'
      using errcode = 'IL002';
  end if;
  new.decided_at := clock_timestamp();
  return new;
end
$$;

create trigger decisions_guard before insert on public.decisions
  for each row execute function app.decisions_guard();
alter table public.decisions enable always trigger decisions_guard;

create function app.match_decisions_guard() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if not app.is_officer_user(new.org_id, new.decided_by, true) then
    raise exception 'A match decision must be recorded by an officer or deputy officer of the organisation, or the managed officer named for it'
      using errcode = 'IL002';
  end if;
  new.decided_at := clock_timestamp();
  return new;
end
$$;

create trigger match_decisions_guard before insert on public.match_decisions
  for each row execute function app.match_decisions_guard();
alter table public.match_decisions enable always trigger match_decisions_guard;

-- ---------------------------------------------------------------------------
-- 5. Status follows the decision (brief, section 2 rule 1)
-- ---------------------------------------------------------------------------
--
-- No code path approves a party or deal without a recorded human decision:
--   approved (and completed, for a deal)  needs the latest decision to be
--                                         proceed or proceed_after_enhanced_checks
--   declined                              needs decline
--   exited                                needs exit_relationship
-- Recording a decision sets the status. Other statuses move freely.

create function app.latest_decision(p_org uuid, p_subject_type public.subject_kind, p_subject_id uuid)
returns public.decision_kind
language sql stable security definer set search_path = ''
as $$
  select d.decision
  from public.decisions d
  where d.org_id = p_org and d.subject_type = p_subject_type and d.subject_id = p_subject_id
  order by d.decided_at desc, d.id desc
  limit 1
$$;

create function app.status_needs_decision() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  latest public.decision_kind;
  wanted text := new.status::text;
  ok boolean;
begin
  if wanted not in ('approved', 'completed', 'declined', 'exited') then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.status = old.status then
    return new;
  end if;
  latest := app.latest_decision(new.org_id, tg_argv[0]::public.subject_kind, new.id);
  ok := case
    when wanted in ('approved', 'completed') then latest in ('proceed', 'proceed_after_enhanced_checks')
    when wanted = 'declined' then latest = 'decline'
    when wanted = 'exited' then latest = 'exit_relationship'
  end;
  if ok is not true then
    raise exception 'Status % needs a recorded decision that matches it', wanted
      using errcode = 'IL003';
  end if;
  return new;
end
$$;

create trigger parties_status_needs_decision before insert or update of status on public.parties
  for each row execute function app.status_needs_decision('party');
alter table public.parties enable always trigger parties_status_needs_decision;

create trigger deals_status_needs_decision before insert or update of status on public.deals
  for each row execute function app.status_needs_decision('deal');
alter table public.deals enable always trigger deals_status_needs_decision;

create function app.decisions_set_status() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  target text := case new.decision
    when 'proceed' then 'approved'
    when 'proceed_after_enhanced_checks' then 'approved'
    when 'decline' then 'declined'
    when 'exit_relationship' then 'exited'
  end;
begin
  if new.subject_type = 'party' then
    update public.parties set status = target::public.party_status
    where id = new.subject_id and org_id = new.org_id;
  else
    update public.deals set status = target::public.deal_status
    where id = new.subject_id and org_id = new.org_id;
  end if;
  return null;
end
$$;

create trigger decisions_set_status after insert on public.decisions
  for each row execute function app.decisions_set_status();
alter table public.decisions enable always trigger decisions_set_status;

-- parties.risk_rating is the rating of the party's latest risk assessment.

create function app.risk_assessments_set_rating() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.subject_type = 'party' then
    update public.parties set risk_rating = new.rating
    where id = new.subject_id and org_id = new.org_id;
  end if;
  return null;
end
$$;

create trigger risk_assessments_set_rating after insert on public.risk_assessments
  for each row execute function app.risk_assessments_set_rating();
alter table public.risk_assessments enable always trigger risk_assessments_set_rating;

create function app.parties_rating_guard() returns trigger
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
  if latest is distinct from new.risk_rating then
    raise exception 'A risk rating comes from a risk assessment. Record the assessment instead'
      using errcode = 'IL003';
  end if;
  return new;
end
$$;

create trigger parties_rating_guard before insert or update of risk_rating on public.parties
  for each row execute function app.parties_rating_guard();
alter table public.parties enable always trigger parties_rating_guard;

-- ---------------------------------------------------------------------------
-- 6. Reports: draft, then ready, then filed, and nothing after that
-- ---------------------------------------------------------------------------

create function app.reports_guard() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.status <> 'draft' then
      raise exception 'A report starts as a draft' using errcode = 'IL003';
    end if;
    return new;
  end if;

  if tg_op = 'UPDATE' then
    if old.status = 'filed' then
      raise exception 'A filed report cannot be changed' using errcode = 'IL003';
    end if;
    if new.id <> old.id or new.created_at <> old.created_at then
      raise exception 'The id and creation time of a report cannot be changed' using errcode = 'IL003';
    end if;
    if not (
      new.status = old.status
      or (old.status = 'draft' and new.status = 'ready')
      or (old.status = 'ready' and new.status = 'filed')
    ) then
      raise exception 'A report moves from draft to ready to filed only, not from % to %', old.status, new.status
        using errcode = 'IL003';
    end if;
    if new.status = 'filed' and not exists (
      select 1
      from public.report_filings f
      where f.report_id = new.id
        and f.org_id = new.org_id
        and f.goaml_reference = new.goaml_reference
        and f.filed_by = new.filed_by
        and f.filed_at = new.filed_at
    ) then
      raise exception 'A report becomes filed only by recording the filing in report_filings'
        using errcode = 'IL003';
    end if;
    return new;
  end if;

  raise exception 'A report cannot be deleted' using errcode = 'IL001';
end
$$;

create trigger reports_guard before insert or update or delete on public.reports
  for each row execute function app.reports_guard();
alter table public.reports enable always trigger reports_guard;

create trigger reports_no_truncate before truncate on public.reports
  for each statement execute function app.reject_change();
alter table public.reports enable always trigger reports_no_truncate;

-- "Mark as filed in goAML". The filing row is the human act; the report's
-- status follows from it and cannot be set any other way.
create function app.report_filings_guard() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  current_status public.report_status;
begin
  if not app.is_officer_user(new.org_id, new.filed_by, false) then
    raise exception 'A filing must be recorded by an officer or deputy officer of the organisation, or a managed officer assigned to it'
      using errcode = 'IL002';
  end if;
  select r.status into current_status
  from public.reports r
  where r.id = new.report_id and r.org_id = new.org_id
  for update;
  if current_status is distinct from 'ready' then
    raise exception 'Only a report that is ready can be marked as filed' using errcode = 'IL003';
  end if;
  new.filed_at := date_trunc('milliseconds', clock_timestamp());
  return new;
end
$$;

create trigger report_filings_guard before insert on public.report_filings
  for each row execute function app.report_filings_guard();
alter table public.report_filings enable always trigger report_filings_guard;

create function app.report_filings_mark_filed() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  update public.reports
  set status = 'filed',
      goaml_reference = new.goaml_reference,
      filed_by = new.filed_by,
      filed_at = new.filed_at
  where id = new.report_id and org_id = new.org_id;
  return null;
end
$$;

create trigger report_filings_mark_filed after insert on public.report_filings
  for each row execute function app.report_filings_mark_filed();
alter table public.report_filings enable always trigger report_filings_mark_filed;

-- ---------------------------------------------------------------------------
-- 7. Smaller guards
-- ---------------------------------------------------------------------------

-- The agent on a deal is a working member of the organisation.
create function app.deals_agent_guard() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.memberships m
    where m.org_id = new.org_id and m.user_id = new.agent_user_id and m.role <> 'viewer'
  ) and not app.is_officer_user(new.org_id, new.agent_user_id, false) then
    raise exception 'The agent on a deal must be a member of the organisation' using errcode = 'IL004';
  end if;
  return new;
end
$$;

create trigger deals_agent_guard before insert or update of agent_user_id on public.deals
  for each row execute function app.deals_agent_guard();
alter table public.deals enable always trigger deals_agent_guard;

-- Only a buyer file can be shared, and only with a developer organisation.
-- An inspection pack holds reports and never leaves the organisation.
create function app.shares_guard() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.files f
    where f.id = new.file_id and f.org_id = new.org_id and f.kind = 'buyer_file'
  ) then
    raise exception 'Only a buyer file can be shared' using errcode = 'IL003';
  end if;
  if app.org_type(new.to_org_id) is distinct from 'developer' then
    raise exception 'A file can only be shared with a developer organisation' using errcode = 'IL003';
  end if;
  return new;
end
$$;

create trigger shares_guard before insert on public.shares
  for each row execute function app.shares_guard();
alter table public.shares enable always trigger shares_guard;

-- The time of a read is the time the database saw it.
create function app.access_log_stamp() returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.at := clock_timestamp();
  return new;
end
$$;

create trigger access_log_stamp before insert on public.access_log
  for each row execute function app.access_log_stamp();
alter table public.access_log enable always trigger access_log_stamp;

-- Emergency access: for a platform admin only, starting now, and written to
-- the organisation's own audit trail where its officers and owner see it.
create function app.emergency_access_guard() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (
    select 1
    from public.memberships m
    join public.organisations o on o.id = m.org_id
    where m.user_id = new.platform_user_id and o.type = 'platform' and m.role in ('owner', 'admin')
  ) then
    raise exception 'Emergency access is for platform admins only' using errcode = 'IL002';
  end if;
  new.granted_at := clock_timestamp();
  return new;
end
$$;

create trigger emergency_access_guard before insert on public.emergency_access
  for each row execute function app.emergency_access_guard();
alter table public.emergency_access enable always trigger emergency_access_guard;

create function app.emergency_access_audit() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  -- Payload: {"emergencyAccessId":"..","expiresAt":"..","reason":".."} in the
  -- canonical JSON form of packages/core.
  perform app.write_event(
    new.org_id, 'emergency_access', new.id, 'emergency_access.granted',
    new.platform_user_id::text,
    'Emergency access granted to a platform admin',
    '{"emergencyAccessId":"' || new.id::text
      || '","expiresAt":"' || to_char(new.expires_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
      || '","reason":' || to_json(new.reason)::text || '}',
    true
  );
  return null;
end
$$;

create trigger emergency_access_audit after insert on public.emergency_access
  for each row execute function app.emergency_access_audit();
alter table public.emergency_access enable always trigger emergency_access_audit;

-- Who holds which role, and which of our officers is assigned to a client,
-- are part of the record. Summaries name the role, never the person.
create function app.memberships_audit() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  m public.memberships := case when tg_op = 'DELETE' then old else new end;
  what text;
  kind text;
begin
  if tg_op = 'INSERT' then
    kind := 'membership.added';
    what := 'Member added with role ' || new.role;
  elsif tg_op = 'DELETE' then
    kind := 'membership.removed';
    what := 'Member with role ' || old.role || ' removed';
  elsif new.role is distinct from old.role or new.mfa_required is distinct from old.mfa_required then
    kind := 'membership.changed';
    what := 'Member role changed from ' || old.role || ' to ' || new.role;
  else
    return null;
  end if;
  perform app.write_event(
    m.org_id, 'membership', m.id, kind, app.current_actor(), what,
    '{"mfaRequired":' || case when m.mfa_required then 'true' else 'false' end
      || ',"role":"' || m.role || '","userId":"' || m.user_id::text || '"}',
    false
  );
  return null;
end
$$;

create trigger memberships_audit after insert or update or delete on public.memberships
  for each row execute function app.memberships_audit();
alter table public.memberships enable always trigger memberships_audit;

create function app.managed_assignments_audit() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  a public.managed_assignments := case when tg_op = 'DELETE' then old else new end;
begin
  perform app.write_event(
    a.client_org_id, 'managed_assignment', a.id,
    'managed_assignment.' || case tg_op when 'INSERT' then 'added' when 'DELETE' then 'removed' else 'changed' end,
    app.current_actor(),
    case tg_op
      when 'INSERT' then 'Managed officer assigned'
      when 'DELETE' then 'Managed officer assignment removed'
      else 'Managed officer assignment changed'
    end,
    '{"managedOrgId":"' || a.managed_org_id::text
      || '","namedAsOfficer":' || case when a.named_as_officer then 'true' else 'false' end
      || ',"userId":"' || a.user_id::text || '"}',
    false
  );
  return null;
end
$$;

create trigger managed_assignments_audit after insert or update or delete on public.managed_assignments
  for each row execute function app.managed_assignments_audit();
alter table public.managed_assignments enable always trigger managed_assignments_audit;

revoke execute on all functions in schema app from public, anon;
grant execute on all functions in schema app to authenticated, service_role;

-- These four answer questions about other people or other organisations, or
-- write on the caller's behalf. Only the triggers above use them, and those
-- run as the owner, so no API role may call them.
revoke execute on function app.write_event(uuid, text, uuid, text, text, text, text, boolean) from authenticated, service_role;
revoke execute on function app.is_officer_user(uuid, uuid, boolean) from authenticated, service_role;
revoke execute on function app.subject_in_org(uuid, text, uuid) from authenticated, service_role;
revoke execute on function app.latest_decision(uuid, public.subject_kind, uuid) from authenticated, service_role;

revoke execute on function public.verify_event_chain(uuid) from public, anon;
grant execute on function public.verify_event_chain(uuid) to authenticated, service_role;
