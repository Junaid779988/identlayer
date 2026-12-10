-- Hardening (10 December 2026): rate limits shared by every server instance
-- (open question 78).
--
-- The limits on public links (20 a minute per address, 600 a minute for
-- everyone), public file checks (30 a minute per address) and the API (120
-- a minute per key) were counted in each process, so with several server
-- instances a caller could make that many calls on each. In supabase mode
-- they are now counted here; local mode keeps the per-process counters of
-- packages/core/src/platform/links.ts (one process, demo data). The numbers
-- are ours, not a rule.
--
-- How it counts: one row per scope, key and window of fixed length
-- (aligned to the clock). A hit is weighed against the current window's
-- count plus the previous window's count scaled by how much of the previous
-- window still falls inside the last window length (the usual "sliding
-- window counter" estimate). This keeps the burst at a window edge to about
-- the limit, without storing the time of every request. A refused hit is not
-- counted, as in the in-memory sliding limiter.
--
-- What is stored: the key is a SHA-256 made by the app (an address or an API
-- key id is never stored as it is), the window start and a count. Rows older
-- than two windows are deleted as hits come in. This is a counter, not
-- evidence.
--
-- Concurrency: the current window's row is created if missing and then
-- locked (select ... for update) before it is read and counted, so two hits
-- at once on the same key are counted one after the other on every
-- instance.
--
-- Who may call it: the server only, as the service role
-- (packages/db/src/rate-limits.ts). Nobody signed in reads the table or runs
-- the function.

create table app.rate_limit_windows (
  scope text not null check (scope ~ '^[a-z][a-z0-9_]*$'),
  key_hash text not null check (key_hash ~ '^[0-9a-f]{64}$'),
  window_start timestamptz not null,
  hits integer not null check (hits >= 0),
  constraint rate_limit_windows_pkey primary key (scope, key_hash, window_start)
);
create index rate_limit_windows_age_idx on app.rate_limit_windows (window_start);

comment on table app.rate_limit_windows is
  'Rate limit counters shared by every server instance (open question 78). Written by app.rate_limit_hit only.';

revoke all on table app.rate_limit_windows from public, anon, authenticated, service_role;

create function app.rate_limit_hit(p_scope text, p_key_hash text, p_limit integer, p_window_ms integer)
returns table (allowed boolean, remaining integer, reset_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  t timestamptz := clock_timestamp();
  w interval;
  cur_start timestamptz;
  prev_start timestamptz;
  cur integer;
  prev integer;
  weight double precision;
begin
  if p_scope is null or p_scope !~ '^[a-z][a-z0-9_]*$' then
    raise exception 'A rate limit scope is lower case letters, digits and underscores' using errcode = '22023';
  end if;
  if p_key_hash is null or p_key_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'A rate limit key is a SHA-256 in lower case hex' using errcode = '22023';
  end if;
  if p_limit is null or p_limit < 1 or p_window_ms is null or p_window_ms < 1000 or p_window_ms > 86400000 then
    raise exception 'A rate limit needs a limit of at least 1 and a window of 1 second to 1 day' using errcode = '22023';
  end if;
  w := make_interval(secs => p_window_ms / 1000.0);
  cur_start := to_timestamp(floor(extract(epoch from t) * 1000 / p_window_ms) * p_window_ms / 1000.0);
  prev_start := cur_start - w;

  insert into app.rate_limit_windows (scope, key_hash, window_start, hits)
  values (p_scope, p_key_hash, cur_start, 0)
  on conflict on constraint rate_limit_windows_pkey do nothing;

  select r.hits into cur from app.rate_limit_windows r
  where r.scope = p_scope and r.key_hash = p_key_hash and r.window_start = cur_start
  for update;

  select r.hits into prev from app.rate_limit_windows r
  where r.scope = p_scope and r.key_hash = p_key_hash and r.window_start = prev_start;
  prev := coalesce(prev, 0);
  weight := greatest(0, 1 - extract(epoch from (t - cur_start)) * 1000 / p_window_ms);

  allowed := (prev * weight + cur) < p_limit;
  if allowed then
    update app.rate_limit_windows r set hits = r.hits + 1
    where r.scope = p_scope and r.key_hash = p_key_hash and r.window_start = cur_start;
    cur := cur + 1;
  end if;
  remaining := greatest(0, floor(p_limit - (prev * weight + cur)))::integer;
  reset_at := cur_start + w;

  /* This key's windows that no longer count, and a few stale rows of any key. */
  delete from app.rate_limit_windows r
  where r.scope = p_scope and r.key_hash = p_key_hash and r.window_start < prev_start;
  delete from app.rate_limit_windows r
  where r.ctid in (
    select s.ctid from app.rate_limit_windows s
    where s.window_start < t - (w * 2)
    limit 20
    for update skip locked
  );
  return next;
end
$$;

revoke execute on function app.rate_limit_hit(text, text, integer, integer) from public, anon, authenticated, service_role;
grant execute on function app.rate_limit_hit(text, text, integer, integer) to service_role;
