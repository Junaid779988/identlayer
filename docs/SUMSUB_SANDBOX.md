# Running the M3 acceptance against the Sumsub sandbox

The brief (section 18) accepts M3 when, "end to end against the Sumsub sandbox, a company buyer with two owners is verified and screened, with every step in events". Until now that path has run only against a fake Sumsub server (`apps/compliance/src/server/sumsub-m3.integration.test.ts`). This page is how to run it against the real sandbox once keys exist. Nothing here has been run: no sandbox account exists yet (open questions 21, 22 and 149).

## Why a switch is needed

A production build in supabase mode refuses every webhook marked `testMode` or `sandboxMode` (`refuseTestEvents` in `apps/compliance/src/server/context.ts`), so that test data never moves a real party's record. The sandbox sends `sandboxMode: true` (field table on https://docs.sumsub.com/docs/user-verification-webhooks), so on a production build its answers would never reach the records and the acceptance could not finish.

`SUMSUB_WEBHOOK_SANDBOX_ONLY=true` turns this round for the whole deployment (`sumsubSandboxOnly` in `apps/compliance/src/server/webhooks/sumsub.ts`):

- a webhook with `sandboxMode: true` is handled as usual;
- a webhook without it is answered 200 with `ignored_live_event` and changes nothing;
- a webhook sent by hand from the dashboard (`testMode: true`) is still ignored on a production build.

Any value other than `true` is off. With it off, the behaviour is as before.

## Why it is safe

- It is all or nothing. A deployment acts on sandbox webhooks or on live ones, never on both. If the switch were left on in a live deployment, it would stop acting on webhooks; it would not act on test data. A party's result is always read back from the API the app token reaches, never from the webhook body.
- Sumsub keeps the two apart: "a Sandbox token works with Sandbox data only" (https://docs.sumsub.com/reference/authentication, read 10 December 2026). A sandbox app token cannot read a live applicant.
- Sumsub does not document a way to tell a sandbox token from a live one by looking at it, so the app does not guess (open question 149). The switch is a deliberate setting, written down here.

## Rules for the acceptance deployment

1. A separate deployment with its own Supabase project, never the live one. Its data is demo data: names contain "Demo", ID numbers start with `DEMO-`.
2. Sandbox credentials only: `SUMSUB_APP_TOKEN` and `SUMSUB_SECRET_KEY` made in the Sumsub dashboard in sandbox mode.
3. Remove `SUMSUB_WEBHOOK_SANDBOX_ONLY` when the run is over, or retire the deployment.

## Settings

| Setting | Value |
|---|---|
| `IDENTLAYER_DATA_MODE` | `supabase`, with the settings in `docs/SUPABASE.md` for the acceptance project |
| `SUMSUB_APP_TOKEN`, `SUMSUB_SECRET_KEY` | The sandbox app token and its secret |
| `SUMSUB_LEVEL_<KIND>_<TIER>` | The sandbox level names, one per party kind and risk tier (`identity-sumsub.ts` lists them) |
| `SUMSUB_WEBHOOK_SECRET` | The secret of the webhook made in the sandbox dashboard, pointed at `https://<deployment>/api/webhooks/sumsub` |
| `SUMSUB_WEBHOOK_SANDBOX_ONLY` | `true` |
| `SUMSUB_SCREENING_LISTS` | Leave empty (open question 132) |

In supabase mode, webhook duplicates are dropped through `app.webhook_deliveries_seen` (`supabase/migrations/20261210241000_sumsub_webhook_seen.sql`), so a delivery repeated to a second instance is dropped too.

## What a company applicant is sent

Sumsub's create applicant page says: "When creating a company applicant, make sure to provide a `fixedInfo.companyInfo` object within the request", with `companyName` and `country` (an "ISO 3166-1 alpha-3 code of the country where the company is legally registered") marked required (https://docs.sumsub.com/reference/create-applicant, read 11 December 2026). The gateway sends exactly those two:

- `companyName`: the company's name as recorded;
- `country`: the company's residence country, turned from two letters into three with the ISO 3166-1 table in `packages/core/src/platform/iso3166.ts` (copied whole from Debian iso-codes 4.16.0). Our record has no country of registration; whether the residence country may stand in is open question 377.

A company with no country on record, or with a code ISO 3166-1 does not assign (for example `XK`), is not sent to Sumsub: no applicant is created, the person on the link reads that the check cannot start yet, and the company's record gets `verification.not_started` with the reason, shown in its "Identity provider" section. The check can start once the company's record holds a country ISO 3166-1 assigns.

In the sandbox, check that the company applicant shows the name and country sent, and whether the level asks for more company data than these two (open question 378). The fake Sumsub server used by the tests refuses a company applicant without them with 400; how the real one answers is not documented.

## The walk

Each step should leave the events named; read them on the party's record in the console as the officer.

1. Sign in as the officer of the demo brokerage. Add a company buyer ("Demo Holdings LLC", residence country United Arab Emirates, sent to Sumsub as `ARE`) and two people ("Demo Owner One", "Demo Owner Two"), each recorded as an owner of the company.
2. Send a link to each. Each opens the link, gives consent and starts the identity check. Events: `verification.started` (for a company without a usable country, `verification.not_started` instead, as above). The link sends Sumsub the link's own address as `redirect.successUrl` (https://docs.sumsub.com/reference/generate-websdk-external-link), so the person comes back to the link when done.
3. Complete each check in the sandbox with the sandbox's own test documents and the review result chosen in its dashboard. Events: `verification.passed` or `verification.failed` (after the `applicantReviewed` webhook; the result is read back from the API).
4. The second of the company and an owner to start its check links the owners to the company at Sumsub. Events: `verification.owner_linked` per owner; a link that fails is retried up to three times (`verification.owner_link_retried`) and then recorded as `verification.owner_link_failed`, which the officer can retry from the party's "Identity provider" section. A link Sumsub made whose event could not be written is recorded by the next daily re-screening job or "Screen again" on monitoring, which read the company's beneficiaries first.
5. Screening: the review webhook reads each applicant's AML case. Events: `screening.provider_refreshed` with the provider's answer, and `screening.possible_match` with a candidate for the officer for every hit (`screening.provider_not_available` while Sumsub holds no case yet). Open the party's "Identity provider" section to see the provider's checks, its view of each match and the answers read.
6. Decide each candidate as the officer, then approve the parties. The software never applies the provider's own call (open question 135).
7. Optional: for a report whose type asks for documents, copy them from the "Documents copied from the provider" list. Events: `document.copied_from_provider` or `document.not_at_provider`.

The acceptance passes when the company and both owners are verified and screened and each step above is an event on their records.
