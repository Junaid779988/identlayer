-- Workspace settings (workspace pass, 10 December 2026): link defaults and
-- notification preferences per organisation, kept as one jsonb object. The
-- app reads it only through resolveWorkspaceSettings
-- (packages/core/src/platform/workspace-settings.ts), which keeps known keys
-- with valid values and fills in the defaults, so a value written through
-- the Data API cannot set a link lifetime outside the product's bounds.
--
-- Who may change it is the same as for branding: the organisations_update
-- policy (owner or admin of the organisation). The change is logged by the
-- use-case as an organisation.settings_changed event.

alter table public.organisations
  add column settings jsonb not null default '{}'::jsonb check (jsonb_typeof(settings) = 'object');

comment on column public.organisations.settings is
  'Link lifetime and notification preferences. Read through resolveWorkspaceSettings; unknown keys are ignored.';

grant update (settings) on public.organisations to authenticated;
