-- identlayer: the platform's reads of an unclaimed officer approval document,
-- in the access log (leftovers pass, 11 December 2026).
--
-- Since the shares leftovers pass /admin/unclaimed-documents lists each stored
-- officer approval document that no approval names (question 369), read only,
-- and nothing opened one. The platform team may now open one, read only, with
-- a link that works for at most five minutes; each opening is logged in
-- access_log, the organisation's record of who read what (brief, section 5:
-- evidence and access logs are append-only). Such a document has no files row
-- (it is the letter an officer approval upload stored, at
-- uploads/<org>/officer/<sha256>.<ext>), so the row names its stored path.
--
--   1. access_log.stored_path: the path read. Set only on such a read, with no
--      file, emergency access or subject named, and only a path of the
--      organisation's own officer document folder.
--   2. The old check "a file or a read under emergency access" also takes a
--      stored path.
--   3. Only an owner or admin of a platform organisation, as the row's reader
--      and from that organisation, is logged reading one (trigger, every role,
--      the service role and a superuser included). Nobody signed in inserts
--      one: access_log_insert has no branch for it, so only the server writes
--      it (SystemPort.logUnclaimedDocumentRead).
--
-- New error code: none. IL002 (not permitted by a rule) as before.

alter table public.access_log add column stored_path text;

alter table public.access_log drop constraint access_log_check;
alter table public.access_log
  add constraint access_log_names_what_was_read
  check (file_id is not null or emergency_access_id is not null or stored_path is not null);

alter table public.access_log
  add constraint access_log_stored_path_alone
  check (
    stored_path is null
    or (
      file_id is null and emergency_access_id is null and subject_type is null and subject_id is null
      and stored_path ~ ('^uploads/' || org_id::text || '/officer/[0-9a-f]{64}\.(pdf|jpg|png)$')
    )
  );

create function app.access_log_stored_path_guard() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.stored_path is null then
    return null;
  end if;
  if not exists (
    select 1
    from public.memberships m
    join public.organisations o on o.id = m.org_id
    where m.user_id = new.viewer_user_id
      and m.org_id = new.viewer_org_id
      and o.type = 'platform'
      and m.role in ('owner', 'admin')
  ) then
    raise exception 'Only the platform team is logged reading an unclaimed document' using errcode = 'IL002';
  end if;
  return null;
end
$$;

create trigger access_log_stored_path_guard after insert on public.access_log
  for each row execute function app.access_log_stored_path_guard();
alter table public.access_log enable always trigger access_log_stored_path_guard;

revoke all on function app.access_log_stored_path_guard() from public;
