-- Supabase gaps (9 December 2026)
-- (supabase/migrations/20261209130000_officer_records_and_recovery.sql):
--   1. officers write supplier files, engagement entries and programme
--      records as themselves; nobody else does;
--   2. an upload can never take the id of the platform's acceptance;
--   3. no signed-in person writes the second factor recovery log.

-- The acceptance id the platform uses for an upload, as approvedRowId in
-- packages/core/src/platform/account.ts computes it.
create function tests.approved_row_id(p_submission uuid) returns uuid
language sql immutable
as $$
  select (
    substr(h, 1, 8) || '-' || substr(h, 9, 4) || '-5' || substr(h, 14, 3) || '-'
    || to_hex((('x' || substr(h, 17, 1))::bit(4)::int & 3) | 8) || substr(h, 18, 3) || '-' || substr(h, 21, 12)
  )::uuid
  from (select tests.hash('officer-approval:' || p_submission::text || ':approved') as h) s
$$;
grant execute on function tests.approved_row_id(uuid) to public;

-- 1. Who writes each kind ---------------------------------------------------

do $$
declare
  a uuid := tests.id('a');
  party text := 'supplier:' || tests.id('a.buyer1')::text;
  engagement text := 'engagement:' || tests.id('a.deal1')::text;
  who text;
  rows text[];
  insert_sql text;
