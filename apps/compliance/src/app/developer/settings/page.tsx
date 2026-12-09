import { IndexCard, PageHeader } from '@identlayer/ui'
import { getTranslations } from 'next-intl/server'
import { FileFacts, FileSection } from '@/components/files/parts'
import { getPageContext } from '@/server/context'
import { developerSettings } from '@/server/usecases'

export default async function DeveloperSettingsPage() {
  const page = await getPageContext('developer')
  if (page === null) return null
  const settings = await developerSettings(page.ctx)
  const t = await getTranslations('developer')
  const others = settings.members
  return (
    <div className="flex flex-col gap-12">
      <PageHeader title={t('settings.title')} subtitle={t('settings.subtitle')} />
      <div className="grid gap-12 lg:grid-cols-12 lg:gap-6">
        <div className="flex min-w-0 flex-col gap-12 lg:col-span-8">
          <FileSection id="organisation" title={t('settings.organisation')}>
            <IndexCard>
              <FileFacts
                items={[
                  [t('settings.name'), settings.organisation],
                  [t('settings.type'), t('settings.typeValue')],
                  [t('settings.yourName'), settings.you.name ?? t('settings.nameNotOnRecord')],
                  [t('settings.yourRole'), t(`settings.role.${settings.you.role}`)],
                ]}
              />
            </IndexCard>
          </FileSection>
          <FileSection id="people" title={t('settings.people')}>
            {others.length === 0 ? (
              <p className="text-body text-ink-2">{t('settings.peopleEmpty')}</p>
            ) : (
              <ul className="flex flex-col" data-testid="developer-people">
                {others.map((member, index) => (
                  <li key={`${member.name ?? ''}-${index}`} className="flex items-center justify-between gap-4 border-t border-line py-4 last:border-b">
                    <span className="min-w-0 text-body text-ink">{member.name ?? t('settings.nameNotOnRecord')}</span>
                    <span className="shrink-0 text-label text-ink-2">{t(`settings.role.${member.role}`)}</span>
                  </li>
                ))}
              </ul>
            )}
          </FileSection>
        </div>
        <aside className="flex flex-col gap-3 self-start rounded-index border border-line bg-canvas p-7 lg:col-span-4" aria-labelledby="how-title">
          <h2 id="how-title" className="text-card text-ink">
            {t('settings.howTitle')}
          </h2>
          <p className="text-body text-ink-2">{t('settings.how')}</p>
        </aside>
      </div>
    </div>
  )
}
