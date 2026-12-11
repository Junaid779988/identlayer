import { Button, EmptyState, FilesIllustration, IndexCard, PageHeader, RowCard, SummaryCard } from '@identlayer/ui'
import { ArrowRight, Plus } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import NextLink from 'next/link'
import { formatAmount, formatDate, plural } from '@/i18n/format'
import { getPageContext } from '@/server/context'
import { dealListForAgent } from '@/server/usecases'
import { dealHref, dealTitle, DealStatusPill, PartyRing, ReadOnlyNote, Section, WaitingTag, waitingAddsToStatus } from '@/components/workspace/parts'

/** How many deals the home page shows before "See all deals". */
const HOME_DEALS = 6

export default async function WorkspaceHome() {
  const page = await getPageContext('workspace')
  if (page === null) return null
  const list = await dealListForAgent(page.ctx)
  const t = await getTranslations('workspace')
  const c = await getTranslations('common')
  const open = list.deals.filter((deal) => deal.status === 'with_compliance').length
  const mine = list.deals.filter((deal) => deal.waitingOn === 'you')
  const newDeal = list.canWrite ? (
    <Button asChild icon={<Plus aria-hidden size={20} strokeWidth={1.75} />}>
      <NextLink href="/app/deals/new">{t('home.newDeal')}</NextLink>
    </Button>
  ) : undefined

  return (
    <div className="flex flex-col gap-16">
      <PageHeader title={t('home.greeting', { name: page.user.displayName })} subtitle={t('home.subtitle', plural(open))} action={newDeal} />
      {!list.canWrite ? <ReadOnlyNote>{t('home.viewerNote')}</ReadOnlyNote> : null}

      {list.total === 0 ? (
        <EmptyState illustration={<FilesIllustration />} message={t('home.empty')} action={newDeal} />
      ) : (
        <>
          {/* 6 + 3 + 3 of twelve columns: summary rows are never identical tiles (brief 6.5). */}
          <div className="grid gap-6 md:grid-cols-12">
            <SummaryCard className="md:col-span-6" tone="cobalt" label={t('home.summary.you')} figure={plural(list.counts.you).n} data-testid="summary-you" />
            <SummaryCard className="md:col-span-3" tone="lagoon" label={t('home.summary.with_compliance')} figure={plural(list.counts.compliance).n} data-testid="summary-compliance" />
            <SummaryCard className="md:col-span-3" tone="cleared" label={t('waiting.nobody')} figure={plural(list.counts.finished).n} data-testid="summary-finished" />
          </div>

          <Section id="next" title={t('home.nextTitle')} description={t('home.nextDescription')}>
            {mine.length === 0 ? (
              <p className="max-w-reading text-body text-ink-2" data-testid="next-empty">
                {t('home.nextEmpty')}
              </p>
            ) : (
              <ul className="flex flex-col gap-6" data-testid="next-actions">
                {mine.map((deal) => (
                  <li key={deal.dealId}>
                    <RowCard asChild status="hold" statusLabel={t('waiting.you')}>
                      <NextLink href={dealHref(deal.dealId)} className="flex flex-col gap-1 md:flex-row md:items-center md:justify-between md:gap-6">
                        <span className="flex min-w-0 flex-col gap-1">
                          <span className="text-body font-medium text-ink">{dealTitle(c, deal)}</span>
                          <span className="text-label font-normal text-ink-2">{t(`next.${deal.next}`)}</span>
                        </span>
                        <ArrowRight aria-hidden size={20} strokeWidth={1.75} className="hidden shrink-0 text-ink-3 md:block" />
                      </NextLink>
                    </RowCard>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section
            id="deals"
            title={t('home.dealsTitle')}
            description={t('home.dealsDescription')}
            action={
              <Button asChild variant="quiet" trailingIcon={<ArrowRight aria-hidden size={20} strokeWidth={1.75} />}>
                <NextLink href="/app/deals">{t('home.allDeals')}</NextLink>
              </Button>
            }
          >
            <ul className="grid gap-6 md:grid-cols-2" data-testid="deals">
              {list.deals.slice(0, HOME_DEALS).map((deal) => {
                const amount = formatAmount(deal.priceAed)
                const first = deal.parties[0]
                return (
                  <li key={deal.dealId} className="min-w-0">
                    <IndexCard asChild tab={t('home.tab')} sector="lagoon">
                      <NextLink href={dealHref(deal.dealId)} className="flex flex-col gap-4">
                        <span className="flex flex-col items-start gap-3 md:flex-row md:justify-between">
                          <span className="min-w-0 text-card text-ink">{dealTitle(c, deal)}</span>
                          <DealStatusPill c={c} status={deal.status} />
                        </span>
                        <span className="text-body text-ink-2">{deal.parties.map((party) => party.displayName).join(', ') || t('home.parties', plural(0))}</span>
                        <span className="flex flex-wrap items-center gap-3">
                          {waitingAddsToStatus(deal.waitingOn) ? <WaitingTag t={t} waitingOn={deal.waitingOn} /> : null}
                          <span className="text-label font-normal text-ink-2">{t(`next.${deal.next}`)}</span>
                        </span>
                        <span className="flex flex-wrap items-center justify-between gap-4">
                          <span className="flex flex-wrap gap-x-6 gap-y-1 text-caption text-ink-2">
                            <span className="tabular-nums">{amount === null ? c('money.notSet') : c('money.aed', { amount })}</span>
                            <span>{t('home.started', { date: formatDate(deal.createdAt) })}</span>
                          </span>
                          {first !== undefined && deal.parties.length === 1 ? <PartyRing t={t} party={first} /> : null}
                        </span>
                      </NextLink>
                    </IndexCard>
                  </li>
                )
              })}
            </ul>
          </Section>
        </>
      )}
    </div>
  )
}
