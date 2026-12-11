-- Security review, part 7: what the catalogue says. Views, functions and
-- their grants, and what a table or function created later starts with.
--
-- Before the fix: a function created later by the migration role was
-- executable by anon and authenticated (Postgres grants EXECUTE to everyone
-- by default, and Supabase adds its own default grant in schema public), so
-- one forgotten REVOKE on a later SECURITY DEFINER function would have
-- opened it. The functions that existed were already locked down.

-- No views: a view runs with its owner's rights unless told otherwise, and
-- the owner skips row-level security.
select tests.ok(
  (select count(*) from pg_class c where c.relnamespace in ('public'::regnamespace, 'app'::regnamespace) and c.relkind in ('v', 'm', 'f', 'p')) = 0,
  'there are no views, materialised views, foreign tables or partitioned tables in public or app');
select tests.ok(
  (select count(*) from pg_rewrite r join pg_class c on c.oid = r.ev_class where c.relnamespace = 'public'::regnamespace) = 0,
  'and no rules on any table');
select tests.ok(
  (select count(*) from pg_inherits i join pg_class c on c.oid = i.inhparent where c.relnamespace = 'public'::regnamespace) = 0,
  'and no table has a child');

do $$
declare
  f record;
  allowed text[] := array[
    -- Questions about the caller, asked by the policies.
    'app.is_aal2()', 'app.org_type(uuid)', 'app.has_org_role(uuid,membership_role[])', 'app.is_member(uuid)',
    'app.has_brokerage_role(uuid,membership_role[])', 'app.is_managed_officer(uuid,boolean)', 'app.is_platform_admin()',
    'app.has_emergency_access(uuid)', 'app.can_read_org(uuid)', 'app.can_manage_org(uuid)', 'app.is_agent(uuid)',
    'app.is_officer(uuid)', 'app.can_decide(uuid)', 'app.can_read_reports(uuid)', 'app.reads_own_desk_record(uuid)', 'app.can_write_reports(uuid)',
    'app.agent_sees_deal(uuid)', 'app.agent_sees_party(uuid,uuid)', 'app.agent_sees_party(uuid)',
    'app.agent_sees_subject(uuid,text,uuid)', 'app.file_shared_with_me(uuid)', 'app.file_shared_with_org(uuid,uuid)',
    'app.can_read_file(uuid,uuid,file_kind,file_subject_kind,uuid)', 'app.can_read_file(uuid)',
    'app.is_my_live_emergency_access(uuid,uuid)',
    -- Answers only about a pack the caller wrote (20261210270000_owner_inspection_pack.sql).
    'app.is_own_pack(uuid,uuid)',
    -- Runs as the caller: on_hold back to whoever reads the hold under row-level security.
    'app.status_as_seen(subject_kind,uuid,text)',
    -- Pure functions of their arguments.
    'app.sha256_hex(text)', 'app.event_hash(text,text)',
    'app.event_canonical_text(text,timestamp with time zone,text,boolean,uuid,text,bigint,uuid,text,text)',
    'app.current_actor()', 'app.visible_length(text)', 'app.mentions_report(text)',
    -- Which event kinds record a decision: a fixed list, nothing about any row (writes pass).
    'app.event_kind_decides(text)', 'app.event_kind_exports_pack(text)',
    -- The API.
    'public.event_timeline(uuid)', 'public.verify_event_chain(uuid)'
  ];
  seen text[] := '{}';
  name_ text;
