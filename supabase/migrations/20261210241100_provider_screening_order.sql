-- identlayer: a provider's screening answers kept in the order they were read
-- (sumsub pass, 10 December 2026).
--
-- Ongoing monitoring can prompt two refreshes of one party's provider
-- screening at the same moment (two webhooks, or a webhook and an officer).
-- Each reads the AML case from Sumsub, then writes it. Without an order the
-- answer read first could be written last and stand as the latest, so a hit
-- the newer answer holds would drop out of the officer's queue until the
-- next refresh.
--
-- The AML case (https://docs.sumsub.com/reference/get-aml-case-data, read
-- 10 December 2026) has no version and no "updated at" of its own: only
-- `createdAt`, and per hit `monitoringUpdatedAt` and `review.modifiedAt`, all
-- to the second, and a hit that is gone takes its times with it. So the
-- version is the time our server read the answer (provider_observed_at, set
-- by the identity gateway when the answer arrives). Open question 147.
--
-- Rule: an insert whose provider_observed_at is earlier than one already kept
-- for the same organisation, party and list is refused with ILS01, and the
-- app keeps the newer answer. One writer per party and list at a time (an
-- advisory lock until the transaction ends), so two inserts at once are
-- compared, not both let through. Rows without provider_observed_at (our own
-- screening, earlier rows) are not ordered.

alter table public.screenings add column provider_observed_at timestamptz;

create function app.screenings_provider_order() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.provider_observed_at is null then
    return new;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('identlayer.screenings.' || new.org_id::text || '.' || new.party_id::text || '.' || new.list_id, 0));
  if exists (
    select 1 from public.screenings s
    where s.org_id = new.org_id
      and s.party_id = new.party_id
      and s.list_id = new.list_id
      and s.provider_observed_at > new.provider_observed_at
  ) then
    raise exception 'A newer answer from the provider is already on record' using errcode = 'ILS01';
  end if;
  return new;
end
$$;

create trigger screenings_provider_order
  before insert on public.screenings
  for each row execute function app.screenings_provider_order();

create index screenings_provider_order_idx
  on public.screenings (org_id, party_id, list_id, provider_observed_at)
  where provider_observed_at is not null;
