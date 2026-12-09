# Running on Supabase

How the app runs against a real Supabase project, what is built, how it is tested, and what the owner does to switch it on. Nothing in the repository holds a key. Every key comes from the host's environment.

## What is built

| Part | Where | What it does |
|---|---|---|
| Postgres store | `packages/db/src/postgres-store.ts` | The `Store` interface from `packages/core/src/platform/store.ts` on the schema in `supabase/migrations`. |
| Column map | `packages/db/src/tables.ts` | Which table and column holds each field of each Store row. |
| Driver | `packages/db/src/driver.ts` | postgres.js over `SUPABASE_DB_URL`. Server only. |
| Memberships of a person | `packages/db/src/memberships.ts` | Every organisation a signed-in person belongs to, read under row-level security as that person. |
| Store contract | `packages/db/src/contract.ts` | One suite of the Store's rules, run against the local store and the Postgres store. |
| Schema alignment | `supabase/migrations/20261209100000_store_alignment.sql` | The changes the app's rows needed (see below). |
| Supplier files, programme records, engagement entries, append order | `supabase/migrations/20261209110000_append_order.sql` | Lets `risk_assessments` hold supplier file entries, compliance programme records and engagement entries, and pins the order of rows written at the same time (see below). |
| Platform records | `supabase/migrations/20261209120000_platform_records.sql` | Only the platform accepts an officer approval or writes its own events (see below). |
| Officer records on a bound store, recovery log | `supabase/migrations/20261209130000_buyer_file_rendition_kind.sql`, `20261209130100_officer_records_and_recovery.sql` | Officers save supplier checks, programme records, engagement entries and a party's rating as themselves; the acceptance id cannot be squatted; the second factor reset log is the app's alone; buyer file PDFs; the owner chooses the sector (see below). |
| Accounts gateway | `apps/compliance/src/server/auth/accounts.ts`, `accounts-production.ts` | Supabase mode: invites a new person by email (`auth.admin.inviteUserByEmail`), reads a person's name (`auth.admin.getUserById`) and removes their authenticator apps after an approved reset (`auth.admin.mfa.listFactors`, `auth.admin.mfa.deleteFactor`), with the service role key. With the fake sign-in provider, the same over its made-up people. Without either it still refuses. |
| Second factor reset | `packages/core/src/platform/second-factor-reset.ts`, `src/server/usecases/secondFactorReset.ts`, `requestSecondFactorReset` in `src/server/system-account.ts` | A person who lost their authenticator app asks on `/auth/second-factor`; another owner, past their own second factor, approves it on `/app/team`; their apps are removed and they set up a new one at the next sign-in. Each step is an event (see below). |
| Auth provider | `apps/compliance/src/server/auth/provider.ts` | Supabase Auth behind one interface: password sign-in, sign-up, magic link, code exchange, current user and assurance level, and the second factor (an authenticator app: `mfa.listFactors`, `mfa.enroll`, `mfa.challengeAndVerify`, `mfa.unenroll`, `mfa.getAuthenticatorAssuranceLevel` of supabase-js, nothing else). Not configured without keys. |
| Fake auth provider | `apps/compliance/src/server/auth/fake-provider.ts`, `totp.ts` | The same interface with made-up people, real TOTP codes and no network, for tests and end to end runs. Used only when `IDENTLAYER_FAKE_AUTH_FILE` is set, the Supabase Auth settings are not, and every host `SUPABASE_DB_URL` would connect to is this computer, read the way the driver reads it: the address part, a list of hosts, and a `host` or `hostaddr` in the query (`fakeAuthFileFrom` in `config.ts`). |
| Sign-in screens | `/sign-in` (`src/app/(auth)/sign-in/page.tsx`), `/sign-up` (`src/app/(auth)/sign-up/page.tsx`: name, email, password, brokerage), `/auth/second-factor` (`src/app/auth/second-factor/page.tsx`, `src/server/auth/second-factor.ts`) | In supabase mode with a sign-in service: email and password, a sign-in link, then the second step for every role that needs it (everyone but agents and viewers): set up an authenticator app or enter its code. Local mode shows the demo people as before. |
| Store bound to the person | `apps/compliance/src/server/auth/bound-store.ts`, `personBase()` in `src/server/context.ts` | In supabase mode a signed-in person's use-cases run on a Postgres store bound to them: every read and write of a table as that person, with their session's assurance level, under row-level security. Events are the exception (see below). |
| Session mapping | `apps/compliance/src/server/auth/session-map.ts`, `supabase-session.ts` | A Supabase session becomes the app's `SessionUser` from the person's membership rows. |
| Sign-up | `apps/compliance/src/server/auth/sign-up.ts` | The person in Supabase Auth, then the organisation and their owner membership. |
| Server actions | `apps/compliance/src/server/auth/actions.ts` | Sign in with a password, email a sign-in link, sign up, sign out, start an authenticator app, confirm a code. Sign-in sends a role that needs the second factor to `/auth/second-factor` (`pathAfterSignIn` in `src/server/access.ts`). |
| Link landing | `/auth/callback` (`src/app/auth/callback/route.ts`, `src/server/auth/callback.ts`) | Finishes a magic link or an email confirmation, then sends the person to the home of their membership. |
| Seams filled | `getSupabaseStore()` in `src/server/data.ts`, `readSupabaseSession()` in `src/server/session.ts` | Both now call the code above, and still throw `NotConfiguredError` without their settings. |