begin
  for f in
    select p.oid, n.nspname || '.' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' as long_name,
           n.nspname || '.' || p.proname || '(' || array_to_string(array(select format_type(x, null) from unnest(p.proargtypes) x), ',') || ')' as name,
           p.prosecdef, p.proconfig, p.prorettype = 'trigger'::regtype as is_trigger, pg_get_userbyid(p.proowner) as owner
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'app')
  loop
    name_ := replace(f.name, 'public.membership_role', 'membership_role');
    name_ := replace(replace(name_, 'public.file_kind', 'file_kind'), 'public.file_subject_kind', 'file_subject_kind');
    name_ := replace(name_, 'public.subject_kind', 'subject_kind');

    perform tests.ok(f.proconfig is not null and 'search_path=""' = any (f.proconfig),
      f.name || ': has an empty search_path, so no name inside it can be redirected');
    perform tests.ok(f.owner = 'postgres', f.name || ': belongs to the migration role');
    perform tests.ok(not has_function_privilege('anon', f.oid, 'execute'), f.name || ': anon cannot call it');
    perform tests.ok(
      not exists (select 1 from aclexplode(coalesce((select proacl from pg_proc where oid = f.oid), acldefault('f', (select proowner from pg_proc where oid = f.oid)))) x where x.grantee = 0),
      f.name || ': is not granted to PUBLIC');

    if has_function_privilege('authenticated', f.oid, 'execute') then
      perform tests.ok(name_ = any (allowed) or f.is_trigger,
        f.name || ': an API caller may execute it, so it must be on the reviewed list in this test');
      seen := seen || name_;
    end if;
    if f.is_trigger then
      perform tests.throws(format('select %s()', f.oid::regproc), f.name || ': a trigger function cannot be called directly', '0A000,42501,42883');
    end if;
  end loop;

  -- Functions that answer about other people or write for the caller.
  foreach name_ in array array[
    'app.write_event(uuid,text,uuid,text,text,text,text,boolean)', 'app.is_officer_user(uuid,uuid,boolean)',
    'app.subject_in_org(uuid,text,uuid)', 'app.latest_decision(uuid,public.subject_kind,uuid)',
    'app.lock_deciders(uuid)', 'app.require_decider(uuid,uuid,text)', 'app.owns_brokerage(uuid,uuid)'
  ] loop
    perform tests.ok(
      not has_function_privilege('authenticated', name_, 'execute') and not has_function_privilege('service_role', name_, 'execute'),
      name_ || ': no API role may call it');
  end loop;

  perform tests.login('a_agent1', 'aal1');
  perform tests.throws(
    format('select app.write_event(%L, ''deal'', %L, ''deal.note'', ''system:forged'', ''Forged'', ''{}'', false)', tests.id('a'), tests.id('a.deal1')),
    'an agent cannot write an event through the internal helper', '42501');
  perform tests.throws(format('select app.is_officer_user(%L, %L, false)', tests.id('b'), tests.id('b_officer')),
    'or ask who is an officer elsewhere', '42501');
  perform tests.throws(format('select app.latest_decision(%L, ''party'', %L)', tests.id('b'), tests.id('b.buyer1')),
    'or ask what was decided elsewhere', '42501');
  perform tests.throws(format('select app.subject_in_org(%L, ''deal'', %L)', tests.id('b'), tests.id('b.deal1')),
    'or ask whether a deal exists elsewhere', '42501');
  perform tests.logout();
end
$$;

-- What the next migration's objects start with. Created as the migration
-- role, checked, and rolled back.
begin;
set local role postgres;
create table public.zz_later (id uuid primary key);
create function public.zz_later_fn() returns integer language sql security definer set search_path = '' as 'select 1';
create function app.zz_later_fn() returns integer language sql security definer set search_path = '' as 'select 1';
create sequence public.zz_later_seq;
reset role;
select tests.ok(
  not has_function_privilege('anon', 'public.zz_later_fn()', 'execute') and not has_function_privilege('authenticated', 'public.zz_later_fn()', 'execute'),
  'a function created later in public starts with no grant to anon or authenticated');
select tests.ok(
  not has_function_privilege('anon', 'app.zz_later_fn()', 'execute') and not has_function_privilege('authenticated', 'app.zz_later_fn()', 'execute')
  and not has_function_privilege('service_role', 'app.zz_later_fn()', 'execute'),
  'a function created later in app starts with no grant to any API role');
select tests.ok(
  not has_table_privilege('anon', 'public.zz_later', 'select, insert, update, delete, truncate')
  and not has_table_privilege('authenticated', 'public.zz_later', 'select, insert, update, delete, truncate'),
  'a table created later starts with no grant to anon or authenticated');
select tests.ok(
  not has_sequence_privilege('anon', 'public.zz_later_seq', 'usage, select, update')
  and not has_sequence_privilege('authenticated', 'public.zz_later_seq', 'usage, select, update'),
  'and so does a sequence');
rollback;
