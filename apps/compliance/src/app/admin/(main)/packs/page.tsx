import { ICON_SIZE, IndexCard, PageHeader, StatusPill } from '@identlayer/ui'
import { ChevronDown, CircleHelp } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import { Facts } from '@/components/account/parts'
import { formatDate, plural } from '@/i18n/format'
import { getPageContext } from '@/server/context'
import { packsForPlatform } from '@/server/usecases'

export const dynamic = 'force-dynamic'

export default async function AdminPacks() {
  const page = await getPageContext('admin')
  if (page === null) return null
  const packs = await packsForPlatform(page.ctx)
  const t = await getTranslations('admin')
  return (
    <div className="flex flex-col gap-12">
      <PageHeader title={t('packs.title')} subtitle={t('packs.subtitle', plural(packs.length))} />
      <p className="max-w-reading text-body text-ink-2">{t('packs.body')}</p>
      <ul className="grid gap-6 lg:grid-cols-2" data-testid="admin-packs">
        {packs.map((pack) => (
          <li key={pack.id} data-pack={pack.id}>
            <IndexCard tab={t('packs.version', { version: pack.version })} sector={pack.colour} wrapperClassName="flex h-full flex-col" className="flex flex-1 flex-col gap-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-card text-ink">{t(`packs.names.${pack.id.replace('.', '_') as 'ae_real_estate'}`)}</h2>
                <StatusPill size="sm" status={pack.status === 'built' ? 'cleared' : 'hold'} label={pack.status === 'built' ? t('packs.built') : t('packs.notBuilt')} />
              </div>
              <Facts
                items={[
                  [t('packs.rules'), plural(pack.rules).n],
                  [t('packs.unconfirmed'), plural(pack.unconfirmedRules.length).n],
                  [t('packs.gaps'), plural(pack.gaps.length).n],
                  [t('packs.organisations'), plural(pack.organisations).n],
                  [t('packs.effectiveLabel'), pack.effectiveDate === null ? t('packs.noDate') : formatDate(pack.effectiveDate)],
                ]}
              />
              <div className="flex flex-col gap-2">
                <h3 className="text-label text-ink">{t('packs.unconfirmedTitle')}</h3>
                {pack.unconfirmedRules.length === 0 ? (
                  <p className="text-caption text-ink-2">{t('packs.allConfirmed')}</p>
                ) : (
                  <ul className="flex flex-col gap-1">
                    {pack.unconfirmedRules.map((rule) => (
                      <li key={rule.id} className="flex items-start gap-2 text-caption text-ink-2">
                        <CircleHelp aria-hidden size={ICON_SIZE.inline} strokeWidth={1.75} className="shrink-0" />
                        <span>
                          <span className="font-mono">{rule.id}</span>
                          {rule.openQuestion !== null ? `. ${t('packs.openQuestion', { number: String(rule.openQuestion) })}` : ''}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div className="flex flex-col gap-2">
                <h3 className="text-label text-ink">{t('packs.gapsTitle')}</h3>
                {pack.gaps.length === 0 ? (
                  <p className="text-caption text-ink-2">{t('packs.noGaps')}</p>
                ) : (
                  <details className="group" data-testid="pack-gaps">
                    <summary className="flex w-fit cursor-pointer list-none items-center gap-2 rounded-control text-label text-cobalt-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt-500 [&::-webkit-details-marker]:hidden">
                      <ChevronDown aria-hidden size={ICON_SIZE.inline} strokeWidth={1.75} className="shrink-0 transition-transform group-open:rotate-180 motion-reduce:transition-none" />
                      {t('packs.gapsShow', plural(pack.gaps.length))}
                    </summary>
                    <ul className="mt-3 flex flex-col gap-2">
                      {pack.gaps.map((gap) => (
                        <li key={`${gap.openQuestion}-${gap.text}`} className="flex items-start gap-2 text-caption text-ink-2">
                          <CircleHelp aria-hidden size={ICON_SIZE.inline} strokeWidth={1.75} className="shrink-0" />
                          <span>
                            {gap.text} {t('packs.openQuestion', { number: String(gap.openQuestion) })}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </div>
            </IndexCard>
          </li>
        ))}
      </ul>
    </div>
  )
}
