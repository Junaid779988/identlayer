import { IndexCard, PageHeader, StatusPill } from '@identlayer/ui'
import { Info } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import { Facts, Note } from '@/components/account/parts'
import { formatDateTime, plural } from '@/i18n/format'
import { getPageContext } from '@/server/context'
import { listsForPlatform } from '@/server/usecases'

export const dynamic = 'force-dynamic'

const RULE_STATUS = { no_previous: 'progress', passed: 'cleared', refused: 'declined' } as const

export default async function AdminLists() {
  const page = await getPageContext('admin')
  if (page === null) return null
  const view = await listsForPlatform(page.ctx)
  const t = await getTranslations('admin')
  return (
    <div className="flex flex-col gap-12">
      <PageHeader title={t('lists.title')} subtitle={t('lists.subtitle')} />
      <p className="max-w-reading text-body text-ink-2">{t('lists.body', { ratio: String(Math.round(view.minEntryRatio * 100)) })}</p>
      {view.lists.length === 0 ? (
        <p className="rounded-index border border-dashed border-line p-7 text-body text-ink-2">{t('lists.empty')}</p>
      ) : (
        <ul className="flex flex-col gap-6" data-testid="admin-lists">
          {view.lists.map((list) => (
            <li key={list.listId}>
              <IndexCard tab={list.listId} sector="lagoon" className="flex flex-col gap-6">
                {list.demo ? <Note icon={<Info size={20} strokeWidth={1.75} />}>{t('lists.demo')}</Note> : null}
                <Facts
                  items={[
                    [t('lists.source'), list.sourceUrl ?? t('lists.noSource')],
                    [t('lists.fetched'), formatDateTime(list.fetchedAt)],
                    [t('lists.entries'), plural(list.entries).n],
                    [t('lists.version'), <span key="v" className="font-mono break-all">{list.versionHash.slice(0, 16)}</span>],
                  ]}
                />
                <div className="flex flex-col gap-2 border-t border-line pt-4">
                  <p className="text-label text-ink">{t('lists.rule')}</p>
                  <StatusPill size="sm" status={RULE_STATUS[list.ruleState]} label={t(`lists.ruleState.${list.ruleState}`)} />
                </div>
              </IndexCard>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
