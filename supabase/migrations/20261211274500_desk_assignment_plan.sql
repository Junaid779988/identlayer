-- Trusts leftovers pass (11 December 2026): the plan a client was on when a
-- desk officer was assigned to it.
--
-- /admin/desks marks a desk assignment whose client is on a self-serve plan
-- (copy pass). It read the client's plan as it is today, so a client that
-- moved plans after the naming changed the mark on an assignment made
-- earlier. The plan is now recorded with the assignment row, from core
-- `managedServicePlan` (the live subscription's `managedService`, else the
-- plan chosen at setup), and read back from the row.
--
-- The value is written once, when the row is made, and never changed
-- (IL001, as for every append-only record): changing an assignment from
-- assisting to named, or back, keeps it, and the change's own event carries
-- the plan at that moment in its payload hash. Rows made before this
-- migration keep null: the page says the plan was not recorded, never today's
-- plan in its place. Only the server writes the table (no write policy).

alter table public.managed_assignments
  add column client_plan text check (client_plan in ('managed', 'self_serve', 'unknown'));

create function app.managed_assignments_plan_once() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.client_plan is distinct from old.client_plan then
    raise exception 'The plan recorded with an assignment is never changed' using errcode = 'IL001';
  end if;
  return new;
end
$$;

revoke execute on function app.managed_assignments_plan_once() from public, anon, authenticated;

create trigger managed_assignments_plan_once
  before update on public.managed_assignments
  for each row execute function app.managed_assignments_plan_once();
alter table public.managed_assignments enable always trigger managed_assignments_plan_once;