## Settings

| Variable | Needed for | Value |
|---|---|---|
| `IDENTLAYER_DATA_MODE` | Everything | `supabase`. Anything else is the local demo mode. |
| `SUPABASE_DB_URL` | The store | The connection string of the project's `postgres` role, from the project's database settings. The store switches to `service_role` and `authenticated` inside every transaction, so it needs a role that may do both, which `postgres` may on Supabase. Port 6543 (the transaction pooler) works: the driver turns prepared statements off for it. |
| `SUPABASE_URL` | Sign-in | The project's API address, `https://<project-ref>.supabase.co`. Plain `http` is accepted for `localhost` and `127.0.0.1` only. |
| `SUPABASE_ANON_KEY` | Sign-in | The project's public anon key. |
| `IDENTLAYER_BASE_URL` | Sign-in links | The app's public address. Magic links and confirmation emails land on `<IDENTLAYER_BASE_URL>/auth/callback`. |
| `SUPABASE_SERVICE_ROLE_KEY` | Nothing yet | Read by `config.ts` for a later accounts gateway. Not used by any code path today. |
| `IDENTLAYER_FAKE_AUTH_FILE` | Tests only | The fake sign-in provider's file of made-up people. Ignored when `SUPABASE_URL` or `SUPABASE_ANON_KEY` is set, or when `SUPABASE_DB_URL` would reach any other computer (including through `?host=`). Never set it on a hosted server. |

Without `SUPABASE_DB_URL` every data read throws `NotConfiguredError`. Without `SUPABASE_URL` and `SUPABASE_ANON_KEY` every session read throws it. Every gated page then fails closed, as before this work. The e2e spec `e2e/store.spec.ts` checks this.

Never put any of these values in the repository, in a `.env` file that is committed, or in a log. The code logs no connection string and no key.

## Setting up a project (owner)

1. **Choose the region.** Open questions 19 and 20 (data residency, and which regions exist) are not answered. Decide them first.
2. **Create the project** in the Supabase dashboard. Keep the database password: it is part of `SUPABASE_DB_URL`.
3. **Apply the migrations** in `supabase/migrations`, in file-name order, as the `postgres` role, for example `psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f <file>` for each file. The first migration stops with a clear message if the role cannot bypass row-level security. Do not run `supabase/tests`: it is a test harness, not a migration.
4. **Expose only `public` through the API, or nothing.** Schema `app` holds the helpers policies call and must not be exposed (`supabase/README.md`, "What is not covered"). The app never calls the Data API (PostgREST): it reaches Postgres through `SUPABASE_DB_URL`. Every signed-in person holds their own access token in their session cookie, so anything the Data API exposes, they can query directly as `authenticated`. Row-level security is what stops them, and the tests here prove it, but exposing no schema at all removes that route. If the dashboard offers a switch to turn the Data API off, use it.
5. **Auth settings.** Set the site address to `IDENTLAYER_BASE_URL` and add `<IDENTLAYER_BASE_URL>/auth/callback` to the allowed redirect addresses. Keep email confirmation on. Turn on a second factor (TOTP): the database lets an owner, admin, officer or deputy officer read their organisation's records only at assurance level `aal2`, and `/auth/second-factor` uses TOTP to get there.
6. **Set the variables** above in the host's environment, then restart the app.
7. **Check** `/status`: the data store row reads the database and verifies every organisation's event chain.

