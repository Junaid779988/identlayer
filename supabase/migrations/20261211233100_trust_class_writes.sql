-- Trusts on every surface pass (11 December 2026): who writes a trust's
-- class of beneficiaries, and the retention purge clearing it.
--
-- public.parties.beneficiary_class (20261211213100_trust_parties.sql) holds a
-- trust's beneficiaries recorded as a class (ER-058, "Beneficiaries, or
-- classes of Beneficiaries"). Two gaps are closed here.
--
-- 1. Signed-in people could write the column straight through the Data API
--    (the column grant to authenticated), with no
--    `arrangement.beneficiary_class_recorded` event, since only the service
--    role appends events. The grant is revoked. The app writes the class as
--    the service role, with its event, in one transaction
--    (recordBeneficiaryClass in the system port, apps/compliance/src/server/system.ts),
--    after its own checks of who may write it. The column is otherwise as before.
-- 2. app.retention_purge cleared a party's name, countries and Sumsub
--    applicant id but left the class of beneficiaries, which is personal data
--    about the trust's beneficiaries, and app.parties_beneficiary_class_once
--    refused even setting it to null. The purge now clears it, through a
--    guarded path: the trigger lets a class become null only when the
--    statement runs as the purge's owner (not anon, authenticated or
--    service_role) and the transaction names this party in
--    identlayer.purging_party, which the purge sets just before its update
--    and clears just after. Every other write of a recorded class, the
--    service role's included, is refused as before (IL001).

revoke update (beneficiary_class) on public.parties from authenticated;

create or replace function app.parties_beneficiary_class_once() returns trigger
language plpgsql set search_path = ''
as $$
begin
  -- Any write of the column once it is set is refused, even in the same
  -- words (adversarial review, 11 December 2026): two sends at once both
  -- read no class under read committed; the second must fail when it
  -- reaches the row, or each commits its own event. The trigger fires only
  -- when the column is named in the update (update of beneficiary_class).
  if old.beneficiary_class is not null then
    -- The retention purge's guarded path (trusts on every surface pass).
    if new.beneficiary_class is null
       and current_user not in ('anon', 'authenticated', 'service_role')
       and coalesce(current_setting('identlayer.purging_party', true), '') = old.id::text then
      return new;
    end if;
    raise exception 'The class of beneficiaries is recorded once' using errcode = 'IL001';
  end if;
  return new;
end
$$;

revoke execute on function app.parties_beneficiary_class_once() from public, anon, authenticated;

-- The purge: 20261211190000_remaining_decider_writes.sql's body, clearing the
-- class of beneficiaries with the party's other personal fields.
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
    -- The one path that clears a class of beneficiaries: app.parties_beneficiary_class_once
    -- lets it through only for this party, only while this function runs as its owner.
    perform set_config('identlayer.purging_party', p_subject_id::text, true);
    update public.parties p
      set display_name = 'Removed under retention', residence_country = null, nationality_country = null, sumsub_applicant_id = null,
          beneficiary_class = null
      where p.org_id = p_org and p.id = p_subject_id;
    get diagnostics n = row_count;
    perform set_config('identlayer.purging_party', '', true);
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
