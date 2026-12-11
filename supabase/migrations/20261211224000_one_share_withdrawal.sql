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

create unique index events_one_share_withdrawal on public.events (org_id, subject_id)
  where kind = 'file.share_withdrawn' and subject_type = 'share';
