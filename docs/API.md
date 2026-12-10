# Public API and webhooks (M14)

Version 1 of the identlayer REST API, for CRMs used by real estate brokerages. The machine-readable contract is the OpenAPI 3.1 document at `GET /api/v1/openapi.json`; the same document is rendered for people at `/app/settings/api/reference`. This file explains the design, the rules it keeps and where the code lives.

## What the API is

The API is one client of a brokerage with an agent's reach. Every call runs as the organisation's API client (`system:api`, role `agent`, in `apps/compliance/src/server/api/ctx.ts`) through the same use-cases as the workspace:

- It sees only the deals it started. Deals started by people in the workspace answer `not_found`.
- It reads deals and parties through `dealFileForAgent`, `partyForAgent` and `dealListForAgent`, so status words are exactly the agent's: a deal is `with_compliance`, `cleared` or `declined`; a party is `needs_link`, `link_expired`, `try_again`, `with_party` or `with_compliance`. `try_again` means the identity check did not confirm who the party is, RETRY and FINAL alike; the reference says so in the screens' words.
- Its store is the organisation's scoped store with officer material masked (`maskOfficerMaterial`), the decided-status guard and the account-records guard, the same layers an agent gets. Decisions are readable only so that `cleared` and `declined` reach the agent view; their reasons are masked.
- Answers are whitelisted copies (`toApiDeal`, `toApiParty`, `toApiPayment`, `toApiLink` in `packages/core/src/platform/api-resources.ts`). Nothing is passed through by spreading a record.

No scope exposes screening, matches, red flags, risk, decisions or reports. `API_FORBIDDEN_SCOPE_WORDS` in `api-keys.ts` and the unit tests check that none is ever added. A party whose deal has a REAR draft reads exactly like an identical party without one, in every answer and every webhook message (`api.test.ts` and `e2e/api.spec.ts`).

## Keys

Made by the owner or an admin of a brokerage at `/app/settings/api` (use-cases `createApiKey`, `revokeApiKey`, `apiSettings` in `apps/compliance/src/server/usecases/apiKeys.ts`).

- Format: `il_test_` or `il_live_` and 43 base64url characters. `il_test_` in local mode, `il_live_` elsewhere.
- Shown once in the answer to "Make key". Stored as a SHA-256 hash with its first 12 characters as the prefix shown in settings.
- Named (unique among active keys) and scoped: `deals:read`, `deals:write`, `parties:write`, `links:write`, `webhooks:manage`.
- Revoking is immediate and cannot be undone. A revoked key answers `401 key_revoked`, and the refused call is logged.
- "Last used" is updated on every call that passes the key check.
- Making and revoking keys are events in the organisation's append-only event log (`api_key.created`, `api_key.revoked`).

Send the key as `Authorization: Bearer <key>`.

## Endpoints

| Method and path | Scope | Use-case |
|---|---|---|
| `GET /api/v1/deals` | `deals:read` | `apiListDeals` |
| `POST /api/v1/deals` | `deals:write` | `apiCreateDeal` |
| `GET /api/v1/deals/{dealId}` | `deals:read` | `apiGetDeal` |
| `POST /api/v1/deals/{dealId}/parties` | `parties:write` | `apiAddParty` |
| `POST /api/v1/deals/{dealId}/payments` | `deals:write` | `apiRecordPayment` |
| `GET /api/v1/parties/{partyId}` | `deals:read` | `apiGetParty` |
| `POST /api/v1/parties/{partyId}/links` | `links:write` | `apiSendLink` |
| `GET /api/v1/webhook-endpoints` | `webhooks:manage` | `webhookEndpointsForClient` |
| `POST /api/v1/webhook-endpoints` | `webhooks:manage` | `createWebhookEndpoint` |
| `DELETE /api/v1/webhook-endpoints/{endpointId}` | `webhooks:manage` | `disableWebhookEndpoint` |
| `GET /api/v1/openapi.json` | none | the document |

`POST /api/v1/deals` takes an optional `expectedPaymentMethods`: up to six distinct values from `bank_transfer`, `mortgage`, `cheque`, `cash`, `virtual_asset`, `other` (the enum in the OpenAPI document). They are written once, when the deal starts, and the deal answer does not return them (team polish pass, question 184).

Any other path under `/api/v1` answers `404 not_found` in the error shape. The scheduled jobs under `/api/v1/jobs/<job>` are the scheduler's calls, not part of the public contract.

## Scheduled jobs

