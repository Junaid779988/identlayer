-- Hardening (10 December 2026): a lease on webhook deliveries.
--
-- Two webhook dispatches at the same moment (the scheduler's job and the
-- dispatch after an API call, or two scheduler calls) could each read the
-- same due delivery and send it, so the receiver got one event twice with
-- the same event id and body. Now a dispatch takes the delivery first with
-- one conditional update (packages/db/src/api-store.ts, `deliveries.lease`):
-- it sets lease_until only when no unexpired lease is held and, for the
-- scheduled path, only while the delivery is still due. Under read committed
-- the second update waits for the first row lock, then sees the new
-- lease_until and changes nothing. Recording the attempt (any update made
-- through the store) clears the lease.
--
-- lease_until is not part of what a delivery sends, so the trigger
-- app.api_record_changes (20261210201000_api_records.sql) lets it change.

alter table api_records.webhook_deliveries add column lease_until timestamptz;
