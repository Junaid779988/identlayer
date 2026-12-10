-- The public API's own records in supabase mode (open question 75).
--
-- Until now keys, webhook endpoints, deliveries, idempotency answers, the
-- request log and the last webhook snapshot lived only in the local API store
-- (packages/core/src/platform/api-store.ts, `api.json`), and every API call
-- answered 503 in supabase mode. These tables hold the same rows, one table
-- per collection, for packages/db/src/api-store.ts.
--
-- Who reaches them: only the server. The API runs as the service role
-- (apiCtxBase in apps/compliance/src/server/api/deps.ts), and the settings
-- page reaches the records through the API use-cases after requireApiAdmin
-- has checked the owner or admin on their own store. So:
--   - the tables live in their own schema, api_records, which is not exposed
--     through the Data API (docs/SUPABASE.md, setup step 4, exposes only
--     public) and on which only service_role holds usage;
--   - row-level security is on and forced on every table, with no policy, so
--     even a role given a grant by mistake reads and writes nothing;
--   - anon and authenticated hold no right on the schema or any table. A
--     webhook secret must be readable to sign each delivery (open question
--     76), so nobody signed in may ever read this table.
--
-- What stays as it was written:
--   - the request log is append-only for every role (IL001);
--   - a key's name, prefix, hash, scopes, mode, maker and time never change;
--     it can be revoked once, and its last use moves forward;
--   - an endpoint's address, events, secret, maker and time never change; it
--     can be turned off once;
--   - a delivery's body, event and endpoint never change; only its state,
--     attempts and next try do, and attempts are only ever added to;
--   - keys, endpoints and deliveries are never deleted. Idempotency answers
--     are deleted after 24 hours, as in the local store; a snapshot is
--     replaced by the next one.
--   - a row never moves to another organisation (IL004).

create schema api_records;
revoke all on schema api_records from public, anon, authenticated;
grant usage on schema api_records to service_role;

create table api_records.keys (
  id uuid primary key default gen_random_uuid(),
  -- The order rows were written in, which breaks a tie of equal times as the local store does.
  ord bigint generated always as identity,
  org_id uuid not null references public.organisations (id),
  name text not null check (length(name) between 1 and 200),
  prefix text not null check (length(prefix) between 1 and 40),
  hash text not null unique check (hash ~ '^[0-9a-f]{64}$'),
  scopes text[] not null,
  mode text not null check (mode in ('live', 'test')),
  created_by text not null check (length(created_by) between 1 and 200),
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  revoked_by text check (length(revoked_by) between 1 and 200),
  last_used_at timestamptz,
  constraint keys_revoked_with_who check ((revoked_at is null) = (revoked_by is null))
);
create index keys_org_idx on api_records.keys (org_id, created_at desc);

create table api_records.webhook_endpoints (
  id uuid primary key default gen_random_uuid(),
  -- The order rows were written in, which breaks a tie of equal times as the local store does.
  ord bigint generated always as identity,
  org_id uuid not null references public.organisations (id),
  url text not null check (url ~ '^https?://' and length(url) <= 2048),
  description text check (length(description) <= 2000),
  events text[] not null,
  secret text not null check (length(secret) between 1 and 500),
  created_by text not null check (length(created_by) between 1 and 200),
  created_at timestamptz not null default now(),
  disabled_at timestamptz,
  disabled_by text check (length(disabled_by) between 1 and 200),
  constraint endpoints_disabled_with_who check ((disabled_at is null) = (disabled_by is null))
);
create index webhook_endpoints_org_idx on api_records.webhook_endpoints (org_id, created_at desc);

create table api_records.webhook_deliveries (
  id uuid primary key default gen_random_uuid(),
  -- The order rows were written in, which breaks a tie of equal times as the local store does.
  ord bigint generated always as identity,
  org_id uuid not null references public.organisations (id),
  endpoint_id uuid not null references api_records.webhook_endpoints (id),
  event_id text not null check (length(event_id) between 1 and 200),
  event_type text not null check (event_type ~ '^[a-z][a-z_.]*$'),
  -- The exact JSON sent, as text, so a redelivery sends the same bytes.
  body text not null,
  created_at timestamptz not null default now(),
  state text not null check (state in ('pending', 'delivered', 'retrying', 'failed')),
  attempts jsonb not null default '[]' check (jsonb_typeof(attempts) = 'array'),
  next_attempt_at timestamptz
);
create index webhook_deliveries_org_idx on api_records.webhook_deliveries (org_id, created_at desc);
create index webhook_deliveries_due_idx on api_records.webhook_deliveries (next_attempt_at) where state in ('pending', 'retrying');

create table api_records.idempotency (
  org_id uuid not null references public.organisations (id),
  key text not null check (length(key) between 1 and 255),
  fingerprint text not null,
  state text not null check (state in ('running', 'done')),
  status integer,
  -- The first answer as JSON text, so a replay sends it back byte for byte.
  body text,
  created_at timestamptz not null,
  primary key (org_id, key)
);
create index idempotency_age_idx on api_records.idempotency (created_at);

