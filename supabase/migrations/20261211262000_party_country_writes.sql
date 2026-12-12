-- Countries pass (11 December 2026): who changes a party's countries once
-- the party is recorded.
--
-- public.parties.residence_country and nationality_country feed the country
-- risk factor (brief 13: "residence or nationality in high-risk or
-- increased-monitoring jurisdictions"; the pack's factor and floor, ER-094)
-- and a company applicant's country at Sumsub (question 377). Signed-in
-- people held update on both columns (20261208100300_row_level_security.sql),
-- so an agent could change a country on a party of their deal straight
-- through the Data API, with no event and no trace of the earlier value,
-- since only the service role appends events. The update grant is revoked.
-- A country given when the party is first recorded is unchanged (the insert
-- grant stays). The app sets or corrects a country afterwards as the service
-- role, with its `party.country_recorded` event, whose summary keeps the
-- earlier value, in one transaction (recordPartyCountries in the system
-- port, apps/compliance/src/server/system.ts), after its own check of who
-- may: an officer or deputy, or the holder of the party's link.

revoke update (residence_country, nationality_country) on public.parties from authenticated;
