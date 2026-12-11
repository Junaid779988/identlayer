-- identlayer: the owner's ZIP is for the owner's own pack, for every role
-- (shares leftovers pass, 11 December 2026). CLAUDE.md rule 1, a named
-- officer decides, and rule 2, evidence is append-only.
--
-- A brokerage's owner may export an inspection pack without deciding for the
-- organisation (question 180). Their ZIP must be of a pack they wrote: a
-- download reads a pack's latest ZIP (openZip in inspection.ts), so a ZIP the
-- owner added to an officer's pack would take that pack's download away
-- (20261210270000_owner_inspection_pack.sql, app.is_own_pack). That rule
-- lived only in the insert policy files_insert, which row-level security
-- applies to signed-in people. The service role, which writes in the name of
-- the person it gives as created_by (app.files_pack_by_decider,
-- 20261211193000_buyer_file_rows_by_decider.sql), and a database
-- administrator's session met only the trigger, which let an owner who does
-- not decide write a ZIP of any pack of the organisation.
--
-- Here the trigger asks the same of everyone: a person who does not decide
-- for the organisation now and is let through as its owner writes a ZIP only
-- of an inspection pack of the organisation whose created_by is that person
-- (IL002, as the trigger's other refusals). A person who decides now is not
-- changed (the policy lets them ZIP any pack too). Everything else in the
-- function is as in 20261211193000_buyer_file_rows_by_decider.sql. The local
-- store has held the same rule since the shares pass (core local-store.ts).

create or replace function app.files_pack_by_decider() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  person uuid := coalesce((select auth.uid()), new.created_by);
  pack boolean := new.kind in ('inspection_pack', 'inspection_pack_zip');
begin
  if tg_when = 'BEFORE' then
    perform app.lock_deciders(new.org_id);
    return new;
  end if;
  if person is null then
    if pack then
      raise exception 'An inspection pack must name the person who exported it' using errcode = 'IL002';
    end if;
    raise exception 'A buyer file must name the person who issued it' using errcode = 'IL002';
  end if;
  if app.decides_for(new.org_id, person) then
    return null;
  end if;
  if pack and app.owns_brokerage(new.org_id, person) then
    if new.kind = 'inspection_pack_zip' and not exists (
      select 1 from public.files f
      where f.id = new.subject_id and f.org_id = new.org_id and f.kind = 'inspection_pack' and f.created_by = person
    ) then
      raise exception 'An owner who does not decide exports the ZIP of a pack they wrote only'
        using errcode = 'IL002';
    end if;
    return null;
  end if;
  if pack then
    raise exception 'An inspection pack is exported by someone who may decide for the organisation now, or its owner'
      using errcode = 'IL002';
  end if;
  raise exception 'A buyer file is issued by someone who may decide for the organisation now'
    using errcode = 'IL002';
end
$$;
