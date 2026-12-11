-- Who may write or clear a trust's class of beneficiaries (trusts on every
-- surface pass, 11 December 2026;
-- supabase/migrations/20261211233100_trust_class_writes.sql). Runs after
-- 99_trust_parties.sql, which leaves a class recorded on a.trust1.
--
-- Only the server writes the column, with its event (the column grant to
-- authenticated is revoked), and a recorded class is cleared only on the
-- retention purge's guarded path: the statement runs as the purge's owner,
-- not anon, authenticated or service_role, and the transaction names that
-- party in identlayer.purging_party. The purge itself is tested in
-- packages/db/src/retention-purge.test.ts.

do $$
declare
  trust uuid := tests.id('a.trust1');
begin
  perform tests.ok(
    (select beneficiary_class from public.parties where id = trust) = 'Demo grandchildren of the settlor',
    'a.trust1 has its class from 99_trust_parties.sql');

  -- A signed-in person may not write the column, even naming the party as the purge does.
  perform tests.login('a_admin', 'aal2');
  perform set_config('identlayer.purging_party', trust::text, true);
  perform tests.throws(
    format('update public.parties set beneficiary_class = null where id = %L', trust),
    'a signed-in admin naming the party may not clear the class', '42501');
  perform tests.ok(
    not has_column_privilege('authenticated', 'public.parties', 'beneficiary_class', 'UPDATE'),
    'authenticated holds no update grant on the class');

  -- The server, naming the party, still may not clear it: only the purge's owner may.
  perform tests.become('service_role');
  perform set_config('identlayer.purging_party', trust::text, true);
  perform tests.throws(
    format('update public.parties set beneficiary_class = null where id = %L', trust),
    'the service role naming the party may not clear the class', 'IL001');

  -- The purge's owner, without the party named, or naming another, may not either.
  perform tests.become('postgres');
  perform set_config('identlayer.purging_party', '', true);
  perform tests.throws(
    format('update public.parties set beneficiary_class = null where id = %L', trust),
    'the table owner may not clear the class outside the purge', 'IL001');
  perform set_config('identlayer.purging_party', tests.id('a.company1')::text, true);
  perform tests.throws(
    format('update public.parties set beneficiary_class = null where id = %L', trust),
    'naming another party does not open the path', 'IL001');
  -- Naming the party, the path clears the class and nothing else.
  perform set_config('identlayer.purging_party', trust::text, true);
  perform tests.throws(
    format('update public.parties set beneficiary_class = ''Demo anyone else'' where id = %L', trust),
    'the purge''s path only clears, never changes, the class', 'IL001');
  perform tests.lives(
    format('update public.parties set beneficiary_class = null where id = %L', trust),
    'the purge''s path clears the class');
  perform tests.ok((select beneficiary_class from public.parties where id = trust) is null, 'the class is cleared');
  perform set_config('identlayer.purging_party', '', true);
  perform tests.logout();
end
$$;
