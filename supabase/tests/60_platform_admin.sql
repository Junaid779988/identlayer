-- Platform admins: no officer-only content without a live emergency_access
-- row. The row needs a written reason and an expiry in the future, and
-- granting it is written to the organisation's own audit trail.

do $$
declare
  org uuid := tests.id('a');
  me uuid := tests.id('p_admin');
  t text;
begin
  perform tests.login('p_admin');
  perform tests.ok(tests.rows('select 1 from public.organisations') = 6, 'a platform admin sees every organisation');
  perform tests.ok(tests.rows('select 1 from public.memberships') > 10, 'a platform admin sees who is in each team');
  foreach t in array array[
    'reports', 'report_filings', 'events', 'legal_holds', 'parties', 'party_links', 'deals', 'deal_parties', 'payments', 'links',
    'verifications', 'screenings', 'match_decisions', 'source_of_funds', 'risk_assessments', 'enhanced_checks',
    'decisions', 'files', 'shares', 'retention_events', 'programme_documents', 'training_records'
  ] loop
    perform tests.ok(tests.rows(format('select 1 from public.%I', t)) = 0,
      'a platform admin without emergency access reads nothing from ' || t);
  end loop;
  perform tests.ok(tests.rows(format('select 1 from public.event_timeline(%L)', org)) = 0,
    'a platform admin without emergency access reads no timeline');
  perform tests.throws(format('select public.verify_event_chain(%L)', org),
    'a platform admin without emergency access cannot probe the event chain', '42501');

  -- What a grant must look like.
  perform tests.throws(
    format('insert into public.emergency_access (org_id, platform_user_id, expires_at) values (%L, %L, now() + interval ''1 hour'')', org, me),
    'emergency access needs a reason', '23502');
  perform tests.throws(
    format('insert into public.emergency_access (org_id, platform_user_id, reason, expires_at) values (%L, %L, ''   help   '', now() + interval ''1 hour'')', org, me),
    'emergency access needs a real reason, not a word', '23514');
  perform tests.throws(
    format('insert into public.emergency_access (org_id, platform_user_id, reason, expires_at) values (%L, %L, ''Demo support request'', now() - interval ''1 minute'')', org, me),
    'emergency access cannot already be over', '23514');
  perform tests.throws(
    format('insert into public.emergency_access (org_id, platform_user_id, reason, expires_at) values (%L, %L, ''Demo support request'', now() + interval ''25 hours'')', org, me),
    'emergency access cannot run longer than a day', '23514');
  perform tests.throws(
    format('insert into public.emergency_access (org_id, platform_user_id, reason) values (%L, %L, ''Demo support request'')', org, me),
    'emergency access needs an expiry', '23502');
  perform tests.throws(
    format('insert into public.emergency_access (org_id, platform_user_id, reason, expires_at) values (%L, %L, ''Demo support request'', now() + interval ''1 hour'')', org, tests.id('p_admin2')),
    'a platform admin cannot grant access in a colleague''s name', '42501');
  perform tests.throws(
    format('insert into public.emergency_access (org_id, platform_user_id, reason, expires_at, granted_at) values (%L, %L, ''Demo support request'', now() + interval ''1 hour'', now() - interval ''1 day'')', org, me),
    'the start of emergency access cannot be supplied', '42501');
  perform tests.logout();

  perform tests.login('p_admin', 'aal1');
  perform tests.throws(
    format('insert into public.emergency_access (org_id, platform_user_id, reason, expires_at) values (%L, %L, ''Demo support request'', now() + interval ''1 hour'')', org, me),
    'a platform admin without a second factor cannot take emergency access', '42501');
  perform tests.logout();

  perform tests.login('a_owner');
  perform tests.throws(
    format('insert into public.emergency_access (org_id, platform_user_id, reason, expires_at) values (%L, %L, ''Demo support request'', now() + interval ''1 hour'')', org, tests.id('a_owner')),
    'someone who is not a platform admin cannot take emergency access', '42501,IL002');
  perform tests.logout();

  perform tests.become('service_role');
  perform tests.throws(
    format('insert into public.emergency_access (org_id, platform_user_id, reason, expires_at) values (%L, %L, ''Demo support request'', now() + interval ''1 hour'')', org, tests.id('a_owner')),
    'not even the service role can give emergency access to someone outside the platform team', 'IL002');
  perform tests.logout();
end
$$;

-- Grant for four seconds.
do $$
begin
  perform tests.login('p_admin');
  perform tests.lives(
    format('insert into public.emergency_access (id, org_id, platform_user_id, reason, expires_at) values (%L, %L, %L, ''Demo owner asked us to check a stuck filing'', now() + interval ''4 seconds'')',
           tests.id('a.emergency.p_admin'), tests.id('a'), tests.id('p_admin')),
    'a platform admin takes emergency access with a reason and an expiry');
  perform tests.logout();
end
$$;

-- While it is live.
do $$
declare
  org uuid := tests.id('a');
  me uuid := tests.id('p_admin');
