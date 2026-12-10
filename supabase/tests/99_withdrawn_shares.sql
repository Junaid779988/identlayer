-- Withdrawn shares (review of the bound store coverage, 9 December 2026)
-- (supabase/migrations/20261209150200_withdrawn_shares.sql):
--   a share withdrawn by a file.share_withdrawn event opens nothing: the
--   developer no longer reads the buyer file, its PDF or the share, and cannot
--   log a read of it. The brokerage still sees its own share. Last in order:
--   it withdraws the fixture's share a.share1.

do $$
declare
  a uuid := tests.id('a');
  d uuid := tests.id('d');
  who text;
begin
  -- A PDF of the shared buyer file, written by the officer.
  perform tests.login('a_officer', 'aal2');
  perform tests.lives(
    format('insert into public.files (id, org_id, kind, subject_type, subject_id, manifest, root_hash, storage_path, created_by) values (%L, %L, ''buyer_file_pdf'', ''file'', %L, ''{"version":1}'', %L, ''renditions/a/1.pdf'', %L)',
      tests.id('a.pdf.withdrawn'), a, tests.id('a.file1'), tests.hash('pdf-withdrawn'), tests.id('a_officer')),
    'the officer writes a PDF of the shared buyer file');

  -- While the share stands, the developer reads the file, its PDF and the share.
  foreach who in array array['d_owner', 'd_member'] loop
    perform tests.login(who, 'aal2');
    perform tests.ok(tests.rows(format('select 1 from public.files where id in (%L, %L)', tests.id('a.file1'), tests.id('a.pdf.withdrawn'))) = 2, who || ' reads the shared file and its PDF');
    perform tests.ok(tests.rows(format('select 1 from public.shares where id = %L', tests.id('a.share1'))) = 1, who || ' sees the share');
  end loop;

  -- The brokerage withdraws it (withdrawBuyerFileShare appends this event as the server).
  perform tests.become('service_role');
  perform tests.lives(
    format('insert into public.events (org_id, subject_type, subject_id, kind, actor, summary, payload_hash) values (%L, ''share'', %L, ''file.share_withdrawn'', %L, ''Sharing of a buyer file withdrawn'', %L)',
      a, tests.id('a.share1'), tests.id('a_officer'), tests.hash('withdrawn1')),
    'the share is withdrawn');

  foreach who in array array['d_owner', 'd_member'] loop
    perform tests.login(who, 'aal2');
    perform tests.ok(tests.rows(format('select 1 from public.files where id in (%L, %L)', tests.id('a.file1'), tests.id('a.pdf.withdrawn'))) = 0, who || ' reads neither the file nor its PDF once the share is withdrawn');
    -- The other file 80_developer.sql shared is untouched.
    perform tests.ok(tests.rows(format('select 1 from public.files where id = %L', tests.id('a.file2'))) = 1, who || ' still reads a file whose share stands');
    perform tests.ok(tests.rows(format('select 1 from public.shares where id = %L', tests.id('a.share1'))) = 0, who || ' no longer sees the withdrawn share');
    perform tests.throws(
      format('insert into public.access_log (org_id, file_id, viewer_user_id, viewer_org_id) values (%L, %L, %L, %L)', a, tests.id('a.file1'), tests.id(who), d),
      who || ' cannot log a read of a file whose share was withdrawn', '42501');
  end loop;

  -- The brokerage still sees its share and its file.
  perform tests.login('a_officer', 'aal2');
  perform tests.ok(tests.rows(format('select 1 from public.shares where id = %L', tests.id('a.share1'))) = 1, 'the officer still sees the withdrawn share');
  perform tests.ok(tests.rows(format('select 1 from public.files where id = %L', tests.id('a.file1'))) = 1, 'the officer still reads the buyer file');

  -- Nobody signed in asks the helper directly.
  perform tests.login('d_owner', 'aal2');
  perform tests.throws(format('select app.share_withdrawn(%L, %L)', a, tests.id('a.share1')), 'the withdrawal helper is not open to a signed-in person', '42501');
  perform tests.logout();
end
$$;
