-- identlayer: team invitations, held organisations, settings written through
-- the Data API, and billing edge cases (team pass, 10 December 2026).
--
-- 1. Invitations (open question 54; seats, 153). An invitation is a row of
--    its own in app.invitations: the organisation, a SHA-256 of the address
--    (the address is not kept), the role, a SHA-256 of the single-use token
--    sent in the email, who sent it, when it ends and its state. The app's
--    rules are in packages/core/src/platform/invitations.ts; the reads and
--    writes in packages/db/src/invitations.ts, as the service role only.
--    Two invitations at once can never both take the last seat: the insert
--    trigger locks the organisation's row before it counts members and
--    pending invitations against the seat limit the app sends with the row.
--    A row changes once, from pending to accepted, withdrawn or expired, and
--    is never deleted.
--
-- 2. Held organisations (open question 59). The platform suspends an
--    organisation or makes it read only with an event on its chain
--    (organisation.suspended, organisation.read_only, organisation.reinstated;
--    EMERGENCY_EVENT in packages/core/src/platform/account.ts). Until now only
--    the app's getContext and getPageContext refused writes. Now the database
--    refuses any insert, update or delete by a signed-in member of the
--    organisation, or a managed officer assigned to it, on every public table
--    that belongs to it, whatever the Data API is asked. The server (service
--    role) and platform admins are not refused: buyer links and the platform's
--    own records go on. Nobody signed in may write one of the three events.
--
-- 3. Organisation rows written by a signed-in person through the Data API
--    (settings, branding, licence details, the sector) leave an event made by
--    the database, organisation.record_written, naming the columns changed
--    and a hash of their new values. The app's own saves write their own
--    events too (organisation.settings_changed and the like).
--
-- 4. Billing records gain two kinds: checkout_closed (a Stripe checkout that
--    expired or that the owner cancelled, which ends the checkout lock) and
--    webhook_unmatched (a verified Stripe event that named no organisation of
--    ours, kept once per event id on the platform organisation's records).

-- ---------------------------------------------------------------------------
-- 1. Invitations
-- ---------------------------------------------------------------------------

create table app.invitations (
  id uuid primary key,
  org_id uuid not null references public.organisations (id),
  email_hash text not null check (email_hash ~ '^[0-9a-f]{64}$'),
  role public.membership_role not null check (role in ('admin', 'agent', 'viewer')),
  token_hash text not null check (token_hash ~ '^[0-9a-f]{64}$'),
  invited_by text not null check (
    invited_by ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    or invited_by ~ '^system:[a-z0-9_.:-]+$'
  ),
  seat_limit integer check (seat_limit is null or seat_limit >= 0),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'withdrawn', 'expired')),
  created_at timestamptz not null default clock_timestamp(),
  expires_at timestamptz not null,
  closed_at timestamptz,
  closed_by text,
  constraint invitations_token_once unique (token_hash),
  constraint invitations_closed_shape check ((status = 'pending') = (closed_at is null))
);

-- One pending invitation per address and organisation.
create unique index invitations_one_pending on app.invitations (org_id, email_hash) where status = 'pending';
create index invitations_org on app.invitations (org_id, created_at);

comment on table app.invitations is
  'Team invitations: hashed address and token, role, state. Written and read by the server only (packages/db/src/invitations.ts).';

revoke all on table app.invitations from public, anon, authenticated, service_role;
grant select, insert, update on table app.invitations to service_role;

-- The seat lock. Runs before every insert: holds the organisation's row until
-- the transaction ends, marks pending invitations whose time is up as
-- expired, then refuses when members plus pending invitations already reach
-- the seat limit sent with the row (null: no limit is enforced, open question
-- 129). A second insert at the same moment waits for the first to commit and
-- then counts it.
create function app.invitations_seat_lock() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  taken bigint;
begin
  perform 1 from public.organisations where id = new.org_id for update;
  update app.invitations
     set status = 'expired', closed_by = 'system:database'
   where org_id = new.org_id and status = 'pending' and expires_at <= clock_timestamp();
  if new.seat_limit is not null then
    select (select count(*) from public.memberships m where m.org_id = new.org_id)
         + (select count(*) from app.invitations i where i.org_id = new.org_id and i.status = 'pending' and i.expires_at > clock_timestamp())
      into taken;
    if taken >= new.seat_limit then
      raise exception 'Every seat is taken' using errcode = 'ILT01';
    end if;
  end if;
  new.status := 'pending';
  new.closed_at := null;
  new.closed_by := null;
  new.created_at := clock_timestamp();
  if new.expires_at <= new.created_at then
    raise exception 'An invitation must end after it is sent' using errcode = '22023';
  end if;
  return new;
end
$$;

revoke execute on function app.invitations_seat_lock() from public, anon, authenticated;

create trigger invitations_seat_lock
  before insert on app.invitations
  for each row execute function app.invitations_seat_lock();
alter table app.invitations enable always trigger invitations_seat_lock;