`GET` or `POST /api/v1/jobs/<job>` with `Authorization: Bearer <secret>`, where the secret is either configured one, `IDENTLAYER_JOBS_SECRET` or `CRON_SECRET` (each at least 16 characters; setting one never makes the other refused). Without a matching secret, and for an unknown job, the answer is `404 not_found`. The schedule is `JOBS` in `packages/core/src/platform/jobs.ts` and `apps/compliance/vercel.json` (times in UTC; Vercel Cron is the default, hosting is the owner's choice, question 138).

| Job | UTC | Dubai | What it does |
|---|---|---|---|
| `lists` | 00:00 | 04:00 | Checks a new list file against the one in use (the 80 per cent rule). Downloads nothing until a source is confirmed (139). |
| `rescreen` | 00:30 | 04:30 | Re-screens every party of an active brokerage that is not draft, declined or exited and was not screened in the last 20 hours (question 8: daily is our choice; 141). |
| `reminders` | 03:00 | 07:00 | Emails officers and deputies about report deadlines 2 days ahead, on the day and when missed (140). |
| `links` | 03:15 | 07:15 | Records a `link.expired` event once for each party link past its expiry. |
| `notifications` | 03:30 | 07:30 | One update a day to each agent about their deals' statuses, and a note to a developer when a buyer file is shared with them. |
| `webhooks` | 03:45 | 07:45 | Webhook dispatch (below). Runs on every call. |
| `retention` | 22:00 | 02:00 | Counts records past their retention date, under a legal hold or with no date. Purges nothing while the purge is off (137). |

Each daily job runs once per Dubai date: a second call the same day answers `{"status":"already_done"}`, and a call made while the same day's run is still going answers `{"status":"in_progress"}` and does nothing (a run that failed, or started and went silent for 15 minutes, lets the next call try again). Every run is logged (`app.job_runs` in supabase mode, `.data/jobs.json` locally) with counts only, never names. The answer is `{"job","runKey","status","counts"}`, with 500 when the run failed.

Route handlers live in `apps/compliance/src/app/api/v1/**` and are one line each: `serveOperation(request, id, params)`. The table of operations is `apps/compliance/src/server/api/operations.ts`; the pipeline is `handler.ts`; the document is `openapi.ts`. A unit test checks that the document and the operation table agree, and that every key an answer carries is in its schema.

## The request pipeline

`handleApiRequest` in `apps/compliance/src/server/api/handler.ts`, in order:

1. Bearer key present and well formed, else `401 unauthorized`.
2. API store available, else `503 not_configured`.
3. Key known, else `401 unauthorized`; revoked, `401 key_revoked`.
4. Rate limit: 120 calls in any minute per key (`API_RATE_LIMIT_PER_MINUTE`), else `429 rate_limited` with `Retry-After`. Every answer carries `RateLimit-Limit`, `RateLimit-Remaining`, `RateLimit-Reset`. This number is ours, not a rule.
5. Scope, else `403 insufficient_scope` with the scope named in `details`.
6. The organisation must be a brokerage and not suspended (`403 not_permitted`); in read-only emergency state a write answers `422 blocked`.
7. Body: JSON object, at most 64 KB (`413 payload_too_large`).
8. Idempotency (writes only), then the use-case, then webhook dispatch for the organisation.
9. Every call that got as far as a known key is appended to the request log (`requests` in the API store), refused calls included. The log is append-only: there is no update or delete.

## Errors

Every error has the same shape:

```json
{ "error": { "code": "insufficient_scope", "message": "...", "details": ["scope: this operation needs deals:write"], "requestId": "req_..." } }
```

Codes and statuses are in `packages/core/src/platform/api-errors.ts`. Use-case errors map as `invalid_input` to 400 `invalid_request`, `not_permitted` to 403, `not_found` to 404, `conflict` to 409, `blocked` to 422, `not_configured` to 503. Anything unexpected is `500 internal_error` with no detail. Every answer carries `x-request-id` and `cache-control: no-store`.

## Pagination

Lists are newest first. `limit` is 1 to 100 (20 by default). The answer is `{ object: "list", data, hasMore, nextCursor }`; pass `nextCursor` as `cursor` for the next page. Cursors are opaque base64url of the last item's creation time and id (`api-pagination.ts`); a malformed cursor is `400 invalid_request`.

## Idempotency

Every POST accepts `Idempotency-Key` (1 to 255 printable characters). The key is stored per API key with a fingerprint of method, path and body (`api-idempotency.ts`):

- Same key, same request, finished: the first answer is returned again with `Idempotent-Replayed: true`. Nothing is made twice.
- Same key, different request: `422 idempotency_key_reused`.
- Same key while the first is still running: `409 idempotency_in_progress` (the lock lasts 60 seconds).
- Answers with a status of 500 or more are not kept, so the retry runs again.
- Keys are kept for 24 hours.

`POST /parties/{partyId}/links` and `POST /webhook-endpoints` are the two exceptions: their answers hold a link address or a signing secret, which is shown once and never kept for a replay. A retry with the same key answers `409 conflict` instead of replaying, and nothing is made twice. Send a new link, or turn the endpoint off and add a new one, if the first answer was lost.

## Webhooks

Endpoints are added in settings by the owner or an admin, or through the API with `webhooks:manage`. The address must be `https` (in local mode `http` and local hosts are allowed for testing), with no user name or password, and not a private or local host (`webhookUrlProblem` in `webhook-delivery.ts`). The check reads the address as the URL parser normalises it: a trailing dot (`localhost.`), numeric forms of IPv4, IPv6 that carries an IPv4 address (mapped, compatible, NAT64, 6to4, Teredo), link-local, unique-local, multicast, reserved and documentation ranges are all refused; only global unicast IPv6 is taken. The signing secret (`whsec_...`) is shown once.

### Events

Only four, all agent-safe (`webhook-events.ts`):

| Type | When |
|---|---|
| `deal.created` | A deal the API client can see appears. |
| `party.link_completed` | A party moves to `with_compliance`: they finished their steps. |
| `party.status_changed` | A party's agent status, waiting-on or step counts change. Carries `previousStatus` (null for a new party). |
| `payment.recorded` | A payment appears on a deal. |

Events are found by comparing snapshots of the API client's own agent view (`diffWebhookSnapshots`). A webhook can therefore never say more than a `GET` by the same client would. A REAR draft, a match or an officer's work changes nothing in that view, so it sends nothing.

Dispatch runs after every API call for the caller's organisation, when an owner presses "Check for new events" in settings, and when the scheduler calls `/api/v1/jobs/webhooks` with the jobs secret (above; without it the route answers 404). Changes made in the workspace or by a party through their link reach webhooks at the next of these.

### Message

```json
{ "id": "evt_...", "object": "event", "type": "party.status_changed", "createdAt": "2026-12-09T10:00:00.000Z", "data": { "dealId": "...", "party": { ... }, "previousStatus": "needs_link" } }
```

Headers: `Identlayer-Signature`, `Identlayer-Event-Id`, `Identlayer-Event-Type`, `Identlayer-Delivery-Id`, `Identlayer-Delivery-Attempt`, `Content-Type: application/json`, `User-Agent: identlayer-webhooks/1`.

### Signatures

`Identlayer-Signature: t=<unix seconds>,v1=<hex HMAC SHA-256 of "<t>.<raw body>" with the endpoint secret>`. Compute it yourself over the raw body, compare in constant time and refuse a time more than 300 seconds from your clock (`webhook-signing.ts`, `verifyWebhookSignature`).

```js
const [t, v1] = header.split(',').map((part) => part.split('=')[1])
const expected = crypto.createHmac('sha256', secret).update(`${t}.${rawBody}`).digest('hex')
const ok = Math.abs(Date.now() / 1000 - Number(t)) <= 300 && crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(v1))
```

### Delivery, retries and the log

Any 2xx within 5 seconds is delivered. Anything else is tried again after 1 minute, 5 minutes, 30 minutes, 2 hours and 6 hours (six tries in all), then marked failed. Redirects are not followed. The delivery log in settings shows every delivery with its state (icon and label), tries, last answer and next try. "Send again" makes a manual attempt with a fresh signature over the same body. Turning an endpoint off marks its waiting deliveries failed.

## Storage

Keys, endpoints, deliveries, idempotency records, webhook snapshots and the request log are in the API store (`packages/core/src/platform/api-store.ts`), a JSON file `api.json` in the data directory in local mode. In `supabase` mode they are in their own tables (`supabase/migrations/20261210201000_api_records.sql`, schema `api_records`) through the Postgres API store (`packages/db/src/api-store.ts`, `getSupabaseApiStore` in `apps/compliance/src/server/api/deps.ts`). Only the server's role reaches them: the schema is not exposed through the Data API, nobody signed in holds a right on it, and row-level security is on and forced with no policy. The request log is append-only for every role; a key is revoked once and an endpoint turned off once, and neither changes otherwise; a delivery keeps what it sends and its attempts are only added to. Without `SUPABASE_DB_URL` every API call answers `503 not_configured`.

## Tests

- `packages/core/src/platform/api.test.ts`, `webhook.test.ts`: keys, scopes, cursors, idempotency, error shapes, resource whitelists, signing, event diffing, retry schedule, URL checks.
- `apps/compliance/src/server/api/api.test.ts`: the whole pipeline against a seeded store, including scope and revoked refusals, idempotent retry, REAR twin equality across answers and webhooks, signatures, retries, and the OpenAPI document.
- `apps/compliance/src/server/api/api.postgres.test.ts`: the same suite again with the API's records in the Postgres API store (PGlite, or the server named by `IDENTLAYER_TEST_DATABASE_URL`).
- `packages/db/src/api-store.test.ts`: the API store's rules on the local and the Postgres store, who reaches the tables, and what never changes.
- `apps/compliance/src/server/usecases/apiSettings.test.ts`: the settings use-cases.
- `apps/compliance/e2e/api.spec.ts`: the same acceptance through the running app, with a local webhook receiver.

```
E2E_PORT=3114 E2E_DATA_NAME=api-e2e NEXT_DIST_DIR=.next-api-e2e \
E2E_SERVER_COMMAND='node_modules/.bin/jiti scripts/seed-reset.ts && node_modules/.bin/next dev -p 3114' \
node_modules/.bin/playwright test --project=api
```
