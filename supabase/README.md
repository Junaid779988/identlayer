# Database layer (M2)

Postgres schema, row-level security and integrity triggers for Supabase.

- `migrations/`: plain SQL, applied in file-name order on a fresh project.
  1. `..._schema.sql`: closed sets, tables, foreign keys, indexes.
  2. `..._access_helpers.sql`: the `app.*` functions that policies call.
  3. `..._integrity.sql`: append-only triggers, the events hash chain, "only an officer decides", report status.
  4. `..._row_level_security.sql`: grants, forced row-level security, policies.
- `tests/`: a self-contained test harness. Nothing in it is a migration.

## Run the tests

```
scripts/db-test.sh
```

Needs Postgres 16 binaries (`psql` on `PATH`; `initdb` and `pg_ctl` on `PATH` or under `/usr/lib/postgresql`). No Docker, no Supabase CLI, no network.

The script:

1. Uses the Postgres listening on `127.0.0.1:54329`, or starts a throwaway one there if nothing is listening, and stops it at the end. As root it runs the server as the `postgres` OS user.
2. Drops and recreates the database `identlayer_test`.
3. Applies `tests/00_shim.sql` as the superuser. The shim creates what a Supabase project provides: roles `anon`, `authenticated`, `service_role` and a non-superuser `postgres`; schema `auth` with `auth.users`, `auth.uid()`, `auth.jwt()` and `auth.role()` reading `request.jwt.claims`; `pgcrypto` in schema `extensions`; and Supabase's permissive default grants.
4. Applies every migration as `postgres`, as Supabase does.
5. Runs every other file in `tests/` in order, then eight concurrent writers against one event chain.
6. Prints the number of assertions that passed, or the first failure, and exits non-zero on failure.

Settings are environment variables, listed at the top of the script (`DB_TEST_PORT`, `DB_TEST_DIR`, `DB_TEST_SUPERUSER`, `DB_TEST_DATABASE`, `DB_TEST_KEEP`).

### How a test is written

Each test is a `DO` block. It signs in with `tests.login('a_agent1', 'aal1')`, which sets role `authenticated` and the JWT claims `sub`, `role` and `aal` for the rest of the transaction, exactly as PostgREST does for a real request. Assertions are `tests.ok(condition, label)`, `tests.throws(sql, label, sqlstates)` and `tests.lives(sql, label)`. A failed assertion raises an exception and stops the run.

`tests.become('service_role')` and `tests.become('postgres')` switch to the service role and to the table owner.

### Adding a table

`tests/10_every_table.sql` loops over `information_schema`. A new table fails the suite until it has row-level security enabled and forced, an organisation column, a select policy, no privileges for `anon`, and a row for each brokerage in `tests/02_fixture.sql` (`tests.seed_brokerage`). New tables start with no privileges for `anon` and `authenticated`: grant what the policies need.

## Who can do what

Policies never read a role from the token. They call helpers in schema `app`, which look the caller up by `auth.uid()` in `memberships`, `managed_assignments` and `emergency_access`.

| Helper | True for |
|---|---|
| `app.can_read_org(org)` | owner, admin, officer, deputy officer, viewer of a brokerage; an assigned managed officer; a platform admin with live emergency access |
| `app.can_manage_org(org)` | owner, admin, officer, deputy officer; an assigned managed officer |
| `app.is_agent(org)` plus `app.agent_sees_deal`, `app.agent_sees_party` | an agent, for their own deals and the parties on them (including the owners behind a company) |
| `app.is_officer(org)` | officer, deputy officer; an assigned managed officer |
| `app.can_decide(org)` | officer, deputy officer; the managed officer named for the organisation |
| `app.can_read_reports(org)` | officer, deputy officer, owner; an assigned managed officer; a platform admin with live emergency access |
| `app.can_write_reports(org)` | officer, deputy officer; an assigned managed officer |

Multi-factor: a membership with `mfa_required` (always true for owner, admin, officer, deputy officer) only counts when `auth.jwt() ->> 'aal'` is `aal2`. Managed officers and platform admins always need `aal2`. The one thing a privileged person can read at `aal1` is their own `memberships` rows, so the app can tell them a second factor is needed.

Tipping off:

- `reports`, `report_filings` and `legal_holds` have policies only through `can_read_reports` and `can_write_reports`. For an agent, viewer, admin or developer a select returns no rows, an insert fails with `42501`, and an update changes no rows.
- The `events` table is readable only through `can_read_reports`. Everyone else calls `public.event_timeline(org)`, which leaves out officer-only rows and does not return `seq`, `prev_hash` or `hash`, so a gap in the sequence cannot hint that something was hidden.
- A check constraint makes every event about a report officer-only.
- Agents do not read `screenings`, `match_decisions`, `decisions`, `risk_assessments` or `enhanced_checks`. They follow progress through the status of the deal or party.

