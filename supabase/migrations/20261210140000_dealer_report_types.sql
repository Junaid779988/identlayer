-- identlayer: the dealer report and the reply with transactions (bound store
-- coverage of the dealer workspace, 10 December 2026).
--
-- The M2 schema's report_type held the real estate pack's goAML types only.
-- The dealer pack (packages/core/src/sectors/ae-dpms.ts) drafts a DPMSR for a
-- cash sale at the threshold (DP-192, DG-094), and the core type list
-- (ReportTypeCode in packages/core/src/sectors/types.ts) also holds RFIT, the
-- fourth kind of reply to an FIU request (SR-074). On Postgres every dealer
-- report draft failed with 22P02, so the trigger's officer-only
-- report.draft_sync_failed event was all that was left of it (found by
-- running the dealer's sales on a store bound to sales staff,
-- apps/compliance/src/server/auth/bound-sectors.postgres.test.ts).
--
-- Who may write or read a report is unchanged: the policies on reports do not
-- look at the type.
--
-- A status may not name either type either. Agents and dealer sales staff
-- read the status of their own deals and parties, so the rule of
-- 20261209100000_store_alignment.sql (step 6, no tipping off) now also
-- refuses dpmsr, rfi and rfit as words of a status, for every role.

alter type public.report_type add value if not exists 'DPMSR';
alter type public.report_type add value if not exists 'RFIT';

alter table public.parties drop constraint parties_status_names_no_report;
alter table public.parties add constraint parties_status_names_no_report
  check (status !~ '(^|_)(str|sar|rear|dpmsr|hrc|hrca|cnmr|pnmr|aif|aift|rfi|rfit|goaml|fiu|report|reported|reporting|reports|suspicious|suspicion)(_|$)');
alter table public.deals drop constraint deals_status_names_no_report;
alter table public.deals add constraint deals_status_names_no_report
  check (status !~ '(^|_)(str|sar|rear|dpmsr|hrc|hrca|cnmr|pnmr|aif|aift|rfi|rfit|goaml|fiu|report|reported|reporting|reports|suspicious|suspicion)(_|$)');
