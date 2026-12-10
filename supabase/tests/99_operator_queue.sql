-- The operator queue's events (supabase/migrations/20261210190000_operator_queue_events.sql).
--
--   1. Nobody signed in writes an operator.* event, or any event about an
--      operator task: not a platform owner or admin on the platform's chain,
--      not a brokerage's owner or officer on their own.
--   2. One operator.task_done per task on a chain, for every role, the
--      service role and a superuser included.

do $$
declare
  p uuid := tests.id('p');
  a uuid := tests.id('a');
  who text;
  ins text := 'insert into public.events (org_id, subject_type, subject_id, kind, actor, summary, payload_hash, officer_only) values (%L, %L, %L, %L, %L, ''Demo forged entry'', %L, false)';
begin
  foreach who in array array['p_admin', 'p_admin2'] loop
    perform tests.login(who, 'aal2');
    perform tests.lives(format(ins, p, 'organisation', p, 'note.added', tests.id(who), tests.hash('note-' || who)),
      who || ' still writes an ordinary event on the platform''s chain');
    perform tests.throws(format(ins, p, 'operator_task', tests.id('task.' || who), 'operator.task_done', tests.id(who), tests.hash('done-' || who)),
      who || ' cannot record an operator task as done outside the app', '42501');
    perform tests.throws(format(ins, p, 'account', tests.id('a_agent'), 'operator.remove_account', tests.id(who), tests.hash('task-' || who)),
      who || ' cannot add an operator task', '42501');
    perform tests.throws(format(ins, p, 'account', tests.id('a_agent'), 'operator.remove_membership', tests.id(who), tests.hash('member-' || who)),
      who || ' cannot add a membership task', '42501');
    perform tests.throws(format(ins, p, 'operator_task', tests.id('task.' || who), 'note.added', tests.id(who), tests.hash('subject-' || who)),
      who || ' cannot write about an operator task under another kind', '42501');
    perform tests.logout();
  end loop;
  foreach who in array array['a_owner', 'a_officer'] loop
    perform tests.login(who, 'aal2');
    perform tests.throws(format(ins, a, 'operator_task', tests.id('task.' || who), 'operator.task_done', tests.id(who), tests.hash('done-' || who)),
      who || ' cannot write an operator event on their own chain', '42501');
    perform tests.logout();
  end loop;
end
$$;

do $$
declare
  p uuid := tests.id('p');
  ins text := 'insert into public.events (org_id, subject_type, subject_id, kind, actor, summary, payload_hash, officer_only) values (%L, ''operator_task'', %L, ''operator.task_done'', %L, ''Operator task recorded as done'', %L, false)';
begin
  perform tests.become('service_role');
  perform tests.lives(format(ins, p, tests.id('task.once'), tests.id('p_admin'), tests.hash('once-1')),
    'the service role records a task as done');
  perform tests.throws(format(ins, p, tests.id('task.once'), tests.id('p_admin2'), tests.hash('once-2')),
    'the service role cannot record the same task as done twice', '23505');
  perform tests.lives(format(ins, p, tests.id('task.other'), tests.id('p_admin2'), tests.hash('other-1')),
    'another task is recorded as done');
  perform tests.logout();
  perform tests.throws(format(ins, p, tests.id('task.once'), tests.id('p_admin2'), tests.hash('once-3')),
    'nor can a superuser', '23505');
  perform tests.ok(
    (select count(*) from public.events where org_id = p and kind = 'operator.task_done' and subject_id = tests.id('task.once')) = 1,
    'one done event for the task');
end
$$;