## How the store runs

Every statement runs in its own transaction, under a database role set for that transaction only, exactly as PostgREST would run it:

- **`service_role`**: the server's own identity, for the bare store (`getStore()`), the system port, link holders and webhooks. Row-level security does not apply to it. Every integrity trigger does (`IL001` to `IL005` in `supabase/README.md`): it cannot update or delete an event, an issued file, a filing or an access log entry, cannot mark a deal cleared without an officer's decision, and cannot file a report that is not ready.
- **`authenticated`, as the caller**: every method that takes a caller (reports, report filings, decisions, event lists) runs as that person, with their user id and assurance level in the JWT claims. Row-level security then decides what comes back, whatever the code above it does. The store also confirms the caller against its own membership rows first, as the local store does, so a refusal looks the same in both modes.
- **A store bound to one person**: `createPostgresStore(client, { identity: { kind: 'user', userId, aal } })` runs every statement as that person. In supabase mode the app builds one per request for every signed-in person (`storeBoundToPerson` in `src/server/auth/bound-store.ts`, called from `personBase()` in `src/server/context.ts`), then wraps it exactly as in local mode (`scopeStoreToCaller`, `maskOfficerMaterial`, `guardDecidedStatus`, `guardAccountRecords`). The system port stays on the service role. Link holders, webhooks, jobs and the API still use the service role store, scoped by the app. Events are always appended as the service role, also on a bound store, because the database computes the chain and some events an agent's action causes are officer-only; the app's guards (`guardAccountRecords`) and the event rules in core decide what a person may append, and the database refuses the platform's own event kinds from any signed-in person (`20261209120000_platform_records.sql`). Reading events runs as the person.

The assurance level is the session's: `storeBoundToPerson` passes the level Supabase Auth gave this session both as the identity and as `callerAal` for that person (any other caller is claimed at `aal1`). So the database's own `aal2` check on officer material is now a second, independent check: an officer whose session has not passed the second factor reads no report, decision, risk assessment or officer-only event, even if a page were reached around the gate.

A person holds insert rights only on the columns they may set (`supabase/migrations/20261208100300_row_level_security.sql`). When the store runs as a person it leaves an empty value to the column's default instead of writing null, so adding a party does not try to write its risk rating or identity check reference.

## What the alignment migration changes

The M2 schema was written before the use-cases existed. `20261209100000_store_alignment.sql` makes it hold the rows the app writes, and keeps every earlier rule:

| Change | Why |
|---|---|
| `parties.status` and `deals.status` are text with a format check | The app's words (`with_compliance`, `cleared`, `on_hold`, `submitted`) were not in the closed sets. |
| `cleared` needs a decision to proceed, as `approved` and `completed` do; `declined` follows a decline or an exit; an exit holds the status at `exited` or `declined` | The app shows a cleared deal as `cleared` and an exit as `declined`. The rule "only an officer's decision sets an outcome" is unchanged. |
| Decision kind `hold` | The app records a hold. It sets no status; the app writes `on_hold`. |
| Event actor `link:<uuid>` | A buyer or seller acting through their link. |
| `verifications.reject_type`, `source_of_funds.amount_aed`, `match_decisions.list_entry_hash` | Fields the Store rows have. |
| A share may name its consent by the event's hash | The app keeps the hash of the consent event. A hash must belong to an event of the same organisation (`IL004`). |
| No deal or party status may name a report (`str`, `sar`, `goaml`, `fiu`, `report`, `suspicious` and the other report words, as whole words of the status) | Agents read the status of their own deals and parties. Before this migration the status was a closed set; as text it must still never say that a report exists (no tipping off). Refused with `23514`, for every role. |
| An exit sets the status to `declined`, not `exited` | Agents read the status. The app shows an exit as declined so nobody outside compliance learns which kind of refusal it was; the database set `exited` in the same statement as the decision, before the app wrote its own word. `exited` is still accepted after an exit. |
| The assessment's rating is no longer copied to `parties.risk_rating`; a party's rating must come from an assessment and may not be higher than the latest one | The assessment's rating is the officer's and counts officer-only reasons. The app writes the rating everyone may see (`assessmentVisibleToAll`). The old trigger copied the officer's rating onto the party, where agents read it, and the old guard then refused the app's own write, so the officer's rating stayed (tipping off). |
| A filing needs the officer, a deputy officer or the managed officer named for the organisation | Before, any managed officer assigned to the client could insert a filing straight into the database, which the store and the app refuse. The insert policy now also needs `app.can_decide`, and the `IL002` guard checks the named officer. |

