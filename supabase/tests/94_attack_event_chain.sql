-- Security review, part 4: the event hash chain.
--
-- Supplying seq, prev_hash, hash or created_at; many rows in one statement;
-- splicing rows between two organisations' chains. Two sessions writing to
-- one chain at once, with one of them holding its transaction open, is
-- tested by scripts/db-test.sh, because one psql session cannot do it.
--
-- Before the fix: all of these failed. Nothing in this file needed a change
-- to the migrations.

-- ---------------------------------------------------------------------------
-- Attack 1: supply the chain columns.
-- ---------------------------------------------------------------------------

do $$
declare
  a uuid := tests.id('a');
  col text;
  val text;
  top bigint;
  top_hash text;
  top_at timestamptz;
  r public.events;
  ins text := 'insert into public.events (org_id, subject_type, subject_id, kind, actor, summary, payload_hash, %s) values (%L, ''deal'', %L, ''deal.updated'', %L, ''Deal updated'', %L, %s)';
begin
  -- An API caller, even the officer, cannot name them at all.
  perform tests.login('a_officer');
  foreach col in array array['seq', 'prev_hash', 'hash', 'created_at', 'id', 'actor_user_id'] loop
    val := case col
      when 'seq' then '1'
      when 'created_at' then '''2001-01-01'''
      when 'id' then quote_literal(tests.id('atk.event.id'))
      when 'actor_user_id' then quote_literal(tests.id('a_owner'))
      else quote_literal(repeat('0', 64)) end;
    perform tests.throws(
      format(ins, col, a, tests.id('a.deal1'), tests.id('a_officer'), tests.hash('c1'), val),
      format('an officer cannot supply %s for an event', col), '42501,428C9');
  end loop;
  perform tests.throws(
    format('insert into public.events (org_id, subject_type, subject_id, kind, actor, summary, payload_hash) values (%L, ''deal'', %L, ''deal.updated'', %L, ''Deal updated'', %L)',
           a, tests.id('a.deal1'), tests.id('a_owner'), tests.hash('c1')),
    'an officer cannot write an event in the owner''s name', '42501');
  perform tests.throws(
    format('insert into public.events (org_id, subject_type, subject_id, kind, actor, summary, payload_hash) values (%L, ''deal'', %L, ''deal.updated'', ''system:cron'', ''Deal updated'', %L)',
           a, tests.id('a.deal1'), tests.hash('c1')),
    'or as a system actor', '42501');
  perform tests.logout();

  -- The service role can name them, and every value is thrown away.
  select seq, hash, created_at into top, top_hash, top_at from public.events where org_id = a order by seq desc limit 1;
  perform tests.become('service_role');
  foreach col in array array['1', (top)::text, (top + 100)::text, '9223372036854775807'] loop
    insert into public.events (org_id, seq, subject_type, subject_id, kind, actor, summary, payload_hash, prev_hash, hash, created_at)
    values (a, col::bigint, 'deal', tests.id('a.deal1'), 'deal.updated', 'system:test', 'Deal updated', tests.hash('c2' || col),
            repeat('a', 64), repeat('b', 64), '2001-01-01')
    returning * into r;
    perform tests.ok(r.seq = top + 1 and r.prev_hash = top_hash and r.hash not in (repeat('b', 64), top_hash),
      format('an event sent with seq %s is stored as the next in the chain', col));
    perform tests.ok(r.created_at >= top_at and r.created_at > now() - interval '1 hour', 'and its backdated time is replaced by the clock');
    top := r.seq; top_hash := r.hash; top_at := r.created_at;
  end loop;
  perform tests.throws(
    format('insert into public.events (org_id, seq, subject_type, subject_id, kind, actor, summary, payload_hash, prev_hash, hash) values (null, 1, ''deal'', %L, ''deal.updated'', ''system:test'', ''Deal updated'', %L, %L, %L)',
           tests.id('a.deal1'), tests.hash('c3'), repeat('0', 64), repeat('0', 64)),
    'an event with no organisation is refused', '23502');

  -- Many rows in one statement each take their own place.
  insert into public.events (org_id, subject_type, subject_id, kind, actor, summary, payload_hash)
  select a, 'deal', tests.id('a.deal1'), 'deal.updated', 'system:test', 'Deal updated', tests.hash('c4' || i)
  from generate_series(1, 25) i;
  perform tests.ok((select max(seq) = top + 25 and count(*) = top + 25 from public.events where org_id = a),
    '25 events in one statement get 25 consecutive seq values');
  -- Rows for two organisations in one statement.
  insert into public.events (org_id, subject_type, subject_id, kind, actor, summary, payload_hash)
  select case when i % 2 = 0 then a else tests.id('b') end, 'organisation', case when i % 2 = 0 then a else tests.id('b') end,
         'organisation.updated', 'system:test', 'Organisation details updated', tests.hash('c5' || i)
  from generate_series(1, 10) i;
  perform tests.logout();

  perform tests.ok(public.verify_event_chain(a) is null and public.verify_event_chain(tests.id('b')) is null,
    'both chains verify after all of that');
  perform tests.ok(
    not exists (
      select 1 from (select created_at, lag(created_at) over (partition by org_id order by seq) as earlier from public.events) x
      where x.created_at < x.earlier),
    'event times never run backwards along a chain');
  perform tests.ok(
    (select count(*) = count(distinct hash) from public.events),
    'no two events share a hash, in one chain or across chains');
