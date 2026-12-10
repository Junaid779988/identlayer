-- Flows pass (10 December 2026): the payment methods an agent expects when
-- a deal is started (brief section 8: "creates a deal (... price in AED;
-- expected payment methods; parties)").
--
-- They feed the real estate pack's payment monitoring rule (RE-076:
-- "Reviewing payment methods and funding arrangements to identify changes
-- from the original transaction structure", with RE-031), which the console
-- compares with the methods recorded on the deal's payments
-- (packages/core/src/engine/payment-methods.ts). The comparison is officer
-- material and is never stored; only the agent's expectation is.
--
-- Text values checked against the same six methods as public.payment_method,
-- so the app's text-array encoding (packages/db/src/tables.ts, `textarr`)
-- writes the column as it writes every other text array. An empty array is
-- "none expected", the same as a row written before this column existed.

alter table public.deals
  add column expected_payment_methods text[] not null default '{}'::text[];

alter table public.deals
  add constraint deals_expected_payment_methods_known
  check (expected_payment_methods <@ array['bank_transfer', 'cheque', 'cash', 'virtual_asset', 'mortgage', 'other']::text[]);

-- Written once, by whoever starts the deal (the same people as the deal's
-- other columns, 20261208100300_row_level_security.sql), and never updated:
-- the expectation is the baseline RE-076 compares against, so an agent who
-- could add a method after a payment used it would make the change from the
-- original structure disappear from the officer's screen. The deal.created
-- event keeps the same value on the append-only record. A correction, if one
-- is ever needed, is a decision for open question 166, not a column update.
grant insert (expected_payment_methods) on public.deals to authenticated;
