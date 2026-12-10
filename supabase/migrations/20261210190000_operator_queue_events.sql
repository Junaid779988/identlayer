-- identlayer: the operator queue's events are the server's to write (review of
-- the operations pass, 10 December 2026).
--
-- The operator queue (/admin/operator, apps/compliance/src/server/usecases/
-- operatorQueue.ts) reads its tasks from the platform's own chain: an
-- operator.remove_account or operator.remove_membership event recorded by the
-- system port after a failed step, and an operator.task_done event, subject
-- type operator_task, when a platform owner or admin records a task as done.
-- The system port writes all three with the server's connection.
--
--   1. Nobody signed in writes an operator.* event, or any event about an
--      operator task. Before this a platform owner or admin could, through
--      the Data API, add a task in anyone's name or mark one done without
--      the app, under their own id.
--   2. One operator.task_done per task. The use-case read the chain and then
--      wrote, in two steps, so two operators pressing "Record as done" at the
--      same moment both wrote one. The second now breaks
--      events_operator_task_done_once (23505), for every role and isolation
--      level, and the store answers "already recorded as done".
--
-- Nothing is changed or removed: events stay append-only.

drop policy events_insert on public.events;
create policy events_insert on public.events
  for insert to authenticated
  with check (
    actor = (select auth.uid())::text
    and kind not in ('officer_approval.approved', 'organisation.suspended', 'organisation.read_only', 'organisation.reinstated')
    and kind not like 'officer\_approval.returned.%'
    and kind not like 'second\_factor.%'
    and kind not like 'emergency\_access.%'
    and kind not like 'operator.%'
    and subject_type <> 'emergency_access'
    and subject_type <> 'operator_task'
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

create unique index events_operator_task_done_once on public.events (org_id, subject_id)
  where kind = 'operator.task_done';
