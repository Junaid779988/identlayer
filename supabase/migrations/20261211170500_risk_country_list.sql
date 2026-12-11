-- identlayer: the high-risk country list a rating was assessed against
-- (country limits pass, 11 December 2026).
--
-- A risk assessment reads the high-risk country list (MoET circular
-- MoET/AML/002/2026, apps/compliance/src/server/usecases/_countries.ts). The
-- list changes up to three times a year (CR-037). To see that a stored rating
-- was assessed against another list, or against none, the row keeps which
-- list it read: its source name, its date and its countries (core
-- `CountryListStamp`, packages/core/src/engine/countries.ts). An event keeps
-- only the hash of its payload (packages/core/src/platform/events.ts), so the
-- row is the only place it can be read back.
--
-- Null on a rating assessed with no list, and on every row stored before this
-- migration: the app then asks the officer for a new assessment, and the old
-- rating stays on record (the table is append-only). Nothing is re-rated by
-- the database or the app.

alter table public.risk_assessments
  add column country_list jsonb;

alter table public.risk_assessments
  add constraint risk_assessments_country_list_shape
  check (
    country_list is null
    -- `is true`: a missing key gives null, which a check alone would let through.
    or (
      jsonb_typeof(country_list) = 'object'
      and jsonb_typeof(country_list -> 'sourceName') = 'string'
      and jsonb_typeof(country_list -> 'asOf') = 'string'
      and jsonb_typeof(country_list -> 'countries') = 'array'
    ) is true
  );

grant insert (country_list) on public.risk_assessments to authenticated;
