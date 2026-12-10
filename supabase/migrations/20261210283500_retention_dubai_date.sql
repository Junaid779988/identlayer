-- identlayer: the retention purge reads "today" as the Dubai date (dates
-- review, 10 December 2026).
--
-- app.retention_purge (20261210210000_retention_and_jobs.sql) refused a
-- record "not due" while its retention date was on or after current_date.
-- current_date is the date in the session's time zone, so the same call gave
-- different answers on different connections: a session ahead of Dubai purged
-- a record on its last retention day, and a session on UTC refused one the
-- job (purgeVerdict in packages/core/src/platform/jobs.ts, on the Dubai date)
-- had found due between 00:00 and 04:00 in Dubai.
--
-- Every business date is a Dubai calendar date (packages/core/src/platform/
-- dubai-date.ts). Source: the IANA time zone database, file `asia`, Zone
-- Asia/Dubai, UTC+4 since 1920 with no daylight saving. app.business_date()
-- is that date in the database: now() read in the zone Asia/Dubai, whatever
-- the session's time zone. The purge is the same function with current_date
-- replaced by it; nothing else changes. The test is
-- packages/db/src/retention-purge.test.ts.

create function app.business_date() returns date
language sql stable set search_path = ''
as $$
  select (now() at time zone 'Asia/Dubai')::date
$$;

revoke execute on function app.business_date() from public, anon, authenticated;
grant execute on function app.business_date() to service_role;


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
