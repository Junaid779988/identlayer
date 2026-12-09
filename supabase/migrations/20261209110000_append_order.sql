-- identlayer: supplier files and programme records in risk_assessments, and
-- the order of rows written at the same time.
--
-- The app keeps three kinds of record in the Store's append-only riskAssessments
-- collection besides a deal's or a party's risk assessment
-- (packages/core/src/platform/dealer.ts, programme-records.ts):
--
--   - a supplier due diligence file entry: subject_type 'supplier_file',
--     subject 'supplier:<party uuid>', rating 'none';
--   - a compliance programme record (business risk assessment, policy,
--     training): subject_type 'programme', subject 'business',
--     'policy:<topic>' or 'course:<id>', rating 'none' or the sign-off's
--     overall rating;
--   - an engagement entry of a corporate service provider or auditor
--     (packages/core/src/platform/engagement.ts): subject_type 'engagement',
--     subject 'engagement:<deal uuid>', rating 'none'.
--
-- The M2 schema had subject_type as the closed set (deal, party), subject_id as
-- a uuid and rating as (low, medium, high), so none of them could be written:
-- the Postgres store refused them. This migration:
--
--   1. makes subject_type and rating text with a check per kind, adds
--      subject_ref for a subject that is not a deal or party row, and
--      subject_key, the one subject a row is listed by (generated);
--   2. keeps the subject check (IL004): a deal or party must exist in the
--      organisation, and so must the party a supplier file is about and the
--      deal an engagement entry is about;
--   3. counts a supplier file as evidence against its party, and an
--      engagement entry against its deal, so neither can be deleted (IL005);
--   4. adds append_seq, set by the database in the order rows are appended.
--      The store lists rows by created_at and then by append_seq. created_at
--      is now(), the start of the writing transaction, so two rows can carry
--      the same time, and a tie broken by the random id could put an earlier
--      check after a later one. The app reads the last entry of a supplier
--      file step as its current state. The party rating guard breaks the
--      same tie the same way (section 4).
--
-- Nothing here widens what any role may read or write. The table stays
-- append-only (the guard from 20261208100200_integrity.sql still refuses every
-- update and delete), officer material stays behind the same policies, and
-- authenticated gets no new insert column: only the server writes these kinds.

-- ---------------------------------------------------------------------------
-- 1. Kinds of record
-- ---------------------------------------------------------------------------

drop trigger risk_assessments_subject_in_org on public.risk_assessments;
drop index public.risk_assessments_subject_idx;

alter table public.risk_assessments alter column subject_type type text using subject_type::text;
alter table public.risk_assessments alter column rating type text using rating::text;
alter table public.risk_assessments alter column subject_id drop not null;
alter table public.risk_assessments add column subject_ref text;
alter table public.risk_assessments
  add column subject_key text generated always as (coalesce(subject_id::text, subject_ref)) stored;
alter table public.risk_assessments
  add column append_seq bigint generated always as identity;