begin
  rows := array[
    format('(%L, ''supplier_file'', %L, 0, ''none'', ''supplier-file/1'', ''demo'')', a, party),
    format('(%L, ''engagement'', %L, 0, ''none'', ''engagement/1'', ''demo'')', a, engagement),
    format('(%L, ''programme'', ''business'', 0, ''none'', ''programme/1'', ''demo'')', a),
    format('(%L, ''programme'', ''policy:demo-policy'', 0, ''none'', ''programme/1'', ''demo'')', a),
    format('(%L, ''programme'', ''course:demo-course'', 0, ''none'', ''programme/1'', ''demo'')', a)
  ];

  -- The officer, the deputy and both managed officers assigned to a (named or not).
  foreach who in array array['a_officer', 'a_deputy', 'm_officer1', 'm_officer3'] loop
    foreach insert_sql in array rows loop
      perform tests.login(who, 'aal2');
      perform tests.lives(
        'insert into public.risk_assessments (org_id, subject_type, subject_ref, score, rating, engine_version, pack_version) values ' || insert_sql,
        who || ' writes ' || insert_sql);
    end loop;
  end loop;

  -- Everyone else, and an officer whose session has not passed the second factor.
  foreach who in array array['a_owner', 'a_admin', 'a_agent1', 'a_viewer', 'b_officer', 'b_owner', 'd_owner', 'd_member', 'm_owner', 'm_officer2', 'p_admin', 'p_admin2', 'nobody'] loop
    foreach insert_sql in array rows loop
      perform tests.login(who, 'aal2');
      perform tests.throws(
        'insert into public.risk_assessments (org_id, subject_type, subject_ref, score, rating, engine_version, pack_version) values ' || insert_sql,
        who || ' cannot write ' || insert_sql, '42501');
    end loop;
  end loop;
  foreach insert_sql in array rows loop
    perform tests.login('a_officer', 'aal1');
    perform tests.throws(
      'insert into public.risk_assessments (org_id, subject_type, subject_ref, score, rating, engine_version, pack_version) values ' || insert_sql,
      'the officer at aal1 cannot write ' || insert_sql, '42501');
    perform tests.become('anon');
    perform tests.throws(
      'insert into public.risk_assessments (org_id, subject_type, subject_ref, score, rating, engine_version, pack_version) values ' || insert_sql,
      'the anonymous role cannot write ' || insert_sql, '42501');
  end loop;

  -- The business risk sign-off carries a rating: only someone who may decide.
  foreach who in array array['a_officer', 'a_deputy'] loop
    perform tests.login(who, 'aal2');
    perform tests.lives(
      format('insert into public.risk_assessments (org_id, subject_type, subject_ref, score, rating, engine_version, pack_version) values (%L, ''programme'', ''business'', 0, ''high'', ''programme/1'', ''demo'')', a),
      who || ' signs off the business risk assessment');
  end loop;
  -- The desk officer named for a signs off only once an accepted approval
  -- names them (20261211110000_deciders_follow_approval.sql).
  perform tests.login('m_officer1', 'aal2');
  perform tests.throws(
    format('insert into public.risk_assessments (org_id, subject_type, subject_ref, score, rating, engine_version, pack_version) values (%L, ''programme'', ''business'', 0, ''high'', ''programme/1'', ''demo'')', a),
    'the desk officer named for a, whom no accepted approval names, cannot sign off', '42501');
  perform tests.approve_officer('a', 'm_officer1');
  perform tests.lives(
    format('insert into public.risk_assessments (org_id, subject_type, subject_ref, score, rating, engine_version, pack_version) values (%L, ''programme'', ''business'', 0, ''high'', ''programme/1'', ''demo'')', a),
    'm_officer1, whom the accepted approval names, signs off the business risk assessment');
  perform tests.approve_officer('a', 'a_officer');
  perform tests.login('m_officer3', 'aal2');
  perform tests.throws(
    format('insert into public.risk_assessments (org_id, subject_type, subject_ref, score, rating, engine_version, pack_version) values (%L, ''programme'', ''business'', 0, ''high'', ''programme/1'', ''demo'')', a),
    'a managed officer who is only assigned cannot sign off the business risk assessment', '42501');

  -- A supplier file or engagement entry with a rating, or a deal assessment with a subject_ref, is not a kind anyone writes.
  perform tests.login('a_officer', 'aal2');
  perform tests.throws(
    format('insert into public.risk_assessments (org_id, subject_type, subject_ref, score, rating, engine_version, pack_version) values (%L, ''supplier_file'', %L, 0, ''high'', ''supplier-file/1'', ''demo'')', a, party),
    'a supplier file entry carries no rating', '42501,23514');
  perform tests.throws(
    format('insert into public.risk_assessments (org_id, subject_type, subject_id, subject_ref, score, rating, engine_version, pack_version) values (%L, ''deal'', %L, %L, 0, ''low'', ''demo'', ''demo'')', a, tests.id('a.deal1'), engagement),
    'a deal assessment names no subject_ref', '42501,23514');
  -- Another organisation's party, through its own officer's organisation: refused by the subject check.
  perform tests.throws(
    format('insert into public.risk_assessments (org_id, subject_type, subject_ref, score, rating, engine_version, pack_version) values (%L, ''supplier_file'', %L, 0, ''none'', ''supplier-file/1'', ''demo'')', a, 'supplier:' || tests.id('b.buyer1')::text),
    'a supplier file of another organisation''s party', 'IL004');
  -- Still append-only for the writer.
  perform tests.throws(
    format('update public.risk_assessments set rating = ''none'' where org_id = %L and subject_type = ''programme''', a),
    'the officer changes no programme record', '42501');
  perform tests.throws(
    format('delete from public.risk_assessments where org_id = %L and subject_type = ''supplier_file''', a),
    'the officer deletes no supplier file entry', '42501');

  -- The officer reads what they wrote; an agent reads none of it.
  perform tests.ok(tests.rows(format('select 1 from public.risk_assessments where org_id = %L and subject_type in (''supplier_file'', ''engagement'', ''programme'')', a)) >= 20, 'the officer reads the records');
  perform tests.login('a_agent1', 'aal2');
  perform tests.ok(tests.rows('select 1 from public.risk_assessments') = 0, 'an agent reads no record of any kind');
  perform tests.logout();
end
$$;

-- 2. The acceptance id ------------------------------------------------------

do $$
declare
  a uuid := tests.id('a');
  upload uuid := gen_random_uuid();
