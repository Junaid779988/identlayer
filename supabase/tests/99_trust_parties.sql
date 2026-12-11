-- The parties of a trust (trusts pass, 11 December 2026)
-- (supabase/migrations/20261211213100_trust_parties.sql):
--   a trustee, settlor, beneficiary or protector is linked beneath a
--   legal_arrangement only, for every role; a class of beneficiaries is
--   recorded on a legal_arrangement only, once, and never changed.

do $$
declare
  a uuid := tests.id('a');
  who text;
begin
  perform tests.login('a_admin', 'aal2');
  perform tests.lives(
    format('insert into public.parties (id, org_id, kind, display_name, residence_country, created_by) values (%L, %L, ''legal_arrangement'', ''Demo Avon Family Trust'', ''GB'', %L), (%L, %L, ''individual'', ''Demo Trustee Lindqvist'', ''GB'', %L)',
      tests.id('a.trust1'), a, tests.id('a_admin'), tests.id('a.trustee1'), a, tests.id('a_admin')),
    'the admin records a trust and a person');

  perform tests.lives(
    format('insert into public.party_links (id, org_id, parent_party_id, child_party_id, role) values (%L, %L, %L, %L, ''trustee''), (%L, %L, %L, %L, ''settlor''), (%L, %L, %L, %L, ''protector'')',
      tests.id('a.trustlink1'), a, tests.id('a.trust1'), tests.id('a.trustee1'),
      tests.id('a.trustlink2'), a, tests.id('a.trust1'), tests.id('a.trustee1'),
      tests.id('a.trustlink3'), a, tests.id('a.trust1'), tests.id('a.trustee1')),
    'a trustee, a settlor and a protector are linked beneath the trust');
  perform tests.ok(tests.rows(format('select 1 from public.party_links where parent_party_id = %L', tests.id('a.trust1'))) = 3, 'the admin reads the three links');

  -- Beneath a company, every arrangement role is refused.
  foreach who in array array['trustee', 'settlor', 'beneficiary', 'protector'] loop
    perform tests.throws(
      format('insert into public.party_links (org_id, parent_party_id, child_party_id, role) values (%L, %L, %L, %L)', a, tests.id('a.company1'), tests.id('a.trustee1'), who),
      'a ' || who || ' is not linked beneath a company', 'IL001');
  end loop;
  perform tests.throws(
    format('update public.party_links set role = ''beneficiary'' where id = %L', tests.id('a.link1')),
    'a company''s shareholder link cannot be turned into a beneficiary', 'IL001');

  -- The class of beneficiaries: on a trust only, once.
  perform tests.throws(
    format('update public.parties set beneficiary_class = ''Demo heirs'' where id = %L', tests.id('a.company1')),
    'a company has no class of beneficiaries', '23514');
  perform tests.throws(
    format('update public.parties set beneficiary_class = ''  '' where id = %L', tests.id('a.trust1')),
    'a blank class is refused', '23514');
  perform tests.lives(
    format('update public.parties set beneficiary_class = ''Demo grandchildren of the settlor'' where id = %L', tests.id('a.trust1')),
    'the admin records the class of beneficiaries');
  perform tests.throws(
    format('update public.parties set beneficiary_class = ''Demo anyone else'' where id = %L', tests.id('a.trust1')),
    'the class is not changed once recorded', 'IL001');
  perform tests.throws(
    format('update public.parties set beneficiary_class = null where id = %L', tests.id('a.trust1')),
    'the class is not cleared once recorded', 'IL001');
  -- Adversarial review: the same words written again are a second write.
  -- Two sends at once both read no class; the second must fail when it
  -- reaches the row, or each writes its own event.
  perform tests.throws(
    format('update public.parties set beneficiary_class = ''Demo grandchildren of the settlor'' where id = %L', tests.id('a.trust1')),
    'the class is not written again, even in the same words', 'IL001');

  -- Not even the server changes it.
  perform tests.become('service_role');
  perform tests.lives(
    format('update public.parties set status = ''in_progress'' where id = %L', tests.id('a.trust1')),
    'the server still changes other columns of the trust');
  perform tests.throws(
    format('update public.parties set beneficiary_class = ''Demo grandchildren of the settlor'' where id = %L', tests.id('a.trust1')),
    'the server does not write the class again either, even in the same words', 'IL001');
  perform tests.throws(
    format('update public.parties set beneficiary_class = ''Demo anyone else'' where id = %L', tests.id('a.trust1')),
    'the service role does not change the class either', 'IL001');
  perform tests.throws(
    format('insert into public.party_links (org_id, parent_party_id, child_party_id, role) values (%L, %L, %L, ''trustee'')', a, tests.id('a.company1'), tests.id('a.trustee1')),
    'the service role does not link a trustee beneath a company', 'IL001');
  perform tests.logout();
end
$$;
