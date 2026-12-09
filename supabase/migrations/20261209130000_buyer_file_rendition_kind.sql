-- identlayer: the kind of a buyer file's PDF rendition (Supabase gaps,
-- 9 December 2026).
--
-- issueBuyerFile (apps/compliance/src/server/usecases/buyerFiles.ts) issues a
-- buyer file and then its PDF as an issued file of its own, of kind
-- buyer_file_pdf, about the buyer file (BUYER_FILE_PDF_KIND in
-- packages/core/src/platform/buyer-file.ts). The schema knew only
-- buyer_file and inspection_pack, and a file could only be about a deal, a
-- party or the organisation, so issuing a buyer file failed on Postgres for
-- every role (found by running the use-cases on a store bound to the
-- officer).
--
-- Enum values are added in a file of their own: a new value cannot be used in
-- the transaction that adds it. 20261209130100_officer_records_and_recovery.sql
-- uses them.

alter type public.file_kind add value if not exists 'buyer_file_pdf';
alter type public.file_subject_kind add value if not exists 'file';
