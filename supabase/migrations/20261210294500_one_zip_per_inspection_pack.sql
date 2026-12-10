-- identlayer: one ZIP per inspection pack (parity pass, 10 December 2026).
--
-- An export writes two issued files in one transaction: the pack (kind
-- inspection_pack) and its ZIP (kind inspection_pack_zip, subject the pack,
-- 20261209150000_inspection_pack_zip_kind.sql and
-- 20261209150100_bound_store_coverage.sql). A download reads the pack's ZIP
-- (openZip in apps/compliance/src/server/usecases/inspection.ts). Nothing
-- kept a pack to one ZIP: an officer could insert a second ZIP for any pack
-- of the organisation through the Data API (files_insert lets an officer
-- insert any kind), and a download would then serve whichever came last.
--
-- A pack's ZIP is written once, with the pack. A second one for the same pack
-- breaks this unique key (SQLSTATE 23505) for everyone, the service role and
-- the table owner included. The store turns that into
-- InspectionZipExistsError (packages/db/src/postgres-store.ts); the local
-- store refuses the same with no await between the check and the write
-- (packages/core/src/platform/local-store.ts).
--
-- No hosted project exists yet, so no stored pack can already hold two ZIPs.

create unique index files_one_zip_per_pack
  on public.files (org_id, subject_id)
  where kind = 'inspection_pack_zip';
