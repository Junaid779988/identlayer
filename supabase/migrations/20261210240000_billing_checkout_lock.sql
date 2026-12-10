-- identlayer: the checkout lock (billing hardening pass, 10 December 2026).
--
-- Two clicks on "Choose" at once could start two Stripe checkouts, and so two
-- subscriptions. A checkout is now written down before Stripe is asked for
-- it, as a third kind of billing record, 'checkout_started':
--
--  - source_id is the idempotency key sent with the request
--    (checkoutKey in packages/core/src/platform/billing.ts: the organisation
--    and how many checkouts it has on record). The unique source_id means two
--    clicks at once write one record; both send the same key and Stripe
--    answers both with one session.
--  - expires_at is when the Stripe Checkout Session closes (sent as
--    `expires_at`, 30 minutes, the shortest Stripe allows per the SDK's
--    `Checkout.SessionCreateParams.expires_at`). Until then no other checkout
--    starts for the organisation.
--  - customer_id is the customer on record, or null for a first checkout
--    (Stripe makes the customer). subscription_id is null: there is none yet.
--
-- The table stays append-only (app.reject_change); nothing here updates or
-- deletes a row.

alter table app.billing_records alter column customer_id drop not null;
alter table app.billing_records alter column subscription_id drop not null;
alter table app.billing_records add column expires_at timestamptz;

alter table app.billing_records drop constraint billing_records_kind_check;
alter table app.billing_records add constraint billing_records_kind_check check (kind in ('subscription', 'usage_reported', 'checkout_started'));

alter table app.billing_records drop constraint billing_records_shape;
alter table app.billing_records add constraint billing_records_shape check (
  (kind = 'subscription' and customer_id is not null and subscription_id is not null and status is not null and observed_at is not null and value is null and expires_at is null)
  or (kind = 'usage_reported' and customer_id is not null and subscription_id is not null and value is not null and period_start is not null and period_end is not null and status is null and observed_at is null and expires_at is null)
  or (kind = 'checkout_started' and subscription_id is null and plan_id is not null and quantity is not null and quantity > 0 and expires_at is not null
      and status is null and value is null and observed_at is null and period_start is null and period_end is null and managed_service is null)
);

comment on column app.billing_records.expires_at is
  'checkout_started only: when the Stripe Checkout Session closes, and with it the lock on a second checkout.';