-- A row changes once: pending to accepted (only before it ends), withdrawn, or
-- expired (only after it ends). Nothing else about it changes, ever.
create function app.invitations_guard() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.id is distinct from old.id or new.org_id is distinct from old.org_id or new.email_hash is distinct from old.email_hash
     or new.role is distinct from old.role or new.token_hash is distinct from old.token_hash or new.invited_by is distinct from old.invited_by
     or new.seat_limit is distinct from old.seat_limit or new.created_at is distinct from old.created_at or new.expires_at is distinct from old.expires_at then
    raise exception 'An invitation does not change' using errcode = 'IL001';
  end if;
  if old.status <> 'pending' then
    raise exception 'This invitation is closed' using errcode = 'IL001';
  end if;
  if new.status = 'pending' then
    raise exception 'An invitation is closed by accepting, withdrawing or expiring it' using errcode = 'IL001';
  end if;
  if new.status = 'accepted' and old.expires_at <= clock_timestamp() then
    raise exception 'This invitation has run out' using errcode = 'IL001';
  end if;
  if new.status = 'expired' and old.expires_at > clock_timestamp() then
    raise exception 'This invitation has not run out' using errcode = 'IL001';
  end if;
  new.closed_at := clock_timestamp();
  if new.closed_by is null then
    new.closed_by := 'system:database';
  end if;
  return new;
end
$$;

revoke execute on function app.invitations_guard() from public, anon, authenticated;

create trigger invitations_guard
  before update on app.invitations
  for each row execute function app.invitations_guard();
create trigger invitations_no_delete
  before delete on app.invitations
  for each row execute function app.reject_change();
create trigger invitations_no_truncate
  before truncate on app.invitations
  for each statement execute function app.reject_change();
alter table app.invitations enable always trigger invitations_guard;
alter table app.invitations enable always trigger invitations_no_delete;
alter table app.invitations enable always trigger invitations_no_truncate;

-- ---------------------------------------------------------------------------
-- 2. Held organisations: suspended or read only
-- ---------------------------------------------------------------------------

create index events_emergency_state_idx on public.events (org_id, seq)
  where kind in ('organisation.suspended', 'organisation.read_only', 'organisation.reinstated');

-- The organisation's state from the last of the three events on its chain:
-- 'suspended', 'read_only' or 'active' (emergencyStateFrom in core).
create function app.org_emergency_state(p_org uuid) returns text
language sql stable security definer set search_path = ''
as $$
  select coalesce((
    select case e.kind when 'organisation.suspended' then 'suspended' when 'organisation.read_only' then 'read_only' else 'active' end
      from public.events e
     where e.org_id = p_org
       and e.kind in ('organisation.suspended', 'organisation.read_only', 'organisation.reinstated')
     order by e.seq desc
     limit 1
  ), 'active')
$$;

revoke execute on function app.org_emergency_state(uuid) from public, anon, authenticated;
grant execute on function app.org_emergency_state(uuid) to service_role;

-- Whether the signed-in person acts for the organisation: a member of it, at
-- any assurance level, or a managed officer assigned to it.
create function app.acts_for_org(p_org uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select (select auth.uid()) is not null and (
    exists (select 1 from public.memberships m where m.org_id = p_org and m.user_id = (select auth.uid()))
    or exists (select 1 from public.managed_assignments a where a.client_org_id = p_org and a.user_id = (select auth.uid()))
  )
$$;

revoke execute on function app.acts_for_org(uuid) from public, anon, authenticated;
grant execute on function app.acts_for_org(uuid) to service_role;

-- Before every write to a public table that belongs to an organisation.
create function app.refuse_write_when_held() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  r jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  prior jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) else null end;
  orgs uuid[];
  o uuid;
  state text;
begin
  if (select auth.uid()) is null or app.is_platform_admin() then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if tg_table_name = 'organisations' then
    orgs := array[(r ->> 'id')::uuid];
  elsif tg_table_name = 'managed_assignments' then
    orgs := array[(r ->> 'client_org_id')::uuid];
  else
    orgs := array[(r ->> 'org_id')::uuid];
    if prior is not null then orgs := orgs || (prior ->> 'org_id')::uuid; end if;
  end if;
  foreach o in array orgs loop
    if o is null or not app.acts_for_org(o) then continue; end if;
    state := app.org_emergency_state(o);
    if state = 'suspended' then
      raise exception 'This organisation is suspended' using errcode = 'ILT02';
    elsif state = 'read_only' then
      raise exception 'This organisation is read only' using errcode = 'ILT02';
    end if;
  end loop;
  return case when tg_op = 'DELETE' then old else new end;
end
$$;

revoke execute on function app.refuse_write_when_held() from public, anon, authenticated;

do $$
declare
  t text;