`supabase/tests/98_store_alignment.sql` and `packages/db/src/database.test.ts` test each of these.

## Supplier files, programme records and the order of entries

`20261209110000_append_order.sql`. The app keeps supplier due diligence entries (`packages/core/src/platform/dealer.ts`), compliance programme records (`programme-records.ts`) and the officer's entries on an engagement of a corporate service provider or auditor (`engagement.ts`) as rows of the append-only `riskAssessments` collection. Before this migration the Postgres store refused all three: `subject_type` allowed only deal and party, `subject_id` had to be a uuid and `rating` allowed only low, medium and high.

| Change | Why |
|---|---|
| `subject_type` and `rating` are text with one check per kind: a deal or party assessment names a row and a real rating; a supplier file entry names `supplier:<party uuid>` and rating `none`; an engagement entry names `engagement:<deal uuid>` and rating `none`; a programme record names `business`, `policy:<topic>` or `course:<id>` and nothing else | The three kinds the app writes. Nothing else is accepted (`23514`), so a programme row can never pose as a supplier file or an engagement entry. |
| `subject_ref` holds the subject of a supplier file or programme record; `subject_key` (generated) is the one subject the store lists and filters by | A deal or party stays a uuid in `subject_id`, so every earlier rule that joins on it is unchanged. |
| The subject check (`IL004`) also checks the party of a supplier file and the deal of an engagement entry | Neither can be about a record of another organisation. |
| A supplier file counts as evidence against its party, an engagement entry against its deal (`IL005`) | The party or deal cannot be deleted. |
| `append_seq`, set by the database, never by a caller (`428C9`) | The store lists rows by `created_at` and then `append_seq`. `created_at` is `now()`, the start of the writing transaction, so two entries can carry the same time, and a tie broken by the random id could show an earlier check of a supplier file step as the latest. The local store already keeps append order (`readSupplierRows` in core); this makes Postgres do the same. |
| The party rating guard (`IL003`) reads the latest assessment by `created_at` and then `append_seq` | It broke a tie by the random id, so of two assessments written in one transaction it could read the earlier, higher one and let the party show a rating above the last assessment (review). |

The table stays append-only for every role, and only the server writes these kinds: `authenticated` gets no new insert column. This also means an officer working on a store bound to them cannot yet save a supplier check, a programme record or an engagement entry in supabase mode: the insert of `subject_ref` is refused (`42501`). Opening it needs a reviewed column grant and policy per kind: done in `20261209130100_officer_records_and_recovery.sql` (next section). `packages/db/src/append-order.test.ts` tests each of these, including two entries written in one transaction with the later one holding the smaller id. `supabase/tests/93_attack_append_only.sql` now leaves identity columns the database always sets out of the rows it tries to write. `supabase/tests/80_developer.sql` now also accepts `23514` for a share with no consent, because the not-null rule became a check constraint.

## Platform records

`20261209120000_platform_records.sql` (review of the store work). The app reads two things as the platform's word, and the database did not keep them to the platform:

| Change | Why |
|---|---|
| A signed-in person can no longer write `officer_approvals.approved_at`, by grant and by policy | The app counts a row with `approved_at` as the platform's acceptance of the officer, which opens decisions, reports and filings. An owner or admin held insert on that column, so with their own access token (the Data API, or a store bound to them reached around the app's guard) they could accept their own officer. Uploading an approval for the platform to check still works. |
| No signed-in person may append an event of the platform's kinds: `officer_approval.approved`, `officer_approval.returned.<reason>`, `organisation.suspended`, `organisation.read_only`, `organisation.reinstated` | The app reads the emergency state and returned uploads from these events. The owner of a suspended organisation could append `organisation.reinstated` and reinstate it; an agent could suspend their own organisation. |

`supabase/tests/99_review_store.sql` and `apps/compliance/src/server/officer-approval.postgres.test.ts` test both.

## Officer records, a party's rating, the acceptance id and the reset log

`20261209130000_buyer_file_rendition_kind.sql` adds two enum values on their own (Postgres uses a new enum value only after the transaction that added it). `20261209130100_officer_records_and_recovery.sql` (Supabase gaps, 9 December 2026):