begin
  perform tests.ok(substr(tests.approved_row_id(upload)::text, 15, 1) = '5', 'an acceptance id is a version 5 uuid');

  -- An earlier file (99_review_store.sql) left an upload of a waiting for its
  -- check. Only one may wait (officer_approval_one_waiting), so the platform
  -- returns it first.
  insert into public.events (org_id, subject_type, subject_id, kind, actor, summary, payload_hash)
  select a, 'officer_approval', w.submission_id, 'officer_approval.returned.unreadable', 'system:platform', 'Officer approval document returned', tests.hash('gaps-return')
  from app.officer_approval_waiting w where w.org_id = a;
  perform tests.ok(not exists (select 1 from app.officer_approval_waiting where org_id = a), 'the return closes the wait');

  perform tests.login('a_owner', 'aal2');
  perform tests.lives(
    format('insert into public.officer_approvals (id, org_id, user_id, kind, moet_approval_reference, created_by) values (%L, %L, %L, ''officer'', ''DEMO-MOET-GAPS'', %L)', upload, a, tests.id('a_officer'), tests.id('a_owner')),
    'an owner uploads an approval with a random id');
  perform tests.throws(
    format('insert into public.officer_approvals (id, org_id, user_id, kind, moet_approval_reference, created_by) values (%L, %L, %L, ''officer'', ''DEMO-MOET-GAPS'', %L)', tests.approved_row_id(upload), a, tests.id('a_officer'), tests.id('a_owner')),
    'an owner cannot upload under the id the acceptance of the earlier upload will use', '23514');
  -- Squatting first, then uploading the row it was aimed at.
  perform tests.throws(
    format('insert into public.officer_approvals (id, org_id, user_id, kind, moet_approval_reference, created_by) values (%L, %L, %L, ''officer'', ''DEMO-MOET-GAPS'', %L)', tests.approved_row_id(gen_random_uuid()), a, tests.id('a_officer'), tests.id('a_owner')),
    'an owner cannot take any acceptance id ahead of the upload', '23514');

  perform tests.become('service_role');
  perform tests.throws(
    format('insert into public.officer_approvals (id, org_id, user_id, kind, moet_approval_reference) values (%L, %L, %L, ''officer'', ''DEMO-MOET-GAPS'')', tests.approved_row_id(gen_random_uuid()), a, tests.id('a_officer')),
    'not even the service role uploads under an acceptance id', '23514');
  perform tests.lives(
    format('insert into public.officer_approvals (id, org_id, user_id, kind, moet_approval_reference, approved_at) values (%L, %L, %L, ''officer'', ''DEMO-MOET-GAPS'', now())', tests.approved_row_id(upload), a, tests.id('a_officer')),
    'the platform accepts the upload under its acceptance id');
  perform tests.logout();
  perform tests.ok(
    (select count(*) from public.officer_approvals where id in (upload, tests.approved_row_id(upload))) = 2,
    'the upload and its acceptance are both on record');

  -- A check closes the upload once (20261210180100_officer_approval_checked_once.sql).
  perform tests.become('service_role');
  perform tests.throws(
    format('insert into public.events (org_id, subject_type, subject_id, kind, actor, summary, payload_hash) values (%L, ''officer_approval'', %L, ''officer_approval.returned.unreadable'', ''system:platform'', ''Officer approval document returned'', %L)', a, upload, tests.hash('gaps-late-return')),
    'an accepted upload cannot then be returned, not even by the service role', 'IL006');
  perform tests.logout();
  perform tests.ok(
    not exists (select 1 from public.events where org_id = a and subject_id = upload and kind like 'officer\_approval.returned.%'),
    'and the accepted upload has no return on record');
end
$$;

-- 3. The second factor recovery log -----------------------------------------

do $$
declare
  a uuid := tests.id('a');
  who text;
  kind text;
begin
  foreach kind in array array['second_factor.reset_requested', 'second_factor.reset_approved', 'second_factor.reset_done'] loop
    foreach who in array array['a_owner', 'a_admin', 'a_officer', 'a_agent1'] loop
      perform tests.login(who, 'aal2');
      perform tests.throws(
        format('insert into public.events (org_id, subject_type, subject_id, kind, actor, summary, payload_hash) values (%L, ''organisation'', %L, %L, %L, ''Demo event'', %L)', a, a, kind, tests.id(who), tests.hash('gaps')),
        who || ' cannot write ' || kind, '42501');
    end loop;
  end loop;
  perform tests.become('service_role');
  perform tests.lives(
    format('insert into public.events (org_id, subject_type, subject_id, kind, actor, summary, payload_hash) values (%L, ''organisation'', %L, ''second_factor.reset_requested'', %L, ''Demo event'', %L)', a, a, tests.id('a_officer'), tests.hash('gaps')),
    'the app writes the recovery log as the service role');
  perform tests.login('a_owner', 'aal2');
  perform tests.lives(
    format('insert into public.events (org_id, subject_type, subject_id, kind, actor, summary, payload_hash) values (%L, ''organisation'', %L, ''organisation.note'', %L, ''Demo event'', %L)', a, a, tests.id('a_owner'), tests.hash('gaps')),
    'an owner still writes an ordinary event');
  perform tests.logout();
