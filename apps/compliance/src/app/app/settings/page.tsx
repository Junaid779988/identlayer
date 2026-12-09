import { IndexCard, PageHeader } from '@identlayer/ui'
import { getTranslations } from 'next-intl/server'
import { getPageContext } from '@/server/context'
import { organisationSettings } from '@/server/usecases'
import { BrandingForm } from '@/components/workspace/BrandingForm'
import { Facts, formErrors, ReadOnlyNote, Section } from '@/components/workspace/parts'
import { updateBrandingAction } from './actions'

const PACK_KEYS = ['ae_real_estate', 'ae_dpms', 'ae_csp', 'ae_auditors'] as const

export default async function SettingsPage() {
  const page = await getPageContext('workspace')
  if (page === null) return null
  const settings = await organisationSettings(page.ctx)
  const t = await getTranslations('workspace')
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
    </div>
  )
}
