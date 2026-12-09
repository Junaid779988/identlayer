-- identlayer: officers write their own records on a store bound to them; the
-- platform's acceptance id cannot be squatted; the second factor recovery log
-- is the app's alone; officers write a party's rating; buyer file renditions;
-- the owner chooses the sector on their own store (Supabase gaps, 9 December
-- 2026).
--
-- ---------------------------------------------------------------------------
-- 1. Supplier files, programme records and engagement entries, as the officer
-- ---------------------------------------------------------------------------
--
-- 20261209110000_append_order.sql lets risk_assessments hold three kinds of
-- record besides a deal's or a party's assessment, and kept them to the
-- server: authenticated held no insert on subject_ref. In supabase mode an
-- officer's use-cases run on a store bound to them (as authenticated), so an
-- officer could not save a supplier check, a programme record or an
-- engagement entry at all.
--
-- Who writes each kind in the app (apps/compliance/src/server/usecases):
--
--   supplier_file  openSupplierFile, recordSupplierOrigin, addCustodyDocument,
--                  recordSupplierCheck: an officer or deputy of the dealer, or
--                  an assigned managed officer (requireOfficerHere)
--   engagement     assessEngagementRisk (requireOfficerHere),
--                  recordEngagementRedFlag and confirmEngagementControl
--                  (requireNamedOfficer)
--   programme      drafts, policy versions, courses, completions
--                  (requireOfficerHere); a business risk sign-off, the only
--                  programme row with a rating, by the named officer
--                  (requireNamedOfficer)
--
-- So: authenticated may now insert subject_ref, and the insert policy says per
-- kind who may write it. Least privilege:
--
--   - every kind still needs app.is_officer (officer or deputy of a
--     brokerage-type organisation, or an assigned managed officer, at aal2):
--     owners, admins, agents, viewers, developers, platform staff and the
--     anonymous role write none of them;
--   - a deal or party assessment names a row and no subject_ref (unchanged);
--   - a supplier file, an engagement entry or a programme record names no row
--     and carries rating 'none', except a programme sign-off;
--   - a programme row with a rating (the business risk sign-off) needs
--     app.can_decide: the officer, a deputy or the named managed officer, not
--     an officer who is only assigned. The app also checks that the approval
--     names the officer (requireNamedOfficer); the database cannot read that
--     rule, so it stays the app's.
--
-- The kind check (risk_assessments_kind), the subject check (IL004) and the
-- append-only guard are unchanged and apply to every role.

grant insert (subject_ref) on public.risk_assessments to authenticated;

drop policy risk_assessments_insert on public.risk_assessments;
create policy risk_assessments_insert on public.risk_assessments
  for insert to authenticated
  with check (
    app.is_officer(org_id)
    and (
      (subject_type in ('deal', 'party') and subject_ref is null)
      or (subject_type in ('supplier_file', 'engagement') and subject_id is null and rating = 'none')
      or (subject_type = 'programme' and subject_id is null and rating = 'none')
      or (subject_type = 'programme' and subject_id is null and rating <> 'none' and app.can_decide(org_id))
    )
  );

