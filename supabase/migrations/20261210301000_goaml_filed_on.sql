-- identlayer: the day a report was filed in goAML (parity review, 10 December 2026).
--
-- "Mark as filed in goAML" asks the officer for the reference and the day
-- they filed (markReportFiled, apps/compliance/src/server/usecases). filed_at
-- is the moment the filing is recorded here, stamped by the database
-- (app.stamp_filed_at, 20261208100400_hardening.sql), so it cannot carry the
-- day the officer typed. That day was kept only in the filing event's
-- payload, and an event keeps only the hash of its payload
-- (packages/core/src/platform/events.ts), so the day was lost.
--
-- goaml_filed_on keeps it on the append-only filing row. It is the officer's
-- statement, as they typed it, and can never be after the Dubai day of the
-- recording (Asia/Dubai, UTC+4, no daylight saving: IANA tz database, as
-- core dubai-date.ts). The check runs after the before-insert trigger that
-- stamps filed_at. Null on a filing recorded without one.
--
-- No hosted project exists yet, so no stored filing lacks the day.

alter table public.report_filings
  add column goaml_filed_on date;

alter table public.report_filings
  add constraint report_filings_goaml_filed_on_not_after_recording
  check (goaml_filed_on is null or goaml_filed_on <= (filed_at at time zone 'Asia/Dubai')::date);

grant insert (goaml_filed_on) on public.report_filings to authenticated;