create table api_records.requests (
  id uuid primary key default gen_random_uuid(),
  -- The order rows were written in, which breaks a tie of equal times as the local store does.
  ord bigint generated always as identity,
  org_id uuid not null references public.organisations (id),
  key_id uuid not null references api_records.keys (id),
  key_prefix text not null,
  method text not null check (method ~ '^[A-Z]+$'),
  -- The documented route, never a query string.
  route text not null check (route ~ '^/' and position('?' in route) = 0),
  status integer not null check (status between 100 and 599),
  request_id text not null,
  at timestamptz not null default now(),
  replayed boolean not null default false
);
create index requests_org_idx on api_records.requests (org_id, at desc);

create table api_records.snapshots (
  org_id uuid primary key references public.organisations (id),
  snapshot jsonb not null check (jsonb_typeof(snapshot) = 'object'),
  updated_at timestamptz not null default now()
);

-- Row-level security, forced, with no policy: nobody but a role that
-- bypasses it (the service role, the migration role) reads or writes a row.
do $$
declare
  t text;
begin
  foreach t in array array['keys', 'webhook_endpoints', 'webhook_deliveries', 'idempotency', 'requests', 'snapshots'] loop
    execute format('alter table api_records.%I enable row level security', t);
    execute format('alter table api_records.%I force row level security', t);
    execute format('revoke all on table api_records.%I from public, anon, authenticated, service_role', t);
    execute format(
      'create trigger %I before update of org_id on api_records.%I for each row when (old.org_id is distinct from new.org_id) execute function app.reject_org_change()',
      t || '_org_id_fixed', t);
    execute format('alter table api_records.%I enable always trigger %I', t, t || '_org_id_fixed');
  end loop;
end
$$;

grant select, insert, update on api_records.keys to service_role;
grant select, insert, update on api_records.webhook_endpoints to service_role;
grant select, insert, update on api_records.webhook_deliveries to service_role;
grant select, insert, update, delete on api_records.idempotency to service_role;
grant select, insert on api_records.requests to service_role;
grant select, insert, update on api_records.snapshots to service_role;

-- The request log is append-only, for every role.
create trigger requests_append_only before update or delete on api_records.requests
  for each row execute function app.reject_change();
alter table api_records.requests enable always trigger requests_append_only;
create trigger requests_no_truncate before truncate on api_records.requests
  for each statement execute function app.reject_change();
alter table api_records.requests enable always trigger requests_no_truncate;

-- What may change on a key, an endpoint and a delivery.
create function app.api_record_changes() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    raise exception '% rows are never deleted', tg_table_name using errcode = 'IL001';
  end if;
  if new.id is distinct from old.id or new.created_at is distinct from old.created_at then
    raise exception 'The id and time of a row of % cannot change', tg_table_name using errcode = 'IL001';
  end if;
  if tg_table_name = 'keys' then
    if (new.name, new.prefix, new.hash, new.scopes, new.mode, new.created_by)
       is distinct from (old.name, old.prefix, old.hash, old.scopes, old.mode, old.created_by) then
      raise exception 'A key is not changed after it is made' using errcode = 'IL001';
    end if;
    if old.revoked_at is not null and (new.revoked_at, new.revoked_by) is distinct from (old.revoked_at, old.revoked_by) then
      raise exception 'A key is revoked once' using errcode = 'IL001';
    end if;
    if old.last_used_at is not null and (new.last_used_at is null or new.last_used_at < old.last_used_at) then
      raise exception 'The last use of a key only moves forward' using errcode = 'IL001';
    end if;
  elsif tg_table_name = 'webhook_endpoints' then
    if (new.url, new.description, new.events, new.secret, new.created_by)
       is distinct from (old.url, old.description, old.events, old.secret, old.created_by) then
      raise exception 'An endpoint is not changed after it is made' using errcode = 'IL001';
    end if;
    if old.disabled_at is not null and (new.disabled_at, new.disabled_by) is distinct from (old.disabled_at, old.disabled_by) then
      raise exception 'An endpoint is turned off once' using errcode = 'IL001';
    end if;
  elsif tg_table_name = 'webhook_deliveries' then
    if (new.endpoint_id, new.event_id, new.event_type, new.body)
       is distinct from (old.endpoint_id, old.event_id, old.event_type, old.body) then
      raise exception 'What a delivery sends is not changed' using errcode = 'IL001';
    end if;
    if jsonb_array_length(new.attempts) < jsonb_array_length(old.attempts)
       or (select coalesce(jsonb_agg(a.x order by a.i), '[]'::jsonb)
           from jsonb_array_elements(new.attempts) with ordinality as a (x, i)
           where a.i <= jsonb_array_length(old.attempts)) is distinct from old.attempts then
      raise exception 'Attempts of a delivery are only added to' using errcode = 'IL001';
    end if;
  end if;
  return new;
end
$$;
revoke execute on function app.api_record_changes() from public, anon, authenticated, service_role;

do $$
declare
  t text;
begin
  foreach t in array array['keys', 'webhook_endpoints', 'webhook_deliveries'] loop
    execute format('create trigger %I before update or delete on api_records.%I for each row execute function app.api_record_changes()', t || '_changes', t);
    execute format('alter table api_records.%I enable always trigger %I', t, t || '_changes');
    execute format('create trigger %I before truncate on api_records.%I for each statement execute function app.reject_change()', t || '_no_truncate', t);
    execute format('alter table api_records.%I enable always trigger %I', t, t || '_no_truncate');
  end loop;
end
$$;
