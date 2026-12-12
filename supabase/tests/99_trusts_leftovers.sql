-- Trusts leftovers pass (11 December 2026)
-- (supabase/migrations/20261211274500_desk_assignment_plan.sql,
--  20261211274600_rendition_subject_outsiders.sql):
--   1. a rendition's subject is not looked up for a person the insert policy
--      refuses: a person
--      outside an organisation gets the same refusal (42501) for a file id
--      that exists there and for one that does not, and a person inside it
--      the same IL004 for a missing id and another organisation's file;
--   2. the plan recorded with a desk assignment is written once, with the
--      row, and never changed.

-- 1. No answer about another organisation's file ids --------------------------

do $$
declare
  a uuid := tests.id('a');
  b uuid := tests.id('b');
  insert_sql text := 'insert into public.files (org_id, kind, subject_type, subject_id, manifest, root_hash, storage_path, created_by) values (%L, %L, ''file'', %L, ''{"version":1}'', %L, ''x/leftovers'', %L)';
  missing uuid := tests.id('b.no_such_file');
  kind text;
  existing uuid;
begin
  -- An officer of a writes rows naming b: whatever the id, the policy refuses.
  perform tests.login('a_officer', 'aal2');
  foreach kind in array array['buyer_file_pdf', 'inspection_pack_zip'] loop
    existing := case kind when 'buyer_file_pdf' then tests.id('b.file1') else tests.id('b.file3') end;
    perform tests.throws(format(insert_sql, b, kind, existing, tests.hash('lo1' || kind), tests.id('a_officer')),
      'an outsider naming b''s existing file as a ' || kind || ' is refused by the policy', '42501');
    perform tests.throws(format(insert_sql, b, kind, missing, tests.hash('lo2' || kind), tests.id('a_officer')),
      'an outsider naming a missing file id in b as a ' || kind || ' gets the same refusal', '42501');
    -- The wrong kind of an existing file in b: the same again.
    existing := case kind when 'buyer_file_pdf' then tests.id('b.file3') else tests.id('b.file1') end;
    perform tests.throws(format(insert_sql, b, kind, existing, tests.hash('lo3' || kind), tests.id('a_officer')),
      'an outsider naming b''s file of the other kind as a ' || kind || ' gets the same refusal', '42501');
  end loop;

  -- Inside a: a missing id and another organisation's file are refused alike.
  perform tests.throws(format(insert_sql, a, 'buyer_file_pdf', missing, tests.hash('lo4'), tests.id('a_officer')),
    'a buyer file PDF about a missing file id', 'IL004');
  perform tests.throws(format(insert_sql, a, 'buyer_file_pdf', tests.id('b.file1'), tests.hash('lo5'), tests.id('a_officer')),
    'a buyer file PDF about another organisation''s buyer file, the same error', 'IL004');
  perform tests.throws(format(insert_sql, a, 'inspection_pack_zip', missing, tests.hash('lo6'), tests.id('a_officer')),
    'a pack ZIP about a missing file id', 'IL004');
  perform tests.throws(format(insert_sql, a, 'inspection_pack_zip', tests.id('b.file3'), tests.hash('lo7'), tests.id('a_officer')),
    'a pack ZIP about another organisation''s pack, the same error', 'IL004');

  -- The rule still holds for the service role, which no policy binds.
  perform tests.become('service_role');
  perform tests.throws(format(insert_sql, a, 'buyer_file_pdf', missing, tests.hash('lo8'), tests.id('a_officer')),
    'the service role cannot point a buyer file PDF at a missing file', 'IL004');
  perform tests.throws(format(insert_sql, a, 'buyer_file_pdf', tests.id('b.file1'), tests.hash('lo9'), tests.id('a_officer')),
    'the service role cannot point a buyer file PDF at another organisation''s file', 'IL004');
  perform tests.logout();

  -- And a right one still works (rolled back, so later files see no new row).
  begin
    perform tests.login('a_officer', 'aal2');
    perform tests.lives(format(insert_sql, a, 'buyer_file_pdf', tests.id('a.file1'), tests.hash('lo10'), tests.id('a_officer')),
      'a buyer file PDF about a buyer file of its own organisation is written');
    perform tests.logout();
    raise exception 'undo' using errcode = 'P0001';
  exception when sqlstate 'P0001' then
    perform tests.logout();
  end;