alter table public.risk_assessments add constraint risk_assessments_kind check (
  (subject_type in ('deal', 'party')
    and subject_id is not null and subject_ref is null
    and rating in ('low', 'medium', 'high'))
  or (subject_type = 'supplier_file'
    and subject_id is null
    and subject_ref ~ '^supplier:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and rating = 'none')
  or (subject_type = 'engagement'
    and subject_id is null
    and subject_ref ~ '^engagement:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and rating = 'none')
  or (subject_type = 'programme'
    and subject_id is null
    and subject_ref ~ '^(business|(policy|course):[^[:cntrl:]]{1,160})$'
    and rating in ('none', 'low', 'medium', 'high'))
);

comment on column public.risk_assessments.subject_ref is
  'The subject of a supplier file (supplier:<party id>) or a programme record (business, policy:<topic>, course:<id>). Null for a deal or party.';
comment on column public.risk_assessments.subject_key is
  'subject_id or subject_ref: the subject the store lists a row by.';
comment on column public.risk_assessments.append_seq is
  'The order rows were appended in. Set by the database. Breaks a tie of equal created_at.';

create index risk_assessments_subject_idx
  on public.risk_assessments (org_id, subject_type, subject_key, created_at desc, append_seq desc);

-- ---------------------------------------------------------------------------
-- 2. The subject exists in the organisation (IL004)
-- ---------------------------------------------------------------------------

create function app.risk_assessments_check_subject() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.subject_type in ('deal', 'party') then
    if not app.subject_in_org(new.org_id, new.subject_type, new.subject_id) then
      raise exception 'The % this row is about does not exist in its organisation', new.subject_type
        using errcode = 'IL004';
    end if;
  elsif new.subject_type = 'supplier_file' then
    if not app.subject_in_org(new.org_id, 'party', substr(new.subject_ref, 10)::uuid) then
      raise exception 'The supplier this file is about does not exist in its organisation'
        using errcode = 'IL004';
    end if;
  elsif new.subject_type = 'engagement' then
    if not app.subject_in_org(new.org_id, 'deal', substr(new.subject_ref, 12)::uuid) then
      raise exception 'The engagement this entry is about does not exist in its organisation'
        using errcode = 'IL004';
    end if;
  end if;
  return new;
end
$$;

create trigger risk_assessments_subject_in_org
  after insert or update of subject_type, subject_id, subject_ref on public.risk_assessments
  for each row execute function app.risk_assessments_check_subject();
alter table public.risk_assessments enable always trigger risk_assessments_subject_in_org;

revoke execute on function app.risk_assessments_check_subject() from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3. A supplier file or an engagement entry is evidence against its subject (IL005)
-- ---------------------------------------------------------------------------

create or replace function app.reject_delete_with_evidence() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  what text := tg_argv[0];
begin
  if exists (select 1 from public.decisions x where x.org_id = old.org_id and x.subject_type::text = what and x.subject_id = old.id)
    or exists (select 1 from public.risk_assessments x where x.org_id = old.org_id and x.subject_type = what and x.subject_id = old.id)
    or (what = 'party' and exists (
      select 1 from public.risk_assessments x
      where x.org_id = old.org_id and x.subject_type = 'supplier_file' and x.subject_ref = 'supplier:' || old.id::text))
    or (what = 'deal' and exists (
      select 1 from public.risk_assessments x
      where x.org_id = old.org_id and x.subject_type = 'engagement' and x.subject_ref = 'engagement:' || old.id::text))
    or exists (select 1 from public.enhanced_checks x where x.org_id = old.org_id and x.subject_type::text = what and x.subject_id = old.id)
    or exists (select 1 from public.retention_events x where x.org_id = old.org_id and x.subject_type::text = what and x.subject_id = old.id)
    or exists (select 1 from public.legal_holds x where x.org_id = old.org_id and x.subject_type::text = what and x.subject_id = old.id)
    or exists (select 1 from public.files x where x.org_id = old.org_id and x.subject_type::text = what and x.subject_id = old.id)
    or exists (select 1 from public.events x where x.org_id = old.org_id and x.subject_type = what and x.subject_id = old.id)
  then
    raise exception 'This % has evidence recorded against it and cannot be deleted', what
      using errcode = 'IL005';
  end if;
  return old;
end
$$;

-- ---------------------------------------------------------------------------
-- 4. A party's rating is judged against the last appended assessment
-- ---------------------------------------------------------------------------
--
-- parties_rating_guard (20261209100000_store_alignment.sql) took "the latest"
-- assessment by created_at and then by id. Two assessments written in one
-- transaction carry the same created_at, so the random id decided which one
-- the guard read: an earlier, higher officer's rating could let the party show
-- more than the last assessment says (review, 9 December 2026). It now breaks
-- the tie by append_seq, as the store does.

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
  select ra.rating::public.risk_rating into latest
  from public.risk_assessments ra
  where ra.org_id = new.org_id and ra.subject_type = 'party' and ra.subject_id = new.id
  order by ra.created_at desc, ra.append_seq desc
  limit 1;
  if latest is null or new.risk_rating > latest then
    raise exception 'A risk rating comes from a risk assessment and never says more than it'
      using errcode = 'IL003';
  end if;
  return new;
end
$$;
