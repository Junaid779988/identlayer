-- Trusts leftovers pass (11 December 2026): a rendition's subject is not
-- looked up for a person the insert policy refuses anyway.
--
-- app.files_rendition_subject (20261209150100_bound_store_coverage.sql)
-- refuses a buyer file's PDF or a pack's ZIP whose subject is not a file of
-- the right kind in the row's organisation (IL004). It runs as a BEFORE
-- trigger, and Postgres checks an insert policy's WITH CHECK after BEFORE
-- triggers. So a signed-in person outside an organisation, inserting a row
-- that names that organisation, was told IL004 when the file id did not
-- exist there and 42501 (the policy) when it did: they could learn whether a
-- file id exists in another organisation.
--
-- The trigger now first asks what the policy asks of the person
-- (files_insert, 20261211193000_buyer_file_rows_by_decider.sql: someone who
-- decides for the organisation now, or its brokerage owner). For a signed-in
-- person who is neither, it looks nothing up and lets the policy refuse the
-- row (42501), whatever the id. Anyone the policy may let in still gets IL004
-- alike for a missing id, a file of another kind and another organisation's
-- file. The service role (no signed-in person) is held to the rule as before.
-- The trigger stays BEFORE: as an AFTER trigger the RETURNING read's policy
-- would refuse a missing subject first, with 42501, and the stores read
-- IL004 as the rendition refusal (RenditionSubjectError).

create or replace function app.files_rendition_subject() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  wanted public.file_kind;
begin
  -- Any other pairing of kind and subject is files_check's to refuse (23514).
  if new.subject_type <> 'file' or new.kind not in ('buyer_file_pdf', 'inspection_pack_zip') then
    return new;
  end if;
  -- A signed-in person the insert policy refuses learns nothing about the subject.
  if (select auth.uid()) is not null
     and not app.can_decide(new.org_id)
     and not app.has_brokerage_role(new.org_id, array['owner']::public.membership_role[]) then
    return new;
  end if;
  wanted := case new.kind
    when 'buyer_file_pdf' then 'buyer_file'::public.file_kind
    else 'inspection_pack'::public.file_kind
  end;
  if not exists (
    select 1 from public.files f where f.id = new.subject_id and f.org_id = new.org_id and f.kind = wanted
  ) then
    raise exception 'A file of this kind is about a file of another kind' using errcode = 'IL004';
  end if;
  return new;
end
$$;

revoke execute on function app.files_rendition_subject() from public, anon, authenticated;
