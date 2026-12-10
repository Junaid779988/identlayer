import { IndexCard, PageHeader } from '@identlayer/ui'
import { getTranslations } from 'next-intl/server'
import { getPageContext } from '@/server/context'
import { brandingLogo, organisationSettings, workspaceSettings } from '@/server/usecases'
import { BrandingForm } from '@/components/workspace/BrandingForm'
import { LinkDefaultsForm, LogoForm, NotificationsForm } from '@/components/workspace/SettingsForms'
import { formatNumber } from '@/i18n/format'
import { Facts, formErrors, ReadOnlyNote, Section } from '@/components/workspace/parts'
import { removeLogoAction, updateBrandingAction, updateLinkDefaultsAction, updateNotificationsAction, uploadLogoAction } from './actions'

const PACK_KEYS = ['ae_real_estate', 'ae_dpms', 'ae_csp', 'ae_auditors'] as const

export default async function SettingsPage() {
  const page = await getPageContext('workspace')
  if (page === null) return null
  const settings = await organisationSettings(page.ctx)
  const prefs = await workspaceSettings(page.ctx)
  const logo = await brandingLogo(page.ctx)
  const t = await getTranslations('workspace')
  const common = { save: t('settings.save'), saving: t('settings.saving'), saved: t('settings.saved'), errors: formErrors(t) }
  const kb = formatNumber(Math.round(prefs.logoLimits.maxBytes / 1024))
  const given = (value: string | null) => value ?? t('settings.notGiven')

  return (
    <div className="flex flex-col gap-16">
      <PageHeader title={t('settings.title')} subtitle={t('settings.subtitle')} />
      {!settings.canManage ? <ReadOnlyNote>{t('settings.readOnly')}</ReadOnlyNote> : null}

      <Section id="organisation" title={t('settings.orgTitle')} description={t('settings.detailsNote')}>
        <Facts
          items={[
            [t('settings.name'), settings.name],
            [t('settings.licence'), settings.tradeLicenceNumber !== null ? <span className="font-mono">{settings.tradeLicenceNumber}</span> : t('settings.notGiven')],
            [t('settings.authority'), given(settings.licensingAuthority)],
            [t('settings.jurisdiction'), settings.jurisdictionKind !== null ? t(`settings.jurisdictionKind.${settings.jurisdictionKind}`) : t('settings.notGiven')],
          ]}
        />
      </Section>

      <Section id="pack" title={t('settings.packTitle')} description={t('settings.packDescription')}>
        <ul className="grid gap-6 md:grid-cols-2" data-testid="packs">
          {settings.packs.map((pack) => {
            const key = pack.id.replace('.', '_')
            const name = (PACK_KEYS as readonly string[]).includes(key) ? t(`settings.packName.${key as (typeof PACK_KEYS)[number]}`) : t('settings.packUnknown', { id: pack.id })
            return (
              <li key={pack.id} className="min-w-0">
                <IndexCard tab={name} sector="lagoon" className="flex flex-col gap-2">
                  <p className="text-card text-ink">{name}</p>
                  {pack.built ? (
                    <>
                      {pack.version !== null ? <p className="text-label font-normal text-ink-2">{t('settings.packVersion', { version: pack.version })}</p> : null}
                      {pack.supervisor !== null ? <p className="text-label font-normal text-ink-2">{t('settings.packSupervisor', { name: pack.supervisor })}</p> : null}
                    </>
                  ) : (
                    <p className="text-label font-normal text-ink-2">{t('settings.packNotBuilt')}</p>
                  )}
                </IndexCard>
              </li>
            )
          })}
        </ul>
      </Section>

      <Section id="branding" title={t('settings.brandingTitle')} description={t('settings.brandingDescription')}>
        <BrandingForm
          initial={settings.accentColour}
          canManage={settings.canManage}
          action={updateBrandingAction}
          words={{
            accent: t('settings.accent'),
            accentHint: t('settings.accentHint'),
            accentInvalid: t('settings.accentInvalid'),
            preview: t('settings.preview'),
            previewButton: t('settings.previewButton'),
            previewWelcome: t('settings.previewWelcome', { org: settings.name }),
            applied: t('settings.applied'),
            fallbackLow: t('settings.fallbackLow'),
            fallbackInvalid: t('settings.fallbackInvalid'),
            noAccent: t('settings.noAccent'),
            save: t('settings.save'),
            saving: t('settings.saving'),
            saved: t('settings.saved'),
            errors: formErrors(t),
          }}
        />
      </Section>

      <Section id="logo" title={t('settings.logoTitle')} description={t('settings.logoDescription')}>
        <LogoForm
          current={logo?.src ?? null}
          organisation={settings.name}
          canManage={prefs.canManage}
          maxBytes={prefs.logoLimits.maxBytes}
          upload={uploadLogoAction}
          remove={removeLogoAction}
          words={{
            ...common,
            save: t('settings.logoUpload'),
            saving: t('settings.logoUploading'),
            saved: t('settings.logoSaved'),
            tileTitle: t('settings.logoTile'),
            tileHint: t('settings.logoHint', { kb, min: formatNumber(prefs.logoLimits.minSide), max: formatNumber(prefs.logoLimits.maxSide) }),
            remove: t('settings.logoRemove'),
            removeFile: t('settings.logoRemoveFile', { file: '{file}' }),
            removing: t('settings.logoRemoving'),
            removed: t('settings.logoRemoved'),
            current: t('settings.logoCurrent'),
            none: t('settings.logoNone'),
            previewOnLink: t('settings.logoWhere'),
            refused: {
              empty: t('settings.logoRefused.empty'),
              size: t('settings.logoRefused.size', { kb }),
              type: t('settings.logoRefused.type'),
              format: t('settings.logoRefused.format'),
              unreadable: t('settings.logoRefused.unreadable'),
              too_small: t('settings.logoRefused.too_small', { min: formatNumber(prefs.logoLimits.minSide) }),
              too_large: t('settings.logoRefused.too_large', { max: formatNumber(prefs.logoLimits.maxSide) }),
              shape: t('settings.logoRefused.shape', { ratio: formatNumber(prefs.logoLimits.maxRatio) }),
            },
          }}
        />
      </Section>

      <Section id="link-defaults" title={t('settings.linkTitle')} description={t('settings.linkDescription')}>
        <LinkDefaultsForm
          initial={prefs.linkLifetimeHours}
          choices={prefs.lifetimeChoices}
          canManage={prefs.canManage}
          action={updateLinkDefaultsAction}
          words={{
            ...common,
            save: t('settings.linkSave'),
            saved: t('settings.linkSaved'),
            label: t('settings.linkLabel'),
            hint: t('settings.linkHint'),
            choices: {
              '24': { label: t('settings.lifetime.h24') },
              '48': { label: t('settings.lifetime.h48') },
              '72': { label: t('settings.lifetime.h72'), hint: t('settings.lifetime.default') },
              '168': { label: t('settings.lifetime.h168') },
              '336': { label: t('settings.lifetime.h336'), hint: t('settings.lifetime.longest') },
            },
          }}
        />
      </Section>

      <Section id="notifications" title={t('settings.notificationsTitle')} description={t('settings.notificationsDescription')}>
        <NotificationsForm
          kinds={prefs.notificationKinds}
          initial={prefs.notifications}
          canManage={prefs.canManage}
          action={updateNotificationsAction}
          words={{
            ...common,
            save: t('settings.notificationsSave'),
            saved: t('settings.notificationsSaved'),
            items: {
              officerReminders: { label: t('settings.notification.officerReminders'), hint: t('settings.notification.officerRemindersHint') },
              agentUpdates: { label: t('settings.notification.agentUpdates'), hint: t('settings.notification.agentUpdatesHint') },
            },
          }}
        />
      </Section>
    </div>
  )
}
