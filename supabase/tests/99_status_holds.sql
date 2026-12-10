-- A hold is kept off the status column (20261210200000_hold_kept_from_status.sql).
-- An agent reads the same row of their deal before and after an officer's
-- hold, by any query, at either assurance level; the hold lives in
-- status_holds, which they cannot read or write; those who read decisions see
-- on_hold through app.status_as_seen. Rolled back at the end.

begin;

do $$
declare
  org uuid := tests.id('a');
  deal1 uuid := tests.id('a.deal1');
  deal2 uuid := tests.id('a.deal2');
  buyer1 uuid := tests.id('a.buyer1');
  before_row jsonb;
  after_row jsonb;
  p text;
  aal text;
begin
  -- The fixture put the owner of company 1 on hold. Nothing anywhere stores on_hold.
  perform tests.ok((select count(*) from public.status_holds where subject_id = tests.id('a.ubo1')) = 1, 'the fixture''s hold is in status_holds');
  perform tests.ok((select status from public.parties where id = tests.id('a.ubo1')) = 'draft', 'and the party keeps the status it had');

  -- The officer holds deal 2 (approved by an earlier file, so it reads with_compliance).
  perform tests.login('a_officer');
  perform tests.lives(format('update public.deals set status = %L where id = %L', 'on_hold', deal2), 'the officer holds deal 2');
  perform tests.logout();
  perform tests.ok((select count(*) from public.deals where status = 'on_hold') = 0, 'no deal stores on_hold');
  perform tests.ok((select count(*) from public.parties where status = 'on_hold') = 0, 'no party stores on_hold');
  perform tests.ok((select count(*) from public.status_holds where subject_id = deal2) = 1, 'the hold of deal 2 is in status_holds');
  perform tests.ok((select status from public.deals where id = deal2) not in ('approved', 'cleared', 'completed', 'on_hold'), 'deal 2 no longer reads as an outcome');

  -- The agent of deal 2 reads no hold, at aal1 and aal2.
  foreach aal in array array['aal1', 'aal2'] loop
    perform tests.login('a_agent2', aal);
    perform tests.ok(tests.rows(format('select 1 from public.deals where id = %L', deal2)) = 1, 'the agent reads their held deal (' || aal || ')');
    perform tests.ok(tests.rows(format('select 1 from public.deals where id = %L and status = %L', deal2, 'on_hold')) = 0, 'its status is not on_hold (' || aal || ')');
    perform tests.ok(tests.rows(format('select 1 from public.deals where id = %L and app.status_as_seen(%L, id, status) = %L', deal2, 'deal', 'on_hold')) = 0,
      'nor as the store reads it (' || aal || ')');
    perform tests.ok(tests.rows('select 1 from public.status_holds') = 0, 'the agent reads no row of status_holds (' || aal || ')');
    perform tests.logout();
  end loop;

  -- Who reads the hold: the same people who read decisions.
  foreach p in array array['a_owner', 'a_admin', 'a_officer', 'a_deputy', 'a_viewer', 'm_officer1'] loop
    perform tests.login(p);
    perform tests.ok(tests.rows(format('select 1 from public.deals where id = %L and app.status_as_seen(%L, id, status) = %L', deal2, 'deal', 'on_hold')) = 1,
      p || ' reads deal 2 as on hold');
    perform tests.logout();
  end loop;
  -- Who does not: agents, developers, other brokerages, platform staff, nobody.
  foreach p in array array['a_agent1', 'a_agent2', 'd_owner', 'd_member', 'b_officer', 'b_owner', 'p_admin', 'nobody'] loop
    perform tests.login(p);
    perform tests.ok(tests.rows(format('select 1 from public.status_holds where org_id = %L', org)) = 0, p || ' reads no hold of brokerage a');
    perform tests.logout();
  end loop;
  perform tests.login('a_officer', 'aal1');
  perform tests.ok(tests.rows('select 1 from public.status_holds') = 0, 'an officer without the second factor reads no hold');
  perform tests.logout();

  -- Nobody signed in writes status_holds, not even the officer.
  foreach p in array array['a_agent1', 'a_officer', 'a_owner'] loop
    perform tests.login(p);
    perform tests.throws(format('insert into public.status_holds (org_id, subject_type, subject_id) values (%L, ''deal'', %L)', org, deal1),
      p || ' cannot add a hold row', '42501');
    perform tests.throws(format('delete from public.status_holds where subject_id = %L', deal2), p || ' cannot take a hold row away', '42501');
    perform tests.throws(format('update public.status_holds set created_at = now() where subject_id = %L', deal2), p || ' cannot change a hold row', '42501');
    perform tests.logout();
  end loop;
  perform tests.become('anon');
  perform tests.throws('select 1 from public.status_holds', 'anon cannot select holds', '42501');
  perform tests.logout();

  -- An agent cannot place a hold, on a held deal or a free one, with the same answer.
  perform tests.login('a_agent1');
  perform tests.throws(format('update public.deals set status = %L where id = %L', 'on_hold', deal1), 'an agent cannot hold their free deal', '42501');
  perform tests.logout();
  perform tests.login('a_agent2');
  perform tests.throws(format('update public.deals set status = %L where id = %L', 'on_hold', deal2), 'and gets the same answer on a held deal', '42501');
  perform tests.logout();

  -- The officer holds deal 1. Its agent reads exactly the same row as before.
  perform tests.login('a_agent1');
  select to_jsonb(d) into before_row from public.deals d where id = deal1;
  perform tests.logout();
  perform tests.login('a_officer');
  perform tests.lives(format('update public.deals set status = %L where id = %L', 'on_hold', deal1), 'the officer holds deal 1');
  perform tests.ok((select app.status_as_seen('deal', id, status) from public.deals where id = deal1) = 'on_hold', 'and reads it as on hold');
  perform tests.logout();
  perform tests.login('a_agent1');
  select to_jsonb(d) into after_row from public.deals d where id = deal1;
  perform tests.logout();
  perform tests.ok(before_row = after_row, 'the agent reads the same deal row before and after the hold');

  -- A party on hold: the agent who added it reads it as it was.
  perform tests.login('a_officer');
  perform tests.lives(format('update public.parties set status = %L where id = %L', 'on_hold', buyer1), 'the officer holds a party');
  perform tests.logout();
  perform tests.ok((select status from public.parties where id = buyer1) <> 'on_hold', 'the party stores no on_hold');
  perform tests.ok((select count(*) from public.status_holds where subject_type = 'party' and subject_id = buyer1) = 1, 'its hold is recorded');

  -- A cleared deal held again reads as with compliance, never as cleared.
  perform tests.become('service_role');
  insert into public.decisions (org_id, subject_type, subject_id, decision, reason, officer_user_id)
  values (org, 'deal', deal1, 'proceed', 'Demo checks complete', tests.id('a_officer'));
  perform tests.lives(format('update public.deals set status = %L where id = %L', 'cleared', deal1), 'cleared after a decision to proceed');
  perform tests.ok((select count(*) from public.status_holds where subject_id = deal1) = 0, 'a new status ends the hold');
  insert into public.decisions (org_id, subject_type, subject_id, decision, reason, officer_user_id)
  values (org, 'deal', deal1, 'hold', 'Demo waiting for a bank letter', tests.id('a_officer'));
  perform tests.lives(format('update public.deals set status = %L where id = %L', 'on_hold', deal1), 'the server writes the hold');
  perform tests.logout();
  perform tests.ok((select status from public.deals where id = deal1) = 'with_compliance', 'a held cleared deal reads with_compliance');
  perform tests.login('a_agent1');
  perform tests.ok(tests.rows(format('select 1 from public.deals where id = %L and status = %L', deal1, 'with_compliance')) = 1, 'and so its agent reads it');
  perform tests.logout();

  -- Writing the same visible word keeps the hold; a status that changes it ends the hold.
  perform tests.login('a_agent1');
  perform tests.lives(format('update public.deals set status = status where id = %L', deal1), 'the agent writes the status they read');
  perform tests.logout();
  perform tests.ok((select count(*) from public.status_holds where subject_id = deal1) = 1, 'and the hold stands');

  -- Only compliance ends a hold. An agent who writes a new status to their held
  -- deal or party changes the word they see, but the hold stands (CLAUDE.md
  -- rule 1: the hold is an officer's decision). Nothing they can see differs.
  perform tests.ok((select count(*) from public.status_holds where subject_id = deal2) = 1, 'deal 2 is still held');
  perform tests.login('a_agent2');
  perform tests.lives(format('update public.deals set status = %L where id = %L', 'draft', deal2), 'the agent of deal 2 writes another status');
  perform tests.logout();
  perform tests.ok((select count(*) from public.status_holds where subject_id = deal2) = 1, 'and the officer''s hold of deal 2 stands');
  perform tests.login('a_officer');
  perform tests.ok((select app.status_as_seen('deal', id, status) from public.deals where id = deal2) = 'on_hold', 'the officer still reads deal 2 as on hold');
  perform tests.logout();
  perform tests.ok((select count(*) from public.status_holds where subject_id = buyer1) = 1, 'the party is still held');
  perform tests.login('a_agent1');
  perform tests.lives(format('update public.parties set status = %L where id = %L', 'in_progress', buyer1), 'the agent who added the party writes another status');
  perform tests.logout();
  perform tests.ok((select count(*) from public.status_holds where subject_id = buyer1) = 1, 'and the party''s hold stands');

  -- The status rules never tell an agent which kind of refusal it was (an exit
  -- reads as declined, 20261209100000_store_alignment.sql). Before this review
  -- an agent could ask the database: writing `exited` worked only after an
  -- exit, and any other word was refused with a message that named the exit.
  perform tests.become('service_role');
  insert into public.decisions (org_id, subject_type, subject_id, decision, reason, officer_user_id)
  values (org, 'deal', deal2, 'exit_relationship', 'Demo exit', tests.id('a_officer'));
  perform tests.lives(format('update public.deals set status = %L where id = %L', 'declined', deal2), 'the server writes declined after an exit');
  perform tests.logout();
  perform tests.login('a_agent2');
  perform tests.throws(format('update public.deals set status = %L where id = %L', 'exited', deal2), 'an agent cannot write exited to learn of an exit', 'IL003');
  perform tests.lives(format('update public.deals set status = %L where id = %L', 'declined', deal2), 'declined, the word they read, still stands');
  begin
    execute format('update public.deals set status = %L where id = %L', 'draft', deal2);
    p := null;
  exception when others then
    get stacked diagnostics p = message_text;
  end;
  perform tests.logout();
  perform tests.ok(p is not null and p not ilike '%exit%' and p not ilike '%decline%', 'and the refusal of another word names no kind of refusal (' || coalesce(p, 'no refusal') || ')');

  -- Even with the trigger off, on_hold is never stored.
  perform tests.throws(
    format('alter table public.deals disable trigger deals_keep_hold_off_status; update public.deals set status = %L where id = %L', 'on_hold', deal1),
    'the status check refuses a stored on_hold', '23514');
end
$$;

rollback;
