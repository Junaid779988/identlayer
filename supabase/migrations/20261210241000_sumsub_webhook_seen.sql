-- identlayer: Sumsub webhook deliveries already handled (sumsub pass, 10 December 2026).
--
-- The durable seen-store core's WebhookSeenStore asks for
-- (packages/core/src/platform/sumsub.ts): "In the database this is an insert
-- into a table with a unique key that reports whether a row was written."
-- The key is the SHA-256 of the raw body (webhookDedupeKey): the Sumsub docs
-- name no field unique per delivery, and say to "make your webhook handler
-- idempotent" (https://docs.sumsub.com/docs/user-verification-webhooks, read
-- 10 December 2026). In local mode the seen-store stays in memory.
--
-- claim: insert ... on conflict do nothing returning, so of two deliveries
-- at the same moment exactly one gets a row back. forget: delete the key
-- again when our own handling failed, so Sumsub's retry is handled
-- (receiveSumsubWebhook). This table is a delivery ledger, not evidence: the
-- evidence is the event each handled webhook writes.
--
-- The app schema: no signed-in person reads or writes it. Only the server,
-- as the service role. Read by createPostgresSeenStore in
-- apps/compliance/src/server/webhooks/seen-store.ts.

create table app.webhook_deliveries_seen (
  provider text not null check (provider ~ '^[a-z][a-z0-9_]*$'),
  dedupe_key text not null check (dedupe_key ~ '^[0-9a-f]{64}$'),
  seen_at timestamptz not null default clock_timestamp(),
  constraint webhook_deliveries_seen_once primary key (provider, dedupe_key)
);

comment on table app.webhook_deliveries_seen is
  'Webhook deliveries already handled, by provider and hash of the raw body. Written by the server only.';

revoke all on table app.webhook_deliveries_seen from public, anon, authenticated, service_role;
grant select, insert, delete on table app.webhook_deliveries_seen to service_role;
