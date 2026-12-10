-- identlayer: billing records (Stripe billing pass, 10 December 2026).
--
-- What billing told us, kept append-only: a snapshot of a subscription each
-- time Stripe sent an event about it (the subscription is fetched from
-- Stripe, not read from the event body), and each report of overage sent to
-- Stripe as a meter event. The rules read from them are pure functions in
-- packages/core/src/platform/billing.ts; the reads and writes are
-- createPostgresBillingRecords in
-- apps/compliance/src/server/gateways/billing-records.ts.
--
-- source_id is the Stripe event id (kind 'subscription') or the identifier
-- sent with a meter event (kind 'usage_reported'). It is unique, so a
-- delivery seen twice, or two deliveries at once, is recorded once.
--
-- The table lives in the app schema: no signed-in person reads or writes it.
-- Only the server, as the service role, inserts and reads. Nothing updates
-- or deletes a row (app.reject_change, IL001).

create table app.billing_records (
  id uuid primary key,
  seq bigint generated always as identity,
  org_id uuid not null references public.organisations (id),
  kind text not null check (kind in ('subscription', 'usage_reported')),
  source_id text not null,
  customer_id text not null,
  subscription_id text not null,
  status text,
  plan_id text,
  quantity integer check (quantity is null or quantity >= 0),
  managed_service boolean,
  period_start timestamptz,
  period_end timestamptz,
  value integer check (value is null or value > 0),
  -- When the snapshot was fetched from Stripe. Two deliveries can fetch in
  -- one order and insert in the other; the rules take the snapshot fetched
  -- last (currentSubscription in packages/core/src/platform/billing.ts).
  observed_at timestamptz,
  recorded_at timestamptz not null default clock_timestamp(),
  constraint billing_records_source_once unique (source_id),
  constraint billing_records_shape check (
    (kind = 'subscription' and status is not null and observed_at is not null and value is null)
    or (kind = 'usage_reported' and value is not null and period_start is not null and period_end is not null and status is null and observed_at is null)
  )
);

create index billing_records_org on app.billing_records (org_id, seq);
create index billing_records_customer on app.billing_records (customer_id);

comment on table app.billing_records is
  'Append-only billing records: subscription snapshots fetched from Stripe and overage reports. Written and read by the server only.';

revoke all on table app.billing_records from public, anon, authenticated, service_role;
grant select, insert on table app.billing_records to service_role;

create trigger billing_records_append_only
  before update or delete on app.billing_records
  for each row execute function app.reject_change();
create trigger billing_records_no_truncate
  before truncate on app.billing_records
  for each statement execute function app.reject_change();
alter table app.billing_records enable always trigger billing_records_append_only;
alter table app.billing_records enable always trigger billing_records_no_truncate;