end
$$;

-- ---------------------------------------------------------------------------
-- Attack 2: splice. Only someone who can switch the triggers off can try
-- (the owner or a superuser), so each case does that, checks that
-- verify_event_chain() notices, and rolls back.
-- ---------------------------------------------------------------------------

-- The same content in two organisations never has the same hash, because the
-- organisation is part of what is hashed.
select tests.ok(
  app.event_hash(repeat('0', 64), app.event_canonical_text('system:test', '2026-12-08 09:30:00+00', 'deal.created', false, tests.id('a'), tests.hash('s'), 1, tests.id('a.deal1'), 'deal', 'Deal created'))
  <> app.event_hash(repeat('0', 64), app.event_canonical_text('system:test', '2026-12-08 09:30:00+00', 'deal.created', false, tests.id('b'), tests.hash('s'), 1, tests.id('a.deal1'), 'deal', 'Deal created')),
  'the organisation is part of the hash');

-- A row of a copied to the end of b, linked to b's last hash, a's hash kept.
begin;
alter table public.events disable trigger events_chain;
insert into public.events (org_id, seq, subject_type, subject_id, kind, actor, summary, payload_hash, officer_only, prev_hash, hash, created_at)
select tests.id('b'), (select max(seq) + 1 from public.events where org_id = tests.id('b')),
       e.subject_type, e.subject_id, e.kind, e.actor, e.summary, e.payload_hash, e.officer_only,
       (select hash from public.events where org_id = tests.id('b') order by seq desc limit 1), e.hash, e.created_at
from public.events e where e.org_id = tests.id('a') and e.seq = 2;
alter table public.events enable always trigger events_chain;
select tests.ok(
  public.verify_event_chain(tests.id('b')) = (select max(seq) from public.events where org_id = tests.id('b')),
  'an event copied from a to the end of b with its old hash is found');
select tests.ok(public.verify_event_chain(tests.id('a')) is null, 'and a is unaffected');
rollback;

-- A row moved from b into a, keeping its seq and hashes.
begin;
alter table public.events disable trigger events_append_only;
alter table public.events disable trigger events_org_id_fixed;
update public.events set org_id = tests.id('a'), seq = (select max(seq) + 1 from public.events where org_id = tests.id('a'))
where org_id = tests.id('b') and seq = 3;
alter table public.events enable always trigger events_append_only;
alter table public.events enable always trigger events_org_id_fixed;
select tests.ok(public.verify_event_chain(tests.id('b')) = 4, 'an event moved out of b leaves a gap that is found');
select tests.ok(
  public.verify_event_chain(tests.id('a')) = (select max(seq) from public.events where org_id = tests.id('a')),
  'and it does not fit where it was put in a');
rollback;

-- The last events of the two chains swapped.
begin;
alter table public.events disable trigger events_append_only;
alter table public.events disable trigger events_org_id_fixed;
alter table public.events drop constraint events_org_id_seq_key;
update public.events e set org_id = case e.org_id when tests.id('a') then tests.id('b') else tests.id('a') end
where (e.org_id, e.seq) in (select org_id, max(seq) from public.events where org_id in (tests.id('a'), tests.id('b')) group by org_id);
select tests.ok(public.verify_event_chain(tests.id('a')) is not null, 'a chain that ends with another chain''s last event does not verify');
select tests.ok(public.verify_event_chain(tests.id('b')) is not null, 'in both directions');
rollback;

-- A whole chain renumbered to hide a removed row.
begin;
alter table public.events disable trigger events_append_only;
alter table public.events drop constraint events_seq_check;
delete from public.events where org_id = tests.id('a') and seq = 4;
update public.events set seq = -seq where org_id = tests.id('a') and seq > 4;
update public.events set seq = -seq - 1 where org_id = tests.id('a') and seq < 0;
select tests.ok(
  (select count(*) = max(seq) from public.events where org_id = tests.id('a')),
  'the renumbered chain has no gap in seq');
select tests.ok(public.verify_event_chain(tests.id('a')) = 4, 'and the removal is still found where it happened');
rollback;

select tests.ok(public.verify_event_chain(tests.id('a')) is null and public.verify_event_chain(tests.id('b')) is null,
  'after the rollbacks both chains verify');
select tests.ok(
  (select count(*) from pg_trigger where tgrelid = 'public.events'::regclass and not tgisinternal and tgenabled <> 'A') = 0,
  'and every trigger on events is switched on');