| Change | Why |
|---|---|
| `authenticated` may insert `risk_assessments.subject_ref`; the insert policy says per kind who writes: a deal or party assessment as before, with no `subject_ref`; a supplier file entry, an engagement entry and an unrated programme record by an officer here (`app.is_officer`: officer, deputy officer, an assigned managed officer); a rated programme record (the business risk sign-off) only by the named officer (`app.can_decide`). Each with `subject_id` empty and rating `none` where the kind has no rating | An officer's use-cases run on a store bound to them, so before this they could not save a supplier check, a programme record or an engagement entry. Owners, admins, agents, viewers, developers, platform staff, the anonymous role and an officer before the second factor still cannot (`42501`). |
| `officer_approvals`: an upload (no `approved_at`) may not have a version 5 id | The platform's acceptance of an upload uses a version 5 id made from the upload's id (`approvedRowId`). An owner writing straight to the database could take that id with an upload and so block the acceptance. Random ids (version 4) are unaffected; the service role is held to the same rule. |
| No signed-in person may append a `second_factor.*` event | The reset request, approval and reset are written only through the server (the request by the system port, the rest as the approving owner through the events port, which appends as the service role). A person could otherwise write an approval of their own reset. |
| `authenticated` may update `parties.risk_rating`; the rating guard refuses anyone but an officer here (`42501`) and, as before, a rating above the latest assessment (`IL003`) | `assessPartyRisk` and `assessEngagementRisk` write the rating as the officer. An agent may still edit the other party columns. |
| `files`: a `buyer_file_pdf` names the buyer file it renders (`subject_type` `file`), read by whoever may read that buyer file | `issueBuyerFile` stores the PDF beside the buyer file. Before this the kind did not exist on Postgres and issuing failed. |
| `authenticated` may update `organisations.sector_pack_ids`, only to real estate brokerage, only while none is chosen, through the existing owner or admin policy | `chooseSector` runs on the owner's store; before this onboarding stopped at the sector step in supabase mode. The review found the first version let an owner move an organisation already working under another sector (a dealer, a provider) onto real estate brokerage's rules; now a sector, once chosen, is changed by no signed-in person (`42501`, `supabase/tests/99_supabase_gaps.sql` section 6b). |

The second factor reset itself (`packages/core/src/platform/second-factor-reset.ts`): the request is recorded only from the person's own session, signed in with their password and stopped at the second step; only an owner of the organisation, at `aal2`, and never the person who asked, may approve it; a request lapses after 24 hours (our own setting, open question 103); an approval that was recorded but whose reset did not finish can be finished by the same owner. The approval, the reset and its result are events on the person's membership, in the chain.

The authenticator app belongs to the person's account, not to one organisation, so removing it removes it for every organisation they sign in to. The review found that an owner could approve the reset of someone who is also an officer or owner of another organisation (or platform staff), and so, with that person's password, take them past the second factor there without anyone in that organisation agreeing. Now an owner may approve only the reset of someone who belongs to no other organisation (`organisationsOfPerson` on the system port, checked in `approveSecondFactorReset` and shown on `/app/team` as "No owner here can approve this reset."). What should happen for a person in several organisations is open question 104. `src/server/auth/accounts.postgres.test.ts` tests the refusal.

## Tests

