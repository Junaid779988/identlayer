-- Review of the store work (9 December 2026): only the platform accepts an
-- officer approval or writes its own events
-- (supabase/migrations/20261209120000_platform_records.sql).

do $$
declare
  a uuid := tests.id('a');
  who text;
  upload uuid;
begin
  foreach who in array array['a_owner', 'a_admin', 'a_officer'] loop
    perform tests.login(who, 'aal2');
    perform tests.throws(
      format('insert into public.officer_approvals (org_id, user_id, kind, moet_approval_reference, approved_at, created_by) values (%L, %L, ''officer'', ''DEMO-MOET-REVIEW'', now(), %L)',
        a, tests.id('a_officer'), tests.id(who)),
      who || ' cannot write the platform''s acceptance of an officer', '42501');
  end loop;

  perform tests.login('a_owner', 'aal2');
  perform tests.lives(
    format('insert into public.officer_approvals (org_id, user_id, kind, moet_approval_reference, created_by) values (%L, %L, ''officer'', ''DEMO-MOET-REVIEW'', %L)',
      a, tests.id('a_officer'), tests.id('a_owner')),
    'an owner still uploads an approval for the platform to check');

  foreach who in array array['organisation.reinstated', 'organisation.read_only', 'organisation.suspended', 'officer_approval.approved', 'officer_approval.returned.document_unreadable'] loop
    perform tests.login('a_owner', 'aal2');
    perform tests.throws(
      format('insert into public.events (org_id, subject_type, subject_id, kind, actor, summary, payload_hash) values (%L, ''organisation'', %L, %L, %L, ''Demo event'', %L)',
        a, a, who, tests.id('a_owner'), tests.hash('review')),
      'an owner cannot write the platform''s event ' || who, '42501');
    perform tests.login('a_agent1', 'aal1');
    perform tests.throws(
      format('insert into public.events (org_id, subject_type, subject_id, kind, actor, summary, payload_hash) values (%L, ''deal'', %L, %L, %L, ''Demo event'', %L)',
        a, tests.id('a.deal1'), who, tests.id('a_agent1'), tests.hash('review')),
      'an agent cannot write the platform''s event ' || who, '42501');
  end loop;
  perform tests.login('a_agent1', 'aal1');
  perform tests.lives(
    format('insert into public.events (org_id, subject_type, subject_id, kind, actor, summary, payload_hash) values (%L, ''deal'', %L, ''deal.note'', %L, ''Note added'', %L)',
      a, tests.id('a.deal1'), tests.id('a_agent1'), tests.hash('review')),
    'an agent still writes an ordinary event on their own deal');
  perform tests.logout();

  -- While that upload waits nobody at a decides (question 283,
  -- 20261211110000_deciders_follow_approval.sql), so the platform accepts it
  -- for the files after this one.
  select app.officer_acceptance_id(w.submission_id) into upload from app.officer_approval_waiting w where w.org_id = a;
  perform tests.become('service_role');
  insert into public.officer_approvals (id, org_id, user_id, kind, moet_approval_reference, approved_at)
  values (upload, a, tests.id('a_officer'), 'officer', 'DEMO-MOET-REVIEW', now());
  perform tests.logout();
  perform tests.ok(app.approved_officer(a) = tests.id('a_officer'), 'once accepted, the approval names a_officer again');
end
$$;
