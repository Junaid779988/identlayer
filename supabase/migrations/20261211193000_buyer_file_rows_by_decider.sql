-- identlayer: the buyer file rows by the decider (review of the dbwrites pass,
-- 11 December 2026). CLAUDE.md rule 1, "a named officer decides", in the data
-- layer.
--
-- 20261211190000_remaining_decider_writes.sql made file.issued, file.shared
-- and file.share_withdrawn deciding kinds: issuing a buyer file attests to a
-- developer that the named officer's decision cleared the buyer, and sharing
-- it discloses that record outside the brokerage (brief 8: only with the
-- buyer's consent). But the rows those events describe were still checked by
-- membership only: files_insert let any officer of the brokerage write a
-- buyer file or its PDF (app.is_officer), and shares_insert let any officer
-- share one (app.is_officer). An officer the accepted approval does not name,
-- or anyone while a newer upload waits (question 283), wrote the file and the
-- share through the Data API with their own access token and no event at all,
-- and the developer read the file (app.file_shared_with_me reads the share
-- row). The service role could write either in the name of anyone.
--
-- From here, as decisions_guard and the inspection pack already do, for every
-- role:
--   - a buyer file and its PDF name the person who issued them (the
--     signed-in person, or created_by), and that person decides for the
--     organisation now (app.decides_for), or the write is refused (IL002);
--   - a share names the person who shared it (shared_by), and that person
--     decides now (IL002).
-- Both take the organisation's decider lock (app.lock_deciders) before the row
-- is written and read the rule after it, as every other decider write does.
-- The insert policies ask app.can_decide too, so a person the rule refuses
-- reads the same refusal as anyone the policy refuses.
--
-- Nothing here changes who reads what. Files and shares stay append-only.

-- 1. Files: every kind names its person, whoever writes it. Packs keep their
-- rule (the decider or the brokerage's owner, question 180); a buyer file and
-- its PDF are the decider's only.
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

drop policy files_insert on public.files;
create policy files_insert on public.files
  for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and (
      app.can_decide(org_id)
      or (
        app.has_brokerage_role(org_id, array['owner']::public.membership_role[])
        and (
          kind = 'inspection_pack'
          or (kind = 'inspection_pack_zip' and subject_type = 'file' and app.is_own_pack(org_id, subject_id))
        )
      )
    )
  );

-- 2. Shares: the person who shares decides now, whoever writes the row.
create function app.shares_by_decider() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_when = 'BEFORE' then
    perform app.lock_deciders(new.org_id);
    return new;
  end if;
  perform app.require_decider(new.org_id, new.shared_by, 'A buyer file shared with a developer');
  return null;
end
$$;
revoke execute on function app.shares_by_decider() from public;

create trigger shares_decider_lock
  before insert on public.shares
  for each row execute function app.shares_by_decider();
create trigger shares_decider_guard
  after insert on public.shares
  for each row execute function app.shares_by_decider();
alter table public.shares enable always trigger shares_decider_lock;
alter table public.shares enable always trigger shares_decider_guard;

drop policy shares_insert on public.shares;
create policy shares_insert on public.shares
  for insert to authenticated
  with check (shared_by = (select auth.uid()) and app.can_decide(org_id));