end
$$;

-- 4. The rating everyone may see --------------------------------------------

do $$
declare
  a uuid := tests.id('a');
  who text;
begin
  -- a.buyer1's latest assessment is high (fixture); the new party has none.
  insert into public.parties (id, org_id, kind, display_name, residence_country, created_by)
  values (tests.id('a.gaps_party'), a, 'individual', 'Demo Gaps Party', 'AE', tests.id('a_agent1'));
  foreach who in array array['a_agent1', 'a_owner', 'a_admin'] loop
    perform tests.login(who, case when who = 'a_agent1' then 'aal1' else 'aal2' end);
    perform tests.throws(
      format('update public.parties set risk_rating = ''low'' where id = %L', tests.id('a.buyer1')),
      who || ' cannot write a party''s rating, not even lower', '42501');
  end loop;
  perform tests.login('a_agent1', 'aal1');
  perform tests.ok(
    tests.affected(format('update public.parties set display_name = ''Demo Buyer One'' where id = %L', tests.id('a.buyer1'))) = 1,
    'an agent still updates the other details of a party on their deal');

  perform tests.login('a_officer', 'aal2');
  perform tests.ok(
    tests.affected(format('update public.parties set risk_rating = ''medium'' where id = %L', tests.id('a.buyer1'))) = 1,
    'the officer writes the rating everyone may see');
  perform tests.throws(
    format('update public.parties set risk_rating = ''low'' where id = %L', tests.id('a.gaps_party')),
    'the officer cannot write a rating with no assessment behind it', 'IL003');
  perform tests.login('a_officer', 'aal1');
  perform tests.ok(
    tests.affected(format('update public.parties set risk_rating = ''low'' where id = %L', tests.id('a.buyer1'))) = 0,
    'the officer at aal1 changes no rating');
  perform tests.login('b_officer', 'aal2');
  perform tests.ok(
    tests.affected(format('update public.parties set risk_rating = ''low'' where id = %L', tests.id('a.buyer1'))) = 0,
    'another organisation''s officer changes nothing');
  perform tests.logout();
  perform tests.ok((select risk_rating::text from public.parties where id = tests.id('a.buyer1')) = 'medium', 'the rating is the officer''s');
end
$$;

-- 5. A buyer file's PDF -----------------------------------------------------

do $$
declare
  a uuid := tests.id('a');
  rendition uuid := tests.id('a.file1.pdf');
  insert_sql text := 'insert into public.files (id, org_id, kind, subject_type, subject_id, manifest, root_hash, storage_path, created_by) values (%L, %L, %L, %L, %L, ''{"version":1}'', %L, ''renditions/demo'', %L)';
