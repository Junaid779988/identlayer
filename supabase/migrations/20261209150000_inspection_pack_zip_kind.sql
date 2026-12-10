-- identlayer: the kind of an inspection pack's ZIP (bound store coverage,
-- 9 December 2026).
--
-- exportInspectionPack (apps/compliance/src/server/usecases/inspection.ts)
-- records the pack as an issued file of kind inspection_pack and the ZIP as it
-- was handed over as an issued file of its own, of kind inspection_pack_zip,
-- about the pack (INSPECTION_PACK_ZIP_KIND in
-- packages/core/src/platform/inspection.ts). The schema did not know the
-- second kind, so exporting a pack failed on Postgres for every role (found by
-- running the use-case on a store bound to the officer).
--
-- An enum value is added in a file of its own: a new value cannot be used in
-- the transaction that adds it. 20261209150100_bound_store_coverage.sql uses it.

alter type public.file_kind add value if not exists 'inspection_pack_zip';
