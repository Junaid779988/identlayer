-- The events hash chain: it verifies, it matches packages/core, and it
-- notices a row changed by a superuser who switched the trigger off.

do $$
declare
  a uuid := tests.id('a');
  b uuid := tests.id('b');
  person text;
  r record;
  n bigint;
begin
  perform tests.ok(public.verify_event_chain(a) is null, 'the chain of organisation a verifies');
  perform tests.ok(public.verify_event_chain(b) is null, 'the chain of organisation b verifies');
  perform tests.ok(public.verify_event_chain(tests.id('d')) is null, 'the chain of the developer organisation verifies');
  perform tests.ok(public.verify_event_chain(gen_random_uuid()) is null, 'an organisation with no events verifies');

  select count(*), min(seq) as first, max(seq) as last into r from public.events where org_id = a;
  perform tests.ok(r.count > 15 and r.first = 1 and r.last = r.count, 'seq runs from 1 with no gaps, over ' || r.count || ' events');
  perform tests.ok((select prev_hash = repeat('0', 64) from public.events where org_id = a and seq = 1), 'the first event starts from 64 zeros');
  perform tests.ok(
    not exists (
      select 1 from public.events e join public.events p on p.org_id = e.org_id and p.seq = e.seq - 1
      where e.prev_hash <> p.hash),
    'every event carries the hash of the one before it');
  perform tests.ok(
    not exists (select 1 from public.events where created_at <> date_trunc('milliseconds', created_at)),
    'event times are whole milliseconds, as the canonical text needs');
  perform tests.ok(
    (select count(distinct org_id) from public.events) >= 5,
    'each organisation has its own chain');

  -- The hash, recomputed here without the database's own functions.
  perform tests.ok(
    not exists (
      select 1 from public.events e
      where e.hash <> encode(extensions.digest(convert_to(
        e.prev_hash || format(
          '{"actor":%s,"at":"%s","kind":%s,"officerOnly":%s,"orgId":"%s","payloadHash":"%s","seq":%s,"subjectId":"%s","subjectType":%s,"summary":%s}',
          to_jsonb(e.actor), to_char(e.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'), to_jsonb(e.kind), e.officer_only::text,
          e.org_id, e.payload_hash, e.seq, e.subject_id, to_jsonb(e.subject_type), to_jsonb(e.summary)),
        'UTF8'), 'sha256'), 'hex')),
    'every stored hash is sha256 of prev_hash followed by the documented canonical text');

  -- Two values computed by computeEventHash() in packages/core/src/platform/events.ts.
  perform tests.ok(
    app.event_hash(repeat('0', 64), app.event_canonical_text(
      'system:test', '2026-12-08T09:30:00.123Z', 'deal.created', false, '11111111-1111-4111-8111-111111111111',
      'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855', 1, '22222222-2222-4222-8222-222222222222', 'deal', 'Deal "created"'))
    = '0b053ce89f2c15f859ddefd81076267e284e1b2f3ed17635ce9f93ec5ebaf995',
    'the hash of the documented example equals the value packages/core computes');
  perform tests.ok(
    app.event_hash(repeat('ab', 32), app.event_canonical_text(
      '33333333-3333-4333-8333-333333333333', '2026-12-08T09:30:00.123Z', 'deal.created', true, '11111111-1111-4111-8111-111111111111',
      'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855', 2, '22222222-2222-4222-8222-222222222222', 'deal',
      E'Tab\there, back\\slash, é, \x01 and ديمو'))
    = '3765f7c280da53c03cd3f64e5ea013074f2cc4cad0f762611119fb48884e4fe3',
    'escapes, control characters, accents and Arabic hash as packages/core hashes them');

  -- Whatever a caller sends for seq, prev_hash, hash and created_at is replaced.
  perform tests.become('service_role');
  insert into public.events (id, org_id, seq, subject_type, subject_id, kind, actor, summary, payload_hash, prev_hash, hash, created_at)
  values (tests.id('a.ev.forged'), a, 9999, 'deal', tests.id('a.deal1'), 'deal.updated', 'system:test', 'Deal updated', tests.hash('p'),
          repeat('f', 64), repeat('e', 64), '2001-01-01');
  perform tests.logout();
  select * into r from public.events where id = tests.id('a.ev.forged');
  select max(seq) into n from public.events where org_id = a;
  perform tests.ok(r.seq = n and r.hash <> repeat('e', 64) and r.prev_hash <> repeat('f', 64) and r.created_at > now() - interval '1 hour',
    'seq, prev_hash, hash and created_at supplied by the caller are ignored');
  perform tests.ok(public.verify_event_chain(a) is null, 'and the chain still verifies');

  -- Who may verify.
  foreach person in array array['a_officer', 'a_deputy', 'a_owner', 'm_officer1'] loop
    perform tests.login(person);
    perform tests.ok(public.verify_event_chain(a) is null, person || ' can verify the chain of a');
    perform tests.logout();
  end loop;
  foreach person in array array['a_agent1', 'a_viewer', 'a_admin', 'd_owner', 'b_officer', 'nobody'] loop
    perform tests.login(person);
    perform tests.throws(format('select public.verify_event_chain(%L)', a), person || ' cannot probe the chain of a', '42501');
    perform tests.logout();
  end loop;
  perform tests.become('service_role');
  perform tests.ok(public.verify_event_chain(a) is null, 'the service role can verify the chain');
  perform tests.logout();
end
$$;

-- Tampering. A superuser (or the table owner) can switch the append-only
-- trigger off; nothing in a database can stop its owner. The chain is how it
-- is noticed. Each case runs in a transaction that is rolled back.

begin;
alter table public.events disable trigger events_append_only;
update public.events set summary = 'Deal created by someone else' where org_id = tests.id('a') and seq = 3;
alter table public.events enable always trigger events_append_only;
select tests.ok(public.verify_event_chain(tests.id('a')) = 3, 'a summary edited with the trigger off is found at its seq');
select tests.ok(public.verify_event_chain(tests.id('b')) is null, 'the other organisation''s chain is unaffected');
rollback;

begin;
alter table public.events disable trigger events_append_only;
update public.events set officer_only = false where id = tests.id('a.ev.note1');
alter table public.events enable always trigger events_append_only;
select tests.ok(
  public.verify_event_chain(tests.id('a')) = (select seq from public.events where id = tests.id('a.ev.note1')),
  'an officer-only event made visible is found');
rollback;

begin;
alter table public.events disable trigger events_append_only;
update public.events set created_at = created_at - interval '1 day' where org_id = tests.id('a') and seq = 5;
alter table public.events enable always trigger events_append_only;
select tests.ok(public.verify_event_chain(tests.id('a')) = 5, 'a backdated event is found');
rollback;

-- A careful forger who also recomputes the row's own hash breaks the link to
-- the next row instead.
begin;
alter table public.events disable trigger events_append_only;
update public.events e
set summary = 'Rewritten',
    hash = app.event_hash(e.prev_hash, app.event_canonical_text(
      e.actor, e.created_at, e.kind, e.officer_only, e.org_id, e.payload_hash, e.seq, e.subject_id, e.subject_type, 'Rewritten'))
where org_id = tests.id('a') and seq = 4;
alter table public.events enable always trigger events_append_only;
select tests.ok(public.verify_event_chain(tests.id('a')) = 5, 'a row rewritten with a fresh hash breaks the next row''s link');
rollback;

-- A deleted row leaves a gap.
begin;
alter table public.events disable trigger events_append_only;
delete from public.events where org_id = tests.id('a') and seq = 2;
alter table public.events enable always trigger events_append_only;
select tests.ok(public.verify_event_chain(tests.id('a')) = 3, 'a deleted event is found at the row after the gap');
rollback;

-- A row slipped in with the chain trigger off.
begin;
alter table public.events disable trigger events_chain;
insert into public.events (org_id, seq, subject_type, subject_id, kind, actor, summary, payload_hash, prev_hash, hash)
select tests.id('a'), max(seq) + 1, 'deal', tests.id('a.deal1'), 'deal.updated', 'system:test', 'Slipped in', tests.hash('s'), repeat('0', 64), repeat('1', 64)
from public.events where org_id = tests.id('a');
alter table public.events enable always trigger events_chain;
select tests.ok(
  public.verify_event_chain(tests.id('a')) = (select max(seq) from public.events where org_id = tests.id('a')),
  'an event inserted with the chain trigger off is found');
rollback;

select tests.ok(public.verify_event_chain(tests.id('a')) is null, 'after the rollbacks the chain verifies again');
select tests.ok(
  (select count(*) from pg_trigger where tgrelid = 'public.events'::regclass and tgname in ('events_append_only', 'events_no_truncate', 'events_chain') and tgenabled = 'A') = 3,
  'and the triggers on events are all switched on');