The service role bypasses policies, as on every Supabase project. It does not bypass the triggers.

## What the database refuses for everyone

These are triggers, marked `ENABLE ALWAYS`, so they bind API callers, the service role, the table owner and superusers alike.

| Code | Rule |
|---|---|
| `IL001` | `events`, `files`, `access_log`, `shares`, `decisions`, `match_decisions`, `report_filings`, `officer_approvals`, `risk_assessments` and `emergency_access` reject update, delete and truncate. `reports` rejects delete and truncate. |
| `IL002` | A decision or match decision must name an officer or deputy officer of the organisation, or the managed officer named for it. A filing must name an officer, a deputy officer or an assigned managed officer. Emergency access is for platform admins. This does not depend on the session. |
| `IL003` | A report starts as `draft` and moves to `ready`, then to `filed`, and never back. It becomes `filed` only by inserting a `report_filings` row, and cannot change afterwards. A party or deal cannot be `approved`, `completed`, `declined` or `exited` unless its latest decision says so; recording a decision sets the status. `parties.risk_rating` follows the latest risk assessment. Only buyer files can be shared, and only with developer organisations. |
| `IL004` | A row cannot move to another organisation, and cannot be about a deal or party of another organisation. |

## How the events chain is computed

One chain per organisation. A `BEFORE INSERT` trigger takes a transaction-level advisory lock for the organisation, reads the last row, and sets:

- `seq`: 1 for the first event, then the previous `seq` plus 1.
- `prev_hash`: the previous row's `hash`, or 64 zeros for the first event.
- `created_at`: the clock time, cut to whole milliseconds.
- `hash`: lowercase hex of `sha256(utf8(prev_hash || canonical))`, computed with pgcrypto's `digest`. `prev_hash` is used as its 64-character hex text.

Whatever the caller sends for those four columns is replaced.

The canonical text is the output of `canonicalJson(body(event))` in `packages/core/src/platform/events.ts`: one JSON object, no whitespace, keys in this order.

```
{"actor":A,"at":"T","kind":K,"officerOnly":B,"orgId":"O","payloadHash":"P","seq":N,"subjectId":"S","subjectType":Y,"summary":M}
```

| Part | Column | Written as |
|---|---|---|
| A | `actor` | JSON string: a user id (lowercase uuid) or a system actor such as `system:cron` |
| T | `created_at` | UTC, `YYYY-MM-DDTHH:MM:SS.mmmZ`, the same as `Date.prototype.toISOString()` |
| K | `kind` | JSON string |
| B | `officer_only` | `true` or `false` |
| O | `org_id` | lowercase uuid |
| P | `payload_hash` | 64 lowercase hex characters |
| N | `seq` | decimal integer, no quotes |
| S | `subject_id` | lowercase uuid |
| Y | `subject_type` | JSON string |
| M | `summary` | JSON string |

JSON strings are escaped as `JSON.stringify` does. `id`, `prev_hash` and `hash` are not part of the canonical text.

To build an `EventRecord` for `verifyChain()` in `packages/core` from a row: `actor` as stored, `at` from `created_at` with `toISOString()`, `subjectId` and `orgId` as lowercase uuid text.

`public.verify_event_chain(org)` returns the `seq` of the first row that does not fit (wrong `seq`, wrong `prev_hash`, or a `hash` that is not the hash of the row), or null when the chain holds. Through the API it can be called by those who may read officer-only content.

The tests check two hashes against values computed by `computeEventHash()` in `packages/core`, including a summary with escapes, a control character, an accent and Arabic text.

Limits, stated plainly:

- A database owner can switch a trigger off. The chain does not prevent that; it makes an edit, a deletion or an insertion visible afterwards.
- Removing rows from the end of a chain leaves a shorter chain that still verifies. Catching that needs the latest hash to be kept outside this database. Not built.
- Under `REPEATABLE READ` or `SERIALIZABLE`, a second concurrent writer fails on `unique (org_id, seq)` and must retry. Under the default `READ COMMITTED` it waits for the lock and succeeds.

## Where this departs from docs/SCHEMA_PROPOSAL.md