begin
  perform tests.login('p_admin');
  perform tests.ok(tests.rows('select 1 from public.reports') = 3, 'with live emergency access the platform admin reads the reports of that organisation');
  perform tests.ok(tests.rows(format('select 1 from public.reports where org_id <> %L', org)) = 0, 'and of no other organisation');
  perform tests.ok(tests.rows('select 1 from public.events where officer_only') > 0, 'and its officer-only events');
  perform tests.ok(tests.rows('select 1 from public.parties') > 0, 'and its parties');
  perform tests.ok(tests.rows(format('select 1 from public.parties where org_id = %L', tests.id('b'))) = 0, 'but not another organisation''s parties');

  -- Read-only.
  perform tests.throws(
    format('insert into public.reports (org_id, type, created_by) values (%L, ''STR'', %L)', org, me),
    'emergency access does not allow drafting a report', '42501');
  perform tests.ok(tests.affected('update public.reports set payload = ''{}''') = 0, 'emergency access does not allow changing a report');
  perform tests.throws(
    format('insert into public.decisions (org_id, subject_type, subject_id, decision, reason, officer_user_id) values (%L, ''party'', %L, ''proceed'', ''Fine'', %L)', org, tests.id('a.buyer1'), me),
    'emergency access does not allow deciding', '42501,IL002');
  perform tests.ok(tests.affected('update public.parties set display_name = ''Demo Changed''') = 0, 'emergency access does not allow changing a party');

  -- Every read under it can be logged, and only as what it is.
  perform tests.lives(
    format('insert into public.access_log (org_id, emergency_access_id, subject_type, subject_id, viewer_user_id, viewer_org_id) values (%L, %L, ''report'', %L, %L, %L)',
           org, tests.id('a.emergency.p_admin'), tests.id('a.report1'), me, tests.id('p')),
    'a read under emergency access is written to the access log');
  perform tests.throws(
    format('insert into public.access_log (org_id, emergency_access_id, subject_type, subject_id, viewer_user_id, viewer_org_id) values (%L, %L, ''report'', %L, %L, %L)',
           org, tests.id('a.emergency'), tests.id('a.report1'), me, tests.id('p')),
    'a read cannot be logged under a colleague''s emergency access', '42501');
  perform tests.logout();

  -- The organisation sees that it happened.
  perform tests.login('a_owner');
  perform tests.ok(
    tests.rows(format('select 1 from public.events where kind = ''emergency_access.granted'' and officer_only and subject_id = %L and actor = %L',
                      tests.id('a.emergency.p_admin'), me)) = 1,
    'the grant is in the organisation''s audit trail, where its owner reads it');
  perform tests.ok(
    tests.rows(format('select 1 from public.emergency_access where id = %L', tests.id('a.emergency.p_admin'))) = 1,
    'the owner sees the emergency access row and its reason');
  perform tests.ok(
    tests.rows(format('select 1 from public.access_log where emergency_access_id = %L', tests.id('a.emergency.p_admin'))) = 1,
    'the owner sees what was read under it');
  perform tests.logout();

  perform tests.login('a_agent1');
  perform tests.ok(tests.rows(format('select 1 from public.event_timeline(%L) where kind like ''emergency%%''', org)) = 0,
    'an agent does not see the emergency access event');
  perform tests.logout();

  -- It cannot be stretched.
  perform tests.become('service_role');
  perform tests.throws(
    format('update public.emergency_access set expires_at = now() + interval ''1 day'' where id = %L', tests.id('a.emergency.p_admin')),
    'emergency access cannot be extended, even by the service role', 'IL001');
  perform tests.logout();

  -- Losing the platform role ends it at once.
  update public.memberships set role = 'viewer', mfa_required = false where id = tests.id('p_admin.m');
  perform tests.login('p_admin');
  perform tests.ok(tests.rows('select 1 from public.reports') = 0, 'emergency access stops when the person is no longer a platform admin');
  perform tests.logout();
  update public.memberships set role = 'admin', mfa_required = true where id = tests.id('p_admin.m');
end
$$;

select pg_sleep(4.2);

-- After expiry.
do $$
declare
  org uuid := tests.id('a');
  me uuid := tests.id('p_admin');
begin
  perform tests.ok(
    (select expires_at < clock_timestamp() from public.emergency_access where id = tests.id('a.emergency.p_admin')),
    'the emergency access row has expired');
  perform tests.login('p_admin');
  perform tests.ok(tests.rows('select 1 from public.reports') = 0, 'after expiry the platform admin reads no reports');
  perform tests.ok(tests.rows('select 1 from public.events') = 0, 'after expiry the platform admin reads no events');
  perform tests.ok(tests.rows('select 1 from public.parties') = 0, 'after expiry the platform admin reads no parties');
  perform tests.throws(
    format('insert into public.access_log (org_id, emergency_access_id, subject_type, subject_id, viewer_user_id, viewer_org_id) values (%L, %L, ''report'', %L, %L, %L)',
           org, tests.id('a.emergency.p_admin'), tests.id('a.report1'), me, tests.id('p')),
    'after expiry nothing more can be logged under it', '42501');
  perform tests.logout();
end
$$;
