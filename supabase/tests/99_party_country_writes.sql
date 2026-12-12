-- Who changes a party's countries once it is recorded (countries pass, 11
-- December 2026; supabase/migrations/20261211262000_party_country_writes.sql):
-- the server only, with its `party.country_recorded` event. A signed-in
-- person may give the countries when the party is first recorded, and may
-- not update them afterwards, whatever their role.

do $$
declare
  a uuid := tests.id('a');
  who text;
begin
  perform tests.login('a_admin', 'aal2');
  perform tests.lives(
    format('insert into public.parties (id, org_id, kind, display_name, residence_country, nationality_country, created_by) values (%L, %L, ''individual'', ''Demo Country Person'', ''GB'', ''GB'', %L)',
      tests.id('a.countryperson'), a, tests.id('a_admin')),
    'a signed-in admin records a person with both countries');
  perform tests.logout();

  foreach who in array array['a_owner', 'a_admin', 'a_officer', 'a_deputy', 'a_agent1'] loop
    perform tests.login(who, 'aal2');
    perform tests.throws(
      format('update public.parties set residence_country = ''IR'' where id = %L', tests.id('a.countryperson')),
      who || ' may not change a country of residence straight in the database', '42501');
    perform tests.throws(
      format('update public.parties set nationality_country = ''KP'' where id = %L', tests.id('a.countryperson')),
      who || ' may not change a nationality straight in the database', '42501');
    perform tests.logout();
  end loop;

  perform tests.login('a_admin', 'aal2');
  perform tests.lives(
    format('update public.parties set display_name = ''Demo Country Person Two'' where id = %L', tests.id('a.countryperson')),
    'the admin still changes the name');
  perform tests.logout();

  perform tests.become('service_role');
  perform tests.lives(
    format('update public.parties set residence_country = ''IR'', nationality_country = ''IR'' where id = %L', tests.id('a.countryperson')),
    'the server sets the countries, with the event the app writes beside them');
  perform tests.ok(tests.rows(format('select 1 from public.parties where id = %L and residence_country = ''IR'' and nationality_country = ''IR''', tests.id('a.countryperson'))) = 1, 'the countries are the server''s');
  perform tests.logout();
end
$$;