| Departure | Why |
|---|---|
| The table is `organisations`, not `organizations` | The brief and the task use the British spelling throughout. |
| Child tables carry `org_id`, and foreign keys include it | Policies can scope every table by one column, and a row cannot point at another organisation's data. |
| `events.actor text` with `actor_user_id` generated from it | `packages/core` hashes `actor` as a string that is a user id or a system actor such as `system:cron`. |
| `events.payload_hash` is required; summaries are checked for one line, 200 characters, no email, no long number | The same rules as `appendEvent()` and `summaryProblems()` in `packages/core`. |
| `events` is read through `public.event_timeline()` by anyone who cannot see officer-only content | A policy can hide rows but not columns, and a gap in `seq` would tell an agent that something was hidden. |
| `access_log` also has `org_id`, `emergency_access_id`, `subject_type`, `subject_id`; `file_id` may be null | The brief requires every read under emergency access to be logged, and those reads are not all files. |
| `files.subject_type`, `created_by` on several tables, `decisions.decided_at`, `report_filings` columns, `retention_events.recorded_by` | The proposal names the tables but not every column the rules need. |
| `party_status` and `deal_status` are closed sets chosen here | The proposal says `status` and gives no values. See "Open choices". |
| `memberships.mfa_required` may also be true for agents and viewers | The proposal says it is true for every role except those two. Here it must be true for the privileged roles and may be switched on for the others. |
| A report becomes `filed` only through a `report_filings` row; one filing per report | "No code path files a report without a recorded human decision." |
| Status and risk rating are guarded by triggers | Rule 1 of the brief, enforced for the service role too. |
| `emergency_access` is capped at 24 hours and needs a reason of at least 10 characters | "Time-limited" and "a written reason" need a number. Both are check constraints and easy to change. |
| Membership changes, managed assignments and emergency access grants write events | The brief says the emergency flow "writes to the audit log". Team changes decide who can read reports, so they are recorded the same way. |
| Agents do not read `screenings`, `match_decisions`, `decisions`, `risk_assessments`, `enhanced_checks` | See "Open choices". |
| Admin is treated as a manager without officer-only content | The brief's table has no admin column. `packages/core` (`roleSeesOfficerOnly`) excludes admin too. |
| `links.purpose`, `screenings.result`, `source_of_funds.source_type`, `verifications.status` and `review_answer` are text with a format check, not enums | The proposal gives no values and `packages/core` types them as strings or leaves them to the provider. |

## Open choices for the product owner

1. **Agents and screening results.** The brief says agents see "parties and checks" on their own deals. Here agents see identity checks and source of funds, but not screening hits, match decisions, risk assessments or decision reasons, because a confirmed match leads to a freeze "without prior notice to the customer" (DG-243) and the agent is the person speaking to the customer. To open screenings to agents, add `or (app.is_agent(org_id) and app.agent_sees_party(party_id))` to `screenings_select`.
2. **Who shares a buyer file.** Only officers (and assigned managed officers) can insert into `shares`. If agents should share the files of their own deals, widen `shares_insert`.
3. **Status values** for parties and deals are a first proposal.
4. **Developers and broker names.** A developer sees its own organisation row only. The broker's name reaches it inside the shared file's manifest. A "broker status" view for the developer portal (M5) will need its own, deliberately narrow, function.

## What is not covered

Not built in M2:

- **Storage.** Bucket policies and signed URLs are configured on a real project. The paths in `files.storage_path`, `document_path` and `document_paths` are only text here.
- **The retention purge.** Append-only tables cannot be purged by any role. The purge job will need its own audited, narrowly scoped function in a later migration, honouring `legal_holds`.
- **"A high rating blocks proceed until enhanced checks exist"** and the `anonymity_enhanced` block are rules of the engine in `packages/core`, not database triggers.
- **Logging every read under emergency access** cannot be forced by the database: a select does not fire a trigger. The app must write the `access_log` row. The policy guarantees it can.
- **Revoking a share.** `shares` is append-only, as the proposal says, so a share cannot be withdrawn yet.
- **A seed file** for local development (`supabase/seed.sql`). The test fixture is fake "Demo" data but lives in `tests/`.

Not testable without a real Supabase project:

- Supabase Auth itself: that `aal` in a real token is `aal2` only after a verified second factor, and enrolment and challenge flows.
- That the real `postgres` role has `BYPASSRLS` (the first migration stops with a clear message if it does not) and may reference `auth.users`.
- PostgREST behaviour: which schemas are exposed (`app` must not be), and how column-level grants interact with `select=*` and `Prefer: return=representation`.
- Realtime, Storage, and the dashboard's own roles.
- Performance of the policies on real volumes.