-- ---------------------------------------------------------------------------
-- 2. The id of the platform's acceptance cannot be taken by an upload
-- ---------------------------------------------------------------------------
--
-- The platform accepts an upload by appending a row whose id is
-- approvedRowId(<upload id>) (packages/core/src/platform/account.ts): a
-- name-based uuid built from SHA-256, always of version 5. An owner writing
-- straight to the database (their own token through the Data API, or a store
-- bound to them reached around the app's guard) could upload a second row
-- whose id is the acceptance id of the first, so the platform's acceptance of
-- the first then failed on the primary key. The app refused it
-- (guardAccountRecords); the database did not, because it cannot recompute
-- every possible acceptance id.
--
-- Now an upload (approved_at is null) may never carry a version 5 uuid, for
-- any role. The app's uploads are random (version 4), and every acceptance id
-- is version 5, so the two can never meet, whatever ids an owner picks.

alter table public.officer_approvals add constraint officer_approvals_upload_id_not_acceptance
  check (approved_at is not null or substr(id::text, 15, 1) <> '5');

comment on constraint officer_approvals_upload_id_not_acceptance on public.officer_approvals is
  'An upload never takes a version 5 uuid: those are the ids of the platform''s acceptances (approvedRowId).';

-- ---------------------------------------------------------------------------
-- 3. The second factor recovery log is written by the app only
-- ---------------------------------------------------------------------------
--
-- A person who lost their authenticator app asks for a reset, and another
-- owner of the organisation approves it (apps/compliance/src/server/usecases/
-- secondFactorReset.ts). The app writes both steps to the event chain as the
-- service role and reads them back to decide whether a reset is waiting. No
-- signed-in person may write these kinds straight to the database, so nobody
-- can forge a request for someone else, an approval, or a completed reset.

drop policy events_insert on public.events;
create policy events_insert on public.events
  for insert to authenticated
  with check (
    actor = (select auth.uid())::text
    and kind not in ('officer_approval.approved', 'organisation.suspended', 'organisation.read_only', 'organisation.reinstated')
    and kind not like 'officer\_approval.returned.%'
    and kind not like 'second\_factor.%'
    and (
      app.is_officer(org_id)
      or app.has_brokerage_role(org_id, array['owner']::public.membership_role[])
      or (
        not officer_only
        and (
          app.has_org_role(org_id, array['owner', 'admin']::public.membership_role[])
          or app.agent_sees_subject(org_id, subject_type, subject_id)
        )
      )
    )
  );

-- ---------------------------------------------------------------------------
-- 4. The rating everyone may see, written by the officer who assessed it
-- ---------------------------------------------------------------------------
--
-- After a risk assessment the app writes the rating everyone may see to
-- parties.risk_rating (assessPartyRisk, assessEngagementRisk:
-- assessmentVisibleToAll). authenticated held no update on that column, so on
-- a store bound to the officer every risk assessment failed after its row was
-- written (found by running the use-cases on the bound store).
--
-- The column is now granted for update, and the rating guard (IL003, which
-- already refuses a rating with no assessment or above the latest one) also
-- refuses a change from any signed-in person who is not an officer: an agent
-- may update the parties on their deals, but never their rating, not even
-- lower. The service role (the app's own server identity) is unchanged.

grant update (risk_rating) on public.parties to authenticated;

create or replace function app.parties_rating_guard() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  latest public.risk_rating;
begin
  if tg_op = 'UPDATE' and new.risk_rating is not distinct from old.risk_rating then
    return new;
  end if;
  if tg_op = 'INSERT' and new.risk_rating is null then
    return new;
  end if;
  if (select auth.uid()) is not null and not app.is_officer(new.org_id) then
    raise exception 'Only an officer writes a party''s risk rating'
      using errcode = '42501';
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

-- ---------------------------------------------------------------------------
-- 5. A buyer file's PDF is an issued file about the buyer file
-- ---------------------------------------------------------------------------
--
-- See 20261209130000_buyer_file_rendition_kind.sql. A rendition is about a
-- buyer file of the same organisation (subject_type 'file'), is read by
-- exactly those who may read that buyer file (the officer, the agent of the
-- deal, a developer it is shared with), and is append-only like every issued
-- file. Nothing else may be about a file.

alter table public.files drop constraint files_check;
alter table public.files add constraint files_check check (
  (kind = 'inspection_pack') = (subject_type = 'organisation')
  and (kind = 'buyer_file_pdf') = (subject_type = 'file')
);

create or replace function app.subject_in_org(p_org uuid, p_subject_type text, p_subject_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select case p_subject_type
    when 'deal' then exists (select 1 from public.deals d where d.id = p_subject_id and d.org_id = p_org)
    when 'party' then exists (select 1 from public.parties p where p.id = p_subject_id and p.org_id = p_org)
    when 'organisation' then p_subject_id = p_org
    when 'file' then exists (select 1 from public.files f where f.id = p_subject_id and f.org_id = p_org and f.kind = 'buyer_file')
    else false
  end
$$;

create or replace function app.can_read_file(
  p_org uuid,
  p_file uuid,
  p_kind public.file_kind,
  p_subject_type public.file_subject_kind,
  p_subject_id uuid
) returns boolean
language sql stable security definer set search_path = ''
as $$
  select case p_kind
    -- An inspection pack holds reports. Officer-only, and never shared.
    when 'inspection_pack' then app.can_read_reports(p_org)
    -- A rendition is read by whoever may read the buyer file it renders.
    when 'buyer_file_pdf' then p_subject_type = 'file' and app.can_read_file(p_subject_id)
    else app.can_read_org(p_org)
      or app.agent_sees_subject(p_org, p_subject_type::text, p_subject_id)
      or app.file_shared_with_me(p_file)
  end
$$;

-- ---------------------------------------------------------------------------
-- 6. The owner chooses the sector during onboarding, on their own store
-- ---------------------------------------------------------------------------
--
-- chooseSector (apps/compliance/src/server/usecases/onboarding.ts) writes
-- organisations.sector_pack_ids, and authenticated held no update on that
-- column, so in supabase mode an owner could not finish onboarding. The use
-- case offers one sector, real estate brokerage, so a signed-in person may set
-- exactly that and nothing else. And only while none is chosen: an owner never
-- moves an organisation already working under a sector (a dealer, a provider)
-- onto another sector's rules. The organisations_update policy already
-- keeps the write to an owner or admin of the organisation. The server role
-- (seeds, the platform) is not limited by this guard.

grant update (sector_pack_ids) on public.organisations to authenticated;

create function app.organisations_sector_guard() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.sector_pack_ids is not distinct from old.sector_pack_ids then
    return new;
  end if;
  if (select auth.uid()) is not null and new.sector_pack_ids <> array['ae.real_estate']::text[] then
    raise exception 'This sector is not available' using errcode = '42501';
  end if;
  -- Chosen once: a signed-in person never moves an organisation that already
  -- works under a sector's rules onto another sector.
  if (select auth.uid()) is not null and cardinality(old.sector_pack_ids) > 0 then
    raise exception 'The sector is already chosen' using errcode = '42501';
  end if;
  return new;
end
$$;

revoke execute on function app.organisations_sector_guard() from public, anon, authenticated;

create trigger organisations_sector_guard
  before update of sector_pack_ids on public.organisations
  for each row execute function app.organisations_sector_guard();