| Command | What it proves |
|---|---|
| `pnpm --filter @identlayer/db test` | The store contract on the local store and on the Postgres store (PGlite, every migration applied); the database rules below; memberships of a person. |
| `IDENTLAYER_TEST_DATABASE_URL=postgres://<superuser>@127.0.0.1:<port>/postgres pnpm --filter @identlayer/db test` | The same, and again on a real Postgres server, with the migrations applied as the non-superuser `postgres` role, as on Supabase. The URL must be a throwaway server: the tests create and drop databases. `DB_TEST_KEEP=1 scripts/db-test.sh` leaves one running on port 54329 with superuser `supabase_admin`. |
| `scripts/db-test.sh` | The SQL suite in `supabase/tests`, including the alignment migration. |
| `pnpm --filter @identlayer/compliance test` | The auth provider (including the second factor), settings, session mapping and sign-up, against a fake Supabase Auth client; the fake provider and TOTP codes (RFC 6238 test values). On PGlite, and again on the server when `IDENTLAYER_TEST_DATABASE_URL` is set: accepting an officer approval through the real use-cases and system port (`src/server/officer-approval.postgres.test.ts`); use-cases on a store bound to the signed-in person, and an officer taken from sign-in through the second factor to that store (`src/server/auth/bound-store.postgres.test.ts`); sign-up (`sign-up.postgres.test.ts`, PGlite only); the main use-cases on stores bound to each person: an agent's deal, party, link and payment, the buyer's link flow, the officer's queue, risk, enhanced checks, source of funds, report, filing, decisions and buyer file, the deputy's suspicion flag, the compliance programme, a dealer's supplier file and a provider's engagement, each with the people who must be refused (`src/server/auth/bound-usecases.postgres.test.ts`); naming a new officer during onboarding through the accounts gateway and the owner's store, and a second factor reset from request to new app, with every refusal (`src/server/auth/accounts.postgres.test.ts`); the admin API calls against a stand-in (`accounts.test.ts`). |
| `e2e/store.spec.ts` (project `store`) | A production build in supabase mode: without auth keys sign-in says it is not set up, every surface fails closed, the link callback refuses; with `SUPABASE_DB_URL` the status page and a buyer link read Postgres. Steps at the top of the file. |
| `e2e/second-factor.spec.ts` (project `second-factor`) | A production build in supabase mode with the fake sign-in provider and a throwaway Postgres: a wrong password and an unknown email get the same answer; an officer signs in, is sent to the second step, cannot see the console before it, sets up an authenticator app, gets a wrong code refused and lands on the console after the right one; a new session asks for the code; sign out ends the session; an agent goes straight to the workspace; the sign-up form creates an organisation and refuses the same email again; a person stopped at the second step asks for a reset once (asking again says a request already waits) and the console stays closed to them. At 390 and 1440. `scripts/store-e2e-setup.ts` makes the database and the made-up people. Steps at the top of the file. |

`IDENTLAYER_TEST_DATABASE_URL` test runs share one template database per set of migrations (`identlayer_store_template_<hash>`), built once under an advisory lock, so parallel test files no longer rebuild it under each other. It stays on the throwaway server until the server is removed.

### What the database tests prove

On PGlite and on Postgres 16:

- An agent, at `aal1` and at `aal2`, selects no row of `reports`, `report_filings`, `screenings`, `match_decisions`, `decisions`, `risk_assessments`, `enhanced_checks` or `events`, by any query, while the service role and the officer read rows of each. A viewer, an admin and a developer select no report, filing or event row. An officer at `aal1` reads no report. The agent's timeline (`event_timeline`) leaves out officer-only events and has no `seq`. A store bound to the agent gets empty lists for all of these and still reads the agent's own deal.
- Nobody can update or delete an event: not the agent, not the officer (`42501`), not the service role and not the table owner (`IL001`). The same for issued files, filings, access log entries, decisions, match decisions and risk assessments. Truncating events is refused. The event chain still verifies afterwards.
- With the triggers switched off by the owner, an edited event is caught by `verify_event_chain`.
- Attacks as a signed-in person sending SQL straight to the database (as the Data API would run it): an agent cannot mark their deal cleared, approved or completed, nor undo a decline; no status may name a report; a managed officer who is assigned but not named cannot record a decision or a filing; platform staff and a developer read no officer material, deal or party of a brokerage and get an empty timeline; the anonymous role reads nothing; a party shows only the rating everyone may see; an exit reads as declined.
- The store contract also checks, on both stores, that a managed officer who is not named can read but never file or decide, and that a caller who claims another role or organisation type is judged by their membership.

### What is not proven, and why

