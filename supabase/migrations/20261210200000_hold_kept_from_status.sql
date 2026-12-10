-- A hold is kept off the status column (tipping off, CLAUDE.md rule 3).
--
-- Before: after an officer recorded a hold the app wrote `on_hold` to the
-- deal or party. Agents read the status of their own deals and parties
-- (deals_select, parties_select), so through the Data API, or any route that
-- runs SQL as the agent, they read the raw `on_hold` while the app showed
-- them "With compliance". docs/SUPABASE.md asked the owner to turn the Data
-- API off to close that route. This migration closes it in the schema, so it
-- holds whatever the project's settings are.
--
-- After:
--   1. public.status_holds holds one row per deal or party on hold. Only
--      those who read the organisation's decisions read it (app.can_read_org,
--      the same rule as decisions_select): owner, admin, officer, deputy
--      officer, viewer, an assigned managed officer, and emergency access.
--      Agents, developers and platform staff read nothing of it. Nobody
--      signed in writes it; only the trigger below does.
--   2. Writing `on_hold` to deals.status or parties.status never stores it.
--      A trigger records the hold in status_holds and leaves the visible
--      status as it was. When it was an outcome (approved, completed,
--      cleared, declined, exited) it becomes `with_compliance`, the word the
--      app already showed outside compliance during a hold, so a held deal
--      never reads as cleared. A check refuses a stored `on_hold` for every
--      role, in case the trigger is ever switched off.
--   3. Writing any other status ends the hold when the server or someone
--      who may decide writes it, as overwriting `on_hold` did before. Nobody
--      else ends a hold: an agent who writes a new status to their deal or
--      party changes the word they read, and the hold stands (CLAUDE.md rule
--      1; review, 10 December 2026: before, any new word from the agent
--      deleted the officer's hold). Nothing they can see tells them so.
--   4. Only someone who may decide (app.can_decide) or the server (no signed
--      in person) may place a hold. The refusal does not depend on whether a
--      hold exists, so it tells an agent nothing.
--   5. app.status_as_seen(kind, id, status) gives `on_hold` back to whoever
--      may read the hold row under row-level security, and the stored word to
--      everyone else. It runs as the caller (security invoker), so it is the
--      same rule as the table. The Postgres store reads status through it
--      (packages/db/src/postgres-store.ts). It is volatile so that it sees the
--      row the trigger wrote in the same statement (an UPDATE ... RETURNING).
--   6. Review, 10 December 2026: the status rules no longer tell anyone who
--      may not decide which kind of refusal it was. Before, an agent could
--      write `exited` to their deal and see it accepted only after an exit,
--      and any other word was refused with a message naming the exit or the
--      decline, though the app shows both as declined. Now `exited` written
--      by someone signed in who may not decide is refused with the answer
--      any unmatched outcome gets, whatever the decisions are, and
--      app.status_needs_decision gives one message for a decline and an
--      exit. An agent may still write approved, completed or cleared after a
--      decision to proceed, and declined after a decline or an exit, which
--      tells them nothing the status did not. The app writes `exited` only
--      through the officer's decision.

create table public.status_holds (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations (id),
  subject_type public.subject_kind not null,
  subject_id uuid not null,
  created_at timestamptz not null default now(),
  constraint status_holds_one_per_subject unique (subject_type, subject_id)
);
create index status_holds_org_idx on public.status_holds (org_id);

comment on table public.status_holds is
  'Deals and parties an officer holds. Read by those who read decisions; written only by app.keep_hold_off_status.';

alter table public.status_holds enable row level security;
alter table public.status_holds force row level security;

revoke all on table public.status_holds from public, anon, authenticated, service_role;
grant select on table public.status_holds to authenticated;
-- The server's role keeps the rights it holds on every other table; the app
-- never writes this table itself (the trigger does).
grant select, insert, update, delete on table public.status_holds to service_role;

create policy status_holds_select on public.status_holds
  for select to authenticated
  using (app.can_read_org(org_id));

create trigger status_holds_org_id_fixed before update of org_id on public.status_holds
  for each row when (old.org_id is distinct from new.org_id) execute function app.reject_org_change();
alter table public.status_holds enable always trigger status_holds_org_id_fixed;
create trigger status_holds_id_fixed before update of id on public.status_holds
  for each row when (old.id is distinct from new.id) execute function app.reject_id_change();
alter table public.status_holds enable always trigger status_holds_id_fixed;

create function app.keep_hold_off_status() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  kind public.subject_kind := tg_argv[0]::public.subject_kind;
begin
  -- `exited` comes only from compliance (6 below).
  -- Only on UPDATE: row-level security has already chosen the rows, and a
  -- new row has no decisions to ask about.
  if tg_op = 'UPDATE' and new.status = 'exited'
     and new.status is distinct from old.status
     and (select auth.uid()) is not null and not app.can_decide(new.org_id) then
    raise exception 'Status % needs a recorded decision that matches it', new.status
      using errcode = 'IL003';
  end if;
  if new.status = 'on_hold' then
    if (select auth.uid()) is not null and not app.can_decide(new.org_id) then
      raise exception 'Only compliance places a hold'
        using errcode = '42501';
    end if;
    insert into public.status_holds (org_id, subject_type, subject_id)
    values (new.org_id, kind, new.id)
    on conflict (subject_type, subject_id) do nothing;
    if tg_op = 'INSERT' or old.status in ('approved', 'completed', 'cleared', 'declined', 'exited', 'on_hold') then
      new.status := 'with_compliance';
    else
      new.status := old.status;
    end if;
  elsif tg_op = 'UPDATE' and (
    (select auth.uid()) is null
    or app.can_decide(new.org_id)
  ) then
    delete from public.status_holds h
    where h.subject_type = kind and h.subject_id = new.id;
  end if;
  return new;
end
$$;

-- Before triggers fire in name order; this one only needs to run before the
-- row is stored, and the after trigger status_needs_decision then sees the
-- visible word.
create trigger deals_keep_hold_off_status before insert or update of status on public.deals
  for each row execute function app.keep_hold_off_status('deal');
alter table public.deals enable always trigger deals_keep_hold_off_status;

create trigger parties_keep_hold_off_status before insert or update of status on public.parties
  for each row execute function app.keep_hold_off_status('party');
alter table public.parties enable always trigger parties_keep_hold_off_status;

create function app.status_as_seen(p_kind public.subject_kind, p_id uuid, p_status text) returns text
language sql volatile security invoker set search_path = ''
as $$
  select case
    when exists (select 1 from public.status_holds h where h.subject_type = p_kind and h.subject_id = p_id) then 'on_hold'
    else p_status
  end
$$;

revoke execute on function app.keep_hold_off_status() from public, anon, authenticated, service_role;
revoke execute on function app.status_as_seen(public.subject_kind, uuid, text) from public, anon;
grant execute on function app.status_as_seen(public.subject_kind, uuid, text) to authenticated, service_role;

-- Holds already written as a status move to the table. The visible word
-- becomes with_compliance (the trigger above records no hold for it).
create temporary table held_now (org_id uuid, subject_type public.subject_kind, subject_id uuid);
insert into held_now select org_id, 'deal', id from public.deals where status = 'on_hold';
insert into held_now select org_id, 'party', id from public.parties where status = 'on_hold';
update public.deals set status = 'with_compliance' where status = 'on_hold';
update public.parties set status = 'with_compliance' where status = 'on_hold';
insert into public.status_holds (org_id, subject_type, subject_id)
select org_id, subject_type, subject_id from held_now
on conflict (subject_type, subject_id) do nothing;
drop table held_now;

alter table public.deals add constraint deals_status_never_on_hold check (status <> 'on_hold');
alter table public.parties add constraint parties_status_never_on_hold check (status <> 'on_hold');

-- One message for a decline and an exit (6 above). The rules are those of
-- 20261209100000_store_alignment.sql, unchanged.
create or replace function app.status_needs_decision() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  latest text;
  wanted text := new.status::text;
  ok boolean;
begin
  if tg_op = 'UPDATE' and new.status = old.status then
    return null;
  end if;
  latest := app.latest_decision(new.org_id, tg_argv[0]::public.subject_kind, new.id)::text;

  if (latest = 'decline' and wanted <> 'declined')
     or (latest = 'exit_relationship' and wanted not in ('exited', 'declined')) then
    raise exception 'The status changes only when an officer records another decision'
      using errcode = 'IL003';
  end if;

  if wanted not in ('approved', 'completed', 'cleared', 'declined', 'exited') then
    return null;
  end if;
  ok := case
    when wanted in ('approved', 'completed', 'cleared') then latest in ('proceed', 'proceed_after_enhanced_checks')
    when wanted = 'declined' then latest in ('decline', 'exit_relationship')
    when wanted = 'exited' then latest = 'exit_relationship'
  end;
  if ok is not true then
    raise exception 'Status % needs a recorded decision that matches it', wanted
      using errcode = 'IL003';
  end if;
  return null;
end
$$;
