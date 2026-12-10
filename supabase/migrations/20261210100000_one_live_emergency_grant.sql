-- identlayer: one live emergency access grant per person per organisation
-- (integrity pass, 10 December 2026).
--
-- requestEmergencyAccess (apps/compliance/src/server/usecases/emergencyAccess.ts)
-- refused a second grant while the same platform admin held a live one for
-- the same organisation, but it read the grants and then wrote the new one in
-- two steps. Two requests at the same moment both read "none live" and were
-- both granted: two rows, two emergency_access.granted events, one emergency.
--
-- Now the table itself refuses it. The periods of two grants of the same
-- person for the same organisation may not overlap, from the start the
-- database stamps (emergency_access_stamp) up to the end, the end exclusive
-- as everywhere else (emergencyGrantStatus in packages/core). A grant cannot
-- be backdated or extended, so "no two periods overlap" is the same as "at
-- most one grant live at any moment". An exclusion constraint holds under
-- every isolation level and for every role, the service role and the table
-- owner included: the second of two concurrent inserts waits for the first
-- and is refused with 23P01 (exclusion_violation) once it commits.
--
-- btree_gist gives uuid its equality in a GiST index. It is one of the
-- extensions Supabase offers, created in the `extensions` schema like
-- pgcrypto (20261208100000_schema.sql).
--
-- A database that already holds overlapping grants of one person for one
-- organisation cannot take this constraint. None can exist on a new project.

create extension if not exists btree_gist with schema extensions;

alter table public.emergency_access
  add constraint emergency_access_one_live_grant
  exclude using gist (
    org_id with =,
    platform_user_id with =,
    tstzrange(granted_at, expires_at, '[)') with &&
  );
