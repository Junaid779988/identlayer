import { EmptyState, FilesIllustration, IndexCard, PageHeader, StatusPill, SummaryCard, type Status } from '@identlayer/ui'
import { getTranslations } from 'next-intl/server'
import { formatAmount, formatDate, plural } from '@/i18n/format'
import { getPageContext } from '@/server/context'
import { dealsForAgent, type AgentDealStatus } from '@/server/usecases'

const PILL: Record<AgentDealStatus, Status> = { with_compliance: 'progress', cleared: 'cleared', declined: 'declined' }

export default async function WorkspaceHome() {
  const page = await getPageContext('workspace')
  if (page === null) return null
  const deals = await dealsForAgent(page.ctx)
  const t = await getTranslations('workspace')
  const c = await getTranslations('common')
  const open = deals.filter((deal) => deal.status === 'with_compliance').length
  const count = (status: AgentDealStatus) => plural(deals.filter((deal) => deal.status === status).length).n

  return (
    <div className="flex flex-col gap-8">
      <PageHeader title={t('home.greeting', { name: page.user.displayName })} subtitle={t('home.subtitle', plural(open))} />
      {/* 6 + 3 + 3 of twelve columns: summary rows are never identical tiles (brief 6.5). */}
      <div className="grid gap-6 md:grid-cols-12">
        <SummaryCard className="md:col-span-6" tone="cobalt" label={t('home.summary.with_compliance')} figure={count('with_compliance')} />
        <SummaryCard className="md:col-span-3" tone="cleared" label={t('home.summary.cleared')} figure={count('cleared')} />
        <SummaryCard className="md:col-span-3" tone="declined" label={t('home.summary.declined')} figure={count('declined')} />
      </div>
      <section className="flex flex-col gap-4" aria-labelledby="deals-title">
        <h2 id="deals-title" className="text-card text-ink">
          {t('home.dealsTitle')}
        </h2>
        {deals.length === 0 ? (
          <EmptyState illustration={<FilesIllustration />} message={t('home.empty')} />
        ) : (
          <ul className="grid gap-6 md:grid-cols-2" data-testid="deals">
            {deals.map((deal) => {
              const done = deal.parties.reduce((sum, party) => sum + party.stepsDone, 0)
              const total = deal.parties.reduce((sum, party) => sum + party.stepsTotal, 0)
              const amount = formatAmount(deal.priceAed)
              return (
                <li key={deal.dealId}>
                  <IndexCard tab={t('home.tab')} sector="lagoon" className="flex flex-col gap-3">
                    <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                      <h3 className="min-w-0 text-card text-ink">
                        {deal.community !== null && deal.unit !== null ? c('deal.title', { community: deal.community, unit: deal.unit }) : c('deal.untitled')}
                      </h3>
                      <StatusPill className="shrink-0 self-start" status={PILL[deal.status]} label={c(`status.${deal.status}`)} size="sm" />
                    </div>
                    <p className="text-body text-ink-2">{deal.parties.map((party) => party.displayName).join(', ') || t('home.parties', plural(0))}</p>
                    <dl className="flex flex-wrap gap-x-6 gap-y-1 text-caption text-ink-2">
                      <div className="flex gap-1">
                        <dt>{t('home.price')}:</dt>
                        <dd className="tabular-nums">{amount === null ? c('money.notSet') : c('money.aed', { amount })}</dd>
                      </div>
                      <div>{t('home.started', { date: formatDate(deal.createdAt) })}</div>
                      {total > 0 ? <div className="tabular-nums">{t('home.progress', { done: plural(done).n, total: plural(total).n })}</div> : null}
                    </dl>
                  </IndexCard>
                </li>
              )
            })}
          </ul>
        )}
      </section>
    </div>
  )
}
