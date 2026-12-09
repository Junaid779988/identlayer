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
| Auth provider | `apps/compliance/src/server/auth/provider.ts` | Supabase Auth behind one interface: password sign-in, sign-up, magic link, code exchange, current user and assurance level. Not configured without keys. |
| Session mapping | `apps/compliance/src/server/auth/session-map.ts`, `supabase-session.ts` | A Supabase session becomes the app's `SessionUser` from the person's membership rows. |
| Sign-up | `apps/compliance/src/server/auth/sign-up.ts` | The person in Supabase Auth, then the organisation and their owner membership. |
| Server actions | `apps/compliance/src/server/auth/actions.ts` | Sign in with a password, email a sign-in link, sign up, sign out. |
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

Without `SUPABASE_DB_URL` every data read throws `NotConfiguredError`. Without `SUPABASE_URL` and `SUPABASE_ANON_KEY` every session read throws it. Every gated page then fails closed, as before this work. The e2e spec `e2e/store.spec.ts` checks this.

Never put any of these values in the repository, in a `.env` file that is committed, or in a log. The code logs no connection string and no key.

## Setting up a project (owner)

1. **Choose the region.** Open questions 19 and 20 (data residency, and which regions exist) are not answered. Decide them first.
2. **Create the project** in the Supabase dashboard. Keep the database password: it is part of `SUPABASE_DB_URL`.
3. **Apply the migrations** in `supabase/migrations`, in file-name order, as the `postgres` role, for example `psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f <file>` for each file. The first migration stops with a clear message if the role cannot bypass row-level security. Do not run `supabase/tests`: it is a test harness, not a migration.
4. **Expose only `public` through the API, or nothing.** Schema `app` holds the helpers policies call and must not be exposed (`supabase/README.md`, "What is not covered"). The app never calls the Data API (PostgREST): it reaches Postgres through `SUPABASE_DB_URL`. Every signed-in person holds their own access token in their session cookie, so anything the Data API exposes, they can query directly as `authenticated`. Row-level security is what stops them, and the tests here prove it, but exposing no schema at all removes that route. If the dashboard offers a switch to turn the Data API off, use it.
5. **Auth settings.** Set the site address to `IDENTLAYER_BASE_URL` and add `<IDENTLAYER_BASE_URL>/auth/callback` to the allowed redirect addresses. Keep email confirmation on. Turn on a second factor (TOTP): the database lets an owner, admin, officer or deputy officer read their organisation's records only at assurance level `aal2`.
6. **Set the variables** above in the host's environment, then restart the app.
7. **Check** `/status`: the data store row reads the database and verifies every organisation's event chain.

## How the store runs

Every statement runs in its own transaction, under a database role set for that transaction only, exactly as PostgREST would run it:

- **`service_role`**: the server's own identity, for the bare store (`getStore()`), the system port, link holders and webhooks. Row-level security does not apply to it. Every integrity trigger does (`IL001` to `IL005` in `supabase/README.md`): it cannot update or delete an event, an issued file, a filing or an access log entry, cannot mark a deal cleared without an officer's decision, and cannot file a report that is not ready.
- **`authenticated`, as the caller**: every method that takes a caller (reports, report filings, decisions, event lists) runs as that person, with their user id and assurance level in the JWT claims. Row-level security then decides what comes back, whatever the code above it does. The store also confirms the caller against its own membership rows first, as the local store does, so a refusal looks the same in both modes.
- **A store bound to one person**: `createPostgresStore(client, { identity: { kind: 'user', userId, aal } })` runs every statement as that person. `database.test.ts` uses it to show what an agent gets back. The app does not use it yet (see "Not done").

The assurance level claimed for a caller is `aal2` by default (`callerAal` option). The app builds a caller only after its own session check, which reads the level from Supabase Auth and refuses an officer surface below `aal2` (`src/server/access.ts`). This means the database's own `aal2` check on reports, filings, decisions and events is not a second, independent check in the app today: the app's `Caller` carries no assurance level, so the store cannot pass the real one. Carrying the session's level on the caller (and passing it as `callerAal`) would make it one.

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

`supabase/tests/98_store_alignment.sql` and `packages/db/src/database.test.ts` test each of these. `supabase/tests/80_developer.sql` now also accepts `23514` for a share with no consent, because the not-null rule became a check constraint.

## Tests

| Command | What it proves |
|---|---|
| `pnpm --filter @identlayer/db test` | The store contract on the local store and on the Postgres store (PGlite, every migration applied); the database rules below; memberships of a person. |
| `IDENTLAYER_TEST_DATABASE_URL=postgres://<superuser>@127.0.0.1:<port>/postgres pnpm --filter @identlayer/db test` | The same, and again on a real Postgres server, with the migrations applied as the non-superuser `postgres` role, as on Supabase. The URL must be a throwaway server: the tests create and drop databases. `DB_TEST_KEEP=1 scripts/db-test.sh` leaves one running on port 54329 with superuser `supabase_admin`. |
| `scripts/db-test.sh` | The SQL suite in `supabase/tests`, including the alignment migration. |
| `pnpm --filter @identlayer/compliance test` | The auth provider, settings, session mapping and sign-up, against a fake Supabase Auth client. |
| `e2e/store.spec.ts` (project `store`) | A production build in supabase mode: without auth keys sign-in says it is not set up, every surface fails closed, the link callback refuses; with `SUPABASE_DB_URL` the status page and a buyer link read Postgres. Steps at the top of the file. |

