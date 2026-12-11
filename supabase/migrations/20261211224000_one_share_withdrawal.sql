-- identlayer: one withdrawal per share (shares pass, 11 December 2026).
-- CLAUDE.md rule 2, evidence is append-only, and rule 1, a named officer
-- decides.
--
-- A buyer file's sharing with a developer is withdrawn by appending a
-- file.share_withdrawn event about the share (20261209150200_withdrawn_shares.sql);
-- the share row stays. withdrawBuyerFileShare in the app asked "already
-- withdrawn?" outside its write, so two withdrawals of one share sent at once
-- each wrote an event: two decisions on record for one act. The app now asks
-- inside its write, after the organisation's decider lock (app.lock_deciders,
-- which every deciding event takes, 20261211190000_remaining_decider_writes.sql).
-- Here the database keeps one withdrawal per share for every role, whoever
-- writes the event, so a writer that skips the app's check is refused too
-- (23505). The local store keeps the same rule (core local-store.ts,
-- ShareWithdrawnError).
--
-- A unique index, as events_developer_confirmed_once
-- (20261210254300_developer_confirmation.sql). It reads only rows of this
-- kind; events stay append-only and nothing else changes.
--
-- Only an event about the share (subject_type 'share') withdraws it
-- (app.share_withdrawn, 20261209150200_withdrawn_shares.sql), so only those
-- are counted. Without subject_type in the predicate, an event of this kind
-- about another subject carrying the share's id took the share's one
-- withdrawal while withdrawing nothing, and the share could never be
-- withdrawn after it (review of the shares pass, 11 December 2026).

-- Pre-check (shares leftovers pass, 11 December 2026), before any hosted
-- database. On a database where two withdrawals of one share were already
-- written (the race this migration closes), create unique index would fail
-- with Postgres's own "could not create unique index" and a key, saying
-- nothing of what the rows are or what to do. Events are append-only
-- (CLAUDE.md rule 2), so the migration must not remove either withdrawal to
-- make room. app.assert_one_share_withdrawal_each refuses first, with how many
-- shares carry more than one withdrawal and the first of them, and the
-- migration stops there (23505, the state create unique index would have
-- raised). What to do with such rows is question 383 in docs/OPEN_QUESTIONS.md.
-- The function stays so the check can be run by hand before applying. It
-- locks events in share mode first (writers wait, readers do not), so the
-- check and the index see the same rows.
create function app.assert_one_share_withdrawal_each() returns void
language plpgsql set search_path = ''
as $$
declare
  twice bigint;
  first_org uuid;
  first_share uuid;
begin
  -- Review of the shares leftovers pass: hold events against writers until
  -- the migration's transaction ends (create unique index takes the same
  -- lock), so a withdrawal written between this check and the index cannot
  -- turn the clear refusal into Postgres's own words. Readers are not held.
  lock table public.events in share mode;
  select count(*) into twice from (
    select 1 from public.events
    where kind = 'file.share_withdrawn' and subject_type = 'share'
    group by org_id, subject_id
    having count(*) > 1
  ) duplicated;
  if twice = 0 then
    return;
  end if;
  select org_id, subject_id into first_org, first_share
  from public.events
  where kind = 'file.share_withdrawn' and subject_type = 'share'
  group by org_id, subject_id
  having count(*) > 1
  order by min(seq), org_id, subject_id
  limit 1;
  raise exception 'events_one_share_withdrawal was not created: % share(s) already have more than one file.share_withdrawn event', twice
    using errcode = '23505',
      detail = format('The first is share %s of organisation %s. Events are append-only, so this migration removes neither withdrawal.', first_share, first_org),
      hint = 'Decide what the record should say about these shares (docs/OPEN_QUESTIONS.md, question 383), then apply this migration again.';
end
$$;

revoke execute on function app.assert_one_share_withdrawal_each() from public, anon, authenticated, service_role;

select app.assert_one_share_withdrawal_each();

create unique index events_one_share_withdrawal on public.events (org_id, subject_id)
  where kind = 'file.share_withdrawn' and subject_type = 'share';