- **Supabase Auth itself.** No hosted project is available. The provider is tested against a fake client that follows supabase-js's documented answers, and the screens against the fake provider. That a real token carries `aal2` only after a verified second factor, that `challengeAndVerify` refreshes the session cookie through `@supabase/ssr` in a server action, the QR code image Supabase returns (supabase-js 2.120 returns it as a data address; the screen shows it as it is and encodes the SVG once, `src/components/account/qr.ts`, tested against that form only), the email templates, and the redirect allow-list are not tested.
- **PGlite runs the migrations as a superuser.** It has one superuser, called `postgres`. Row-level security still applies to `authenticated`, which is what the tests check. The real-server run applies the migrations as a non-superuser with `BYPASSRLS`, as on Supabase, and passes the same tests.
- **PostgREST.** The app talks to Postgres directly, not through PostgREST, so the PostgREST questions in `supabase/README.md` ("Not testable without a real Supabase project") still stand for anyone who uses the API keys against the REST endpoint.
- **The app's use-cases on Postgres.** The contract covers the Store's own rules. The seed and most use-case tests run on the local store only, because the seed's ids are not uuids (next section). On the store bound to the person, the use-cases listed in the tests table above have run and pass. Not run there yet: the managed desk, the developer workspace, platform admin screens, team invitations, settings and billing, exports and the inspection pack, the sample deal, and the screening flows. Each may still hit a column the person holds no grant for.
- **Dealer, provider and auditor workspaces on a uuid organisation.** `workspaceOpenFor` (`src/config/availability.ts`) opens them only for the demo organisations, whose ids are not uuids, so in supabase mode no real organisation reaches them. `bound-usecases.postgres.test.ts` stubs that rule to run their use-cases; opening them for real organisations is a product decision.
- **The Supabase Auth admin API.** `inviteUserByEmail`, `getUserById` and `mfa.listFactors` and `mfa.deleteFactor` of `auth.admin` are called as supabase-js 2.120 documents them (the admin MFA calls are marked experimental there) and tested against a stand-in only. The invitation email, what an invited person sees, and how they set a password are not tested.

## Differences between the two stores

The contract suite runs the same assertions on both, with these exceptions, each switched by the harness:

| Difference | Local store | Postgres store |
|---|---|---|
| Ids | Any string | Uuids. Reading an id that is not a uuid finds nothing; writing one throws `StoreValueError`. |
| Time of an event, a decision, a filing | The `at` given, or the store's clock | The database's clock. The chain is computed by the database, so the time it hashes is its own. |
| Membership changes | No event | The database writes `membership.added` and the like to the chain (`memberships_audit`). |
| Who writes reports | Officer, deputy officer and owner | Officer, deputy officer and an assigned managed officer. The owner reads only (open question 97). |
| Filing | Any report, reference optional | Only a ready report, with a goAML reference. |
| A goAML reference before filing | Accepted | Refused: it is set by the filing. |
| A deal without an agent, a share without consent | Accepted | Refused. |
| Removing a deal or party with evidence against it | Accepted | Refused (`IL005`). |

## Not done

- **The sign-up screen end to end.** The form is built and its action tested against the fake provider and the fake Supabase client; no end to end run drives it in a browser yet.
- **The owner's approval of a reset in a browser.** The sign-up form and the request on `/auth/second-factor` run end to end (`e2e/second-factor.spec.ts`); the approval on `/app/team` is tested through the use-case and the action's parts only, because the end to end fixture has no owner.
- **A reset for someone who belongs to more than one organisation** cannot be approved by any owner (open question 104).
- **A sole owner who loses their authenticator app** has nobody to approve a reset. The app offers no way around that on purpose (one person never bypasses the second factor alone); what the platform does then is open question 102. Owners are not told when a request arrives: they see it on the team page.
- **An invited officer has no password.** They get Supabase's invitation email and land on `/auth/callback`; setting a password from there is not built, so they sign in with a sign-in link. If adding their membership fails after the invitation was sent, the invited person stays in Supabase Auth without one; removing them needs the admin API's delete, which is not used.
- **The accounts gateway's lists.** In supabase mode `findByEmail` and `list` answer nothing, so the platform admin screens show no names from Supabase Auth.
- **The managed desk on a bound store.** A managed officer working on a client gets a store bound to them like everyone else; row-level security lets an assigned managed officer read the client. No test runs the desk's use-cases on it yet.
- **Storage** (`createSupabaseStorage()`) is still a seam.
- **The status page** says "Local demo store" for the data store row in either mode (`system.json`, `status.dataStoreLocal`).
- **A hold is visible in the raw status.** After a hold the app writes `on_hold` to the deal and party, and shows people outside compliance "With compliance". Through the Data API an agent reads the raw `on_hold`. Turning the Data API off (setup step 4) closes that route; otherwise the app would need to keep the hold off the status column.
- **Sign-up leaves a person without an organisation if the second step fails.** `signUpWithSupabase` creates the person in Supabase Auth first. If creating the organisation then fails, the address is taken and a retry says so. Removing the person needs the service role key and the Auth admin API, which are not used yet. `src/server/auth/sign-up.postgres.test.ts` runs sign-up against the real system port on the Postgres store, and passes.
