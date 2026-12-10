-- Test shim. Tests only, never a migration.
--
-- Creates what a Supabase project already provides, so the migrations can run
-- on a plain Postgres 16:
--   roles      anon, authenticated, service_role, and a non-superuser "postgres"
--              that owns the application schema (as on Supabase)
--   schema     auth, with auth.users, auth.uid(), auth.jwt(), auth.role()
--   schema     extensions, holding pgcrypto
--   privileges the permissive default grants Supabase gives the API roles, so
--              the tests prove the migrations lock things down in spite of them
--
-- Run as the cluster superuser, connected to the fresh test database.

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin noinherit;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin noinherit;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    create role service_role nologin noinherit bypassrls;
  end if;
  -- On Supabase, migrations run as "postgres": not a superuser, but it has
  -- BYPASSRLS. If the cluster superuser is itself called postgres (a stock
  -- local server), it is used as it is.
  if not exists (select 1 from pg_roles where rolname = 'postgres') then
    create role postgres login nosuperuser createdb createrole bypassrls;
  end if;
end
$$;

grant anon, authenticated, service_role to postgres;

do $$
begin
  execute format('grant all on database %I to postgres', current_database());
  execute format('alter database %I owner to postgres', current_database());
end
$$;

alter schema public owner to postgres;
grant usage on schema public to anon, authenticated, service_role;

create schema if not exists extensions;
grant usage on schema extensions to public;
create extension if not exists pgcrypto with schema extensions;

create schema if not exists auth;
grant usage on schema auth to anon, authenticated, service_role, postgres;

create table if not exists auth.users (
  id uuid primary key default gen_random_uuid(),
  email text unique,
  -- Supabase Auth keeps the metadata given at sign-up or invitation here
  -- (options.data of signUp and inviteUserByEmail); the app puts display_name in it.
  raw_user_meta_data jsonb,
  created_at timestamptz not null default now()
);
grant select, references on auth.users to postgres;
grant all on auth.users to service_role;

create or replace function auth.jwt() returns jsonb
language sql stable
as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb
$$;

create or replace function auth.uid() returns uuid
language sql stable
as $$
  select nullif(auth.jwt() ->> 'sub', '')::uuid
$$;

create or replace function auth.role() returns text
language sql stable
as $$
  select coalesce(auth.jwt() ->> 'role', 'anon')
$$;

grant execute on function auth.jwt(), auth.uid(), auth.role() to public;

-- Supabase's default privileges: everything postgres creates in public is
-- granted to the three API roles. The migrations must revoke what they do not
-- want, and the tests check that they did.
alter default privileges for role postgres in schema public
  grant all on tables to anon, authenticated, service_role;
alter default privileges for role postgres in schema public
  grant all on sequences to anon, authenticated, service_role;
alter default privileges for role postgres in schema public
  grant all on functions to anon, authenticated, service_role;

-- Schema storage: the two tables of Supabase Storage the migrations touch,
-- with the columns of the `Bucket` and `FileObjectV2` types in
-- @supabase/storage-js 2.120.0 (dist/index.d.mts) that they use. Row-level
-- security is on and the API roles hold the table rights, so the policies in
-- 20261210201100_private_storage.sql alone decide what a signed-in person
-- reads. Here the migration role owns the tables so it may add policies; on a
-- hosted project that is open question 124.
create schema if not exists storage;
grant usage on schema storage to anon, authenticated, service_role, postgres;

create table if not exists storage.buckets (
  id text primary key,
  name text not null unique,
  owner uuid,
  public boolean not null default false,
  file_size_limit bigint,
  allowed_mime_types text[],
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists storage.objects (
  id uuid primary key default gen_random_uuid(),
  bucket_id text references storage.buckets (id),
  name text,
  owner uuid,
  metadata jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (bucket_id, name)
);

alter table storage.buckets enable row level security;
alter table storage.objects enable row level security;
alter table storage.buckets owner to postgres;
alter table storage.objects owner to postgres;
grant select, insert, update, delete on storage.buckets, storage.objects to anon, authenticated, service_role;