begin
  perform tests.login('a_officer', 'aal2');
  perform tests.lives(
    format(insert_sql, rendition, a, 'buyer_file_pdf', 'file', tests.id('a.file1'), tests.hash('pdf1'), tests.id('a_officer')),
    'the officer issues the PDF of a buyer file');
  perform tests.throws(
    format(insert_sql, gen_random_uuid(), a, 'buyer_file_pdf', 'deal', tests.id('a.deal1'), tests.hash('pdf2'), tests.id('a_officer')),
    'a PDF is about a buyer file, not a deal', '23514');
  perform tests.throws(
    format(insert_sql, gen_random_uuid(), a, 'buyer_file', 'file', tests.id('a.file1'), tests.hash('pdf3'), tests.id('a_officer')),
    'only a PDF is about a file', '23514');
  perform tests.throws(
    format(insert_sql, gen_random_uuid(), a, 'buyer_file_pdf', 'file', tests.id('b.file1'), tests.hash('pdf4'), tests.id('a_officer')),
    'a PDF of another organisation''s buyer file', 'IL004');
  perform tests.throws(
    format(insert_sql, gen_random_uuid(), a, 'buyer_file_pdf', 'file', tests.id('a.file3'), tests.hash('pdf5'), tests.id('a_officer')),
    'a PDF of the inspection pack', 'IL004');
  perform tests.throws(
    format('update public.files set storage_path = ''elsewhere'' where id = %L', rendition),
    'the PDF is append-only', '42501');

  perform tests.login('a_agent1', 'aal1');
  perform tests.throws(
    format(insert_sql, gen_random_uuid(), a, 'buyer_file_pdf', 'file', tests.id('a.file1'), tests.hash('pdf6'), tests.id('a_agent1')),
    'an agent issues no PDF', '42501');
  perform tests.ok(tests.rows(format('select 1 from public.files where id = %L', rendition)) = 1, 'the agent of the deal reads the PDF of its buyer file');
  perform tests.login('a_agent2', 'aal1');
  perform tests.ok(tests.rows(format('select 1 from public.files where id = %L', rendition)) = 0, 'another agent does not');
  perform tests.login('d_owner', 'aal2');
  perform tests.ok(tests.rows(format('select 1 from public.files where id = %L', rendition)) = 1, 'the developer the buyer file is shared with reads its PDF');
  perform tests.login('d2_owner', 'aal2');
  perform tests.ok(tests.rows(format('select 1 from public.files where id = %L', rendition)) = 0, 'another developer does not');
  perform tests.login('b_officer', 'aal2');
  perform tests.ok(tests.rows(format('select 1 from public.files where id = %L', rendition)) = 0, 'another brokerage does not');
  perform tests.logout();
end
$$;

-- 6. The owner chooses the sector on their own store; nobody else, nothing else.
do $$
declare
  a uuid := tests.id('a');
  sql text := format('update public.organisations set sector_pack_ids = %%L::text[] where id = %L', a);
begin
  perform tests.login('a_owner', 'aal2');
  perform tests.ok(tests.affected(format(sql, '{ae.real_estate}')) = 1, 'the owner chooses real estate brokerage');
  perform tests.throws(format(sql, '{ae.dpms}'), 'the owner sets no other sector', '42501');
  perform tests.throws(format(sql, '{ae.real_estate,ae.csp}'), 'nor a second one', '42501');
  perform tests.login('a_owner', 'aal1');
  perform tests.ok(tests.affected(format(sql, '{}')) = 0, 'an owner before the second factor changes nothing');
  foreach sql in array array[format('update public.organisations set sector_pack_ids = ''{ae.real_estate}'' where id = %L', a)] loop
    perform tests.login('a_officer', 'aal2');
    perform tests.ok(tests.affected(sql) = 0, 'an officer does not choose the sector');
    perform tests.login('a_agent1', 'aal1');
    perform tests.ok(tests.affected(sql) = 0, 'an agent does not');
    perform tests.login('b_owner', 'aal2');
    perform tests.ok(tests.affected(sql) = 0, 'another organisation''s owner does not');
  end loop;
  perform tests.logout();
end
$$;

-- 6b. The sector is chosen once, during onboarding: an owner cannot move an
-- organisation that already works under another sector's rules onto real
-- estate brokerage (review, 9 December 2026).
do $$
declare
  a uuid := tests.id('a');
begin
  perform tests.logout();
  update public.organisations set sector_pack_ids = '{ae.dpms}' where id = a;
  perform tests.login('a_owner', 'aal2');
  perform tests.throws(
    format('update public.organisations set sector_pack_ids = ''{ae.real_estate}'' where id = %L', a),
    'an owner does not change a sector already chosen', '42501');
  perform tests.logout();
  update public.organisations set sector_pack_ids = '{}' where id = a;
  perform tests.login('a_owner', 'aal2');
  perform tests.ok(tests.affected(format('update public.organisations set sector_pack_ids = ''{ae.real_estate}'' where id = %L', a)) = 1,
    'the owner chooses real estate brokerage while none is chosen');
  perform tests.logout();
  perform tests.ok((select sector_pack_ids from public.organisations where id = a) = '{ae.real_estate}'::text[], 'the fixture is back as it was');
end
$$;