end
$$;

-- 2. The plan recorded with a desk assignment ----------------------------------

do $$
begin
  begin
    perform tests.become('service_role');
    -- A row made before the plan was recorded keeps null: it is not filled in later.
    perform tests.throws(format('update public.managed_assignments set client_plan = ''managed'' where id = %L', tests.id('a.assignment3')),
      'a plan is not filled in on an earlier assignment', 'IL001');
    perform tests.lives(format(
      'insert into public.managed_assignments (id, managed_org_id, client_org_id, user_id, named_as_officer, client_plan) values (%L, %L, %L, %L, false, ''self_serve'')',
      tests.id('b.assignment_plan'), tests.id('m'), tests.id('b'), tests.id('m_officer3')),
      'an assignment is written with the client''s plan');
    perform tests.throws(format(
      'insert into public.managed_assignments (managed_org_id, client_org_id, user_id, named_as_officer, client_plan) values (%L, %L, %L, false, ''premium'')',
      tests.id('m'), tests.id('a'), tests.id('m_officer3')),
      'a plan is one of managed, self_serve or unknown', '23514');
    perform tests.lives(format('update public.managed_assignments set named_as_officer = true where id = %L', tests.id('b.assignment_plan')),
      'the assignment can change from assisting to named');
    perform tests.ok((select client_plan from public.managed_assignments where id = tests.id('b.assignment_plan')) = 'self_serve',
      'the plan recorded when it was made is kept');
    perform tests.throws(format('update public.managed_assignments set client_plan = ''managed'' where id = %L', tests.id('b.assignment_plan')),
      'the service role cannot change the recorded plan', 'IL001');
    perform tests.throws(format('update public.managed_assignments set client_plan = null where id = %L', tests.id('b.assignment_plan')),
      'the service role cannot clear the recorded plan', 'IL001');
    perform tests.logout();
    raise exception 'undo' using errcode = 'P0001';
  exception when sqlstate 'P0001' then
    perform tests.logout();
  end;
end
$$;

-- 3. Review of the trusts leftovers pass: members of an organisation who may
--    not write its files (an agent, a viewer, an admin) are not told either:
--    a file of theirs, a missing id and another organisation's file all get
--    the policy's refusal (42501), never IL004. A deputy of a, who decides
--    there, naming b, is an outsider to b like the officer above.

do $$
declare
  a uuid := tests.id('a');
  b uuid := tests.id('b');
  insert_sql text := 'insert into public.files (org_id, kind, subject_type, subject_id, manifest, root_hash, storage_path, created_by) values (%L, %L, ''file'', %L, ''{"version":1}'', %L, ''x/leftovers-review'', %L)';
  who text;
  kind text;
  subject uuid;
begin
  foreach who in array array['a_agent1', 'a_viewer', 'a_admin'] loop
    perform tests.login(who, 'aal2');
    foreach kind in array array['buyer_file_pdf', 'inspection_pack_zip'] loop
      foreach subject in array array[tests.id('a.file1'), tests.id('a.file3'), tests.id('a.no_such_file'), tests.id('b.file1'), tests.id('b.file3')] loop
        perform tests.throws(format(insert_sql, a, kind, subject, tests.hash('lr' || who || kind || subject::text), tests.id(who)),
          who || ' writing a ' || kind || ' in a is refused by the policy whatever its subject', '42501');
      end loop;
    end loop;
    perform tests.logout();
  end loop;

  perform tests.login('a_deputy', 'aal2');
  foreach kind in array array['buyer_file_pdf', 'inspection_pack_zip'] loop
    foreach subject in array array[tests.id('b.file1'), tests.id('b.file3'), tests.id('b.no_such_file')] loop
      perform tests.throws(format(insert_sql, b, kind, subject, tests.hash('ld' || kind || subject::text), tests.id('a_deputy')),
        'a deputy of a naming b in a ' || kind || ' gets the policy''s refusal whatever the id', '42501');
    end loop;
  end loop;
  perform tests.logout();
end
$$;