begin
  for t in
    select c.table_name
      from information_schema.columns c
      join information_schema.tables tb on tb.table_schema = c.table_schema and tb.table_name = c.table_name and tb.table_type = 'BASE TABLE'
     where c.table_schema = 'public' and c.column_name = 'org_id'
       -- Events are the evidence chain, written only by appending. A held
       -- organisation's people still read its files, and each view is an
       -- event, so the chain stays open; the state kinds are guarded below
       -- and the officer kinds by events_insert (question 59).
       and c.table_name <> 'events'
    union
    select 'organisations'
    union
    select 'managed_assignments'
  loop
    execute format('create trigger %I before insert or update or delete on public.%I for each row execute function app.refuse_write_when_held()', t || '_refuse_when_held', t);
    execute format('alter table public.%I enable always trigger %I', t, t || '_refuse_when_held');
  end loop;
end
$$;

-- Only the platform (as the service role) writes the three state events.
create function app.emergency_events_guard() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if (select auth.uid()) is not null and new.kind in ('organisation.suspended', 'organisation.read_only', 'organisation.reinstated') then
    raise exception 'Only the platform changes an organisation''s state' using errcode = '42501';
  end if;
  return new;
end
$$;

revoke execute on function app.emergency_events_guard() from public, anon, authenticated;

create trigger events_emergency_guard
  before insert on public.events
  for each row execute function app.emergency_events_guard();
alter table public.events enable always trigger events_emergency_guard;

-- ---------------------------------------------------------------------------
-- 3. Organisation rows written by a signed-in person
-- ---------------------------------------------------------------------------

create function app.organisations_written_audit() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  changed text[] := array[]::text[];
  values_text text := '';
begin
  if (select auth.uid()) is null then
    return null;
  end if;
  if new.name is distinct from old.name then changed := array_append(changed, 'name'); end if;
  if new.trade_licence_number is distinct from old.trade_licence_number then changed := array_append(changed, 'trade_licence_number'); end if;
  if new.licensing_authority is distinct from old.licensing_authority then changed := array_append(changed, 'licensing_authority'); end if;
  if new.jurisdiction_kind is distinct from old.jurisdiction_kind then changed := array_append(changed, 'jurisdiction_kind'); end if;
  if new.goaml_org_reference is distinct from old.goaml_org_reference then changed := array_append(changed, 'goaml_org_reference'); end if;
  if new.branding is distinct from old.branding then changed := array_append(changed, 'branding'); end if;
  if new.sector_pack_ids is distinct from old.sector_pack_ids then changed := array_append(changed, 'sector_pack_ids'); end if;
  if new.settings is distinct from old.settings then changed := array_append(changed, 'settings'); end if;
  if cardinality(changed) = 0 then
    return null;
  end if;
  values_text := (to_jsonb(new) - 'id' - 'created_at' - 'type' - 'slug' - 'plan')::text;
  perform app.write_event(
    new.id, 'organisation', new.id, 'organisation.record_written', app.current_actor(),
    'Organisation record changed: ' || array_to_string(changed, ', '),
    '{"columns":' || to_json(changed)::text || ',"valuesHash":"' || app.sha256_hex(values_text) || '"}',
    false
  );
  return null;
end
$$;

revoke execute on function app.organisations_written_audit() from public, anon, authenticated;

create trigger organisations_written_audit
  after update on public.organisations
  for each row execute function app.organisations_written_audit();
alter table public.organisations enable always trigger organisations_written_audit;

-- ---------------------------------------------------------------------------
-- 4. Billing records: checkout_closed and webhook_unmatched
-- ---------------------------------------------------------------------------

alter table app.billing_records add column checkout_key text;
alter table app.billing_records add column reason text;
alter table app.billing_records add column event_id text;
alter table app.billing_records add column event_type text;
alter table app.billing_records add column livemode boolean;

alter table app.billing_records drop constraint billing_records_kind_check;
alter table app.billing_records add constraint billing_records_kind_check
  check (kind in ('subscription', 'usage_reported', 'checkout_started', 'checkout_closed', 'webhook_unmatched'));

alter table app.billing_records drop constraint billing_records_shape;
alter table app.billing_records add constraint billing_records_shape check (
  (kind = 'subscription' and customer_id is not null and subscription_id is not null and status is not null and observed_at is not null and value is null and expires_at is null
      and checkout_key is null and reason is null and event_id is null)
  or (kind = 'usage_reported' and customer_id is not null and subscription_id is not null and value is not null and period_start is not null and period_end is not null and status is null and observed_at is null and expires_at is null
      and checkout_key is null and reason is null and event_id is null)
  or (kind = 'checkout_started' and subscription_id is null and plan_id is not null and quantity is not null and quantity > 0 and expires_at is not null
      and status is null and value is null and observed_at is null and period_start is null and period_end is null and managed_service is null
      and checkout_key is null and reason is null and event_id is null)
  or (kind = 'checkout_closed' and checkout_key is not null and source_id = 'closed:' || checkout_key and reason in ('expired', 'cancelled')
      and subscription_id is null and status is null and value is null and observed_at is null and expires_at is null and event_id is null)
  or (kind = 'webhook_unmatched' and event_id is not null and source_id = 'unmatched:' || event_id and event_type is not null and livemode is not null
      and reason in ('no_organisation', 'unknown_organisation', 'malformed_organisation_id')
      and subscription_id is null and status is null and value is null and observed_at is null and expires_at is null and checkout_key is null)
);
