-- Trusts pass (11 December 2026): the parties of a trust or similar
-- arrangement, and a class of beneficiaries.
--
-- Every sector pack's legal_arrangement checks require the trustee, the
-- settlor and the beneficiaries, and verify a protector when one is recorded
-- (arrangement_parties: ER-058, "Identifying the identity of the Trustee,
-- Settlor, Trust Protector, Beneficiaries, or classes of Beneficiaries";
-- DG-204). Until now public.party_link_role held only owner, director,
-- shareholder, signatory and representative, so no trust could meet the
-- check and none could be cleared.
--
-- 1. Four roles are added to public.party_link_role. The column, its grants
--    (20261208100300_row_level_security.sql) and the party_links policies
--    are unchanged: the same people write a trust's parties as write a
--    company's owners.
-- 2. app.party_links_arrangement_roles: a trustee, settlor, beneficiary or
--    protector is linked only beneath a party of kind legal_arrangement, for
--    every role (IL001).
-- 3. public.parties.beneficiary_class: the class of beneficiaries, in the
--    words of the trust's documents, where they are named as a class and not
--    as people. Only on a legal_arrangement, 1 to 500 characters, written
--    once and never written again, changed or cleared
--    (app.parties_beneficiary_class_once, IL001), as a holder of a link cannot take back an owner they listed.
--    The owner.added style event the app writes with it
--    (`arrangement.beneficiary_class_recorded`) keeps the same words on the
--    append-only record. Signed-in staff may write it (column grant); row
--    level security on parties is unchanged.
--
-- ALTER TYPE ... ADD VALUE may run inside a transaction from Postgres 12 on,
-- as long as the new values are not used in the same transaction. Nothing
-- below uses them as enum literals: the trigger compares the role as text,
-- and plpgsql bodies are not evaluated at creation.

alter type public.party_link_role add value if not exists 'trustee';
alter type public.party_link_role add value if not exists 'settlor';
alter type public.party_link_role add value if not exists 'beneficiary';
alter type public.party_link_role add value if not exists 'protector';

create function app.party_links_arrangement_roles() returns trigger
language plpgsql set search_path = ''
as $$
declare
  parent_kind text;
begin
  if new.role::text not in ('trustee', 'settlor', 'beneficiary', 'protector') then
    return new;
  end if;
  select p.kind::text into parent_kind from public.parties p where p.id = new.parent_party_id;
  if parent_kind is distinct from 'legal_arrangement' then
    raise exception 'A trustee, settlor, beneficiary or protector is recorded only beneath a trust or similar arrangement' using errcode = 'IL001';
  end if;
  return new;
end
$$;

revoke execute on function app.party_links_arrangement_roles() from public, anon, authenticated;

create trigger party_links_arrangement_roles
  before insert or update of role, parent_party_id on public.party_links
  for each row execute function app.party_links_arrangement_roles();
alter table public.party_links enable always trigger party_links_arrangement_roles;

alter table public.parties
  add column beneficiary_class text;

alter table public.parties
  add constraint parties_beneficiary_class_shape
  check (beneficiary_class is null or (length(btrim(beneficiary_class)) between 1 and 500 and kind = 'legal_arrangement'));

create function app.parties_beneficiary_class_once() returns trigger
language plpgsql set search_path = ''
as $$
begin
  -- Any write of the column once it is set is refused, even in the same
  -- words (adversarial review, 11 December 2026): two sends at once both
  -- read no class under read committed; the second must fail when it
  -- reaches the row, or each commits its own event. The trigger fires only
  -- when the column is named in the update (update of beneficiary_class).
  if old.beneficiary_class is not null then
    raise exception 'The class of beneficiaries is recorded once' using errcode = 'IL001';
  end if;
  return new;
end
$$;

revoke execute on function app.parties_beneficiary_class_once() from public, anon, authenticated;

create trigger parties_beneficiary_class_once
  before update of beneficiary_class on public.parties
  for each row execute function app.parties_beneficiary_class_once();
alter table public.parties enable always trigger parties_beneficiary_class_once;

grant update (beneficiary_class) on public.parties to authenticated;