### What the database tests prove

On PGlite and on Postgres 16:

- An agent, at `aal1` and at `aal2`, selects no row of `reports`, `report_filings`, `screenings`, `match_decisions`, `decisions`, `risk_assessments`, `enhanced_checks` or `events`, by any query, while the service role and the officer read rows of each. A viewer, an admin and a developer select no report, filing or event row. An officer at `aal1` reads no report. The agent's timeline (`event_timeline`) leaves out officer-only events and has no `seq`. A store bound to the agent gets empty lists for all of these and still reads the agent's own deal.
- Nobody can update or delete an event: not the agent, not the officer (`42501`), not the service role and not the table owner (`IL001`). The same for issued files, filings, access log entries, decisions, match decisions and risk assessments. Truncating events is refused. The event chain still verifies afterwards.
- With the triggers switched off by the owner, an edited event is caught by `verify_event_chain`.
- Attacks as a signed-in person sending SQL straight to the database (as the Data API would run it): an agent cannot mark their deal cleared, approved or completed, nor undo a decline; no status may name a report; a managed officer who is assigned but not named cannot record a decision or a filing; platform staff and a developer read no officer material, deal or party of a brokerage and get an empty timeline; the anonymous role reads nothing; a party shows only the rating everyone may see; an exit reads as declined.
- The store contract also checks, on both stores, that a managed officer who is not named can read but never file or decide, and that a caller who claims another role or organisation type is judged by their membership.

### What is not proven, and why

- **Supabase Auth itself.** No hosted project is available. The provider is tested against a fake client that follows supabase-js's documented answers. That a real token carries `aal2` only after a verified second factor, the email templates, and the redirect allow-list are not tested.
- **PGlite runs the migrations as a superuser.** It has one superuser, called `postgres`. Row-level security still applies to `authenticated`, which is what the tests check. The real-server run applies the migrations as a non-superuser with `BYPASSRLS`, as on Supabase, and passes the same tests.
- **PostgREST.** The app talks to Postgres directly, not through PostgREST, so the PostgREST questions in `supabase/README.md` ("Not testable without a real Supabase project") still stand for anyone who uses the API keys against the REST endpoint.
- **The app's use-cases on Postgres.** The contract covers the Store's own rules. The seed and the use-case tests run on the local store only, because the seed's ids are not uuids (next section).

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

- **Ids the app makes.** Fixed in the integration of M7 to M15: `newOrgId()` in `src/server/system-account.ts` now returns a plain uuid, and `approvedRowId()` in `packages/core/src/platform/account.ts` derives a uuid from the submission's id (name-based, from SHA-256). `src/server/auth/sign-up.postgres.test.ts` now passes. Accepting an officer approval on the Postgres store has no test of its own yet.
- **Sign-in screens.** The server actions and the callback exist. `/sign-in` and `/sign-up` still show "not set up here yet" outside local mode; the forms that call `signInWithPasswordAction`, `sendMagicLinkAction` and `signUpWithSupabaseAction` are for the owner of those pages. There is no screen yet for enrolling or entering a second factor.
- **Signed-in people on a store bound to them.** `buildUserCtx` (`src/server/ctx-factory.ts`) still wraps the bare store. Reports, filings, decisions and events already run as the caller under row-level security. Running the remaining collections as the caller too needs `ctx-factory.ts` to build `createPostgresStore(client, { identity })` per request.
- **The accounts gateway** (`createSupabaseAccounts()` in `src/server/gateways/accounts.ts`) still refuses. Sign-up goes through `signUpWithSupabase` instead, and the onboarding steps that invite a person check for local mode.
- **Storage** (`createSupabaseStorage()`) is still a seam.
- **The status page** says "Local demo store" for the data store row in either mode (`system.json`, `status.dataStoreLocal`).
- **A hold is visible in the raw status.** After a hold the app writes `on_hold` to the deal and party, and shows people outside compliance "With compliance". Through the Data API an agent reads the raw `on_hold`. Turning the Data API off (setup step 4) closes that route; otherwise the app would need to keep the hold off the status column.
- **Sign-up leaves a person without an organisation if the second step fails.** `signUpWithSupabase` creates the person in Supabase Auth first. If creating the organisation then fails, the address is taken and a retry says so. Removing the person needs the service role key and the Auth admin API, which are not used yet. `src/server/auth/sign-up.postgres.test.ts` runs sign-up against the real system port on the Postgres store, and passes.
