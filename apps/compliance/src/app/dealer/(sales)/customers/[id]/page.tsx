import { FileSpine, IndexCard, PageHeader } from '@identlayer/ui'
import { getTranslations } from 'next-intl/server'
import { notFound } from 'next/navigation'
import NextLink from 'next/link'
import { getPageContext } from '@/server/context'
import { dealerCustomerForSales } from '@/server/usecases'
import { dealerTimelineEntries, load, NotAvailable, saleHref } from '@/components/dealer/parts'
import { BackLink, linkLine, PartyRing, Section, StagePill } from '@/components/workspace/parts'
import { RecordSuspense } from '@/components/shell/RecordSuspense'
import { recordId } from '@/components/shell/record'

export default async function DealerCustomerPage({ params }: { params: Promise<{ id: string }> }) {
  const page = await getPageContext('workspace')
  if (page === null) return null
  const { id } = await params
  const loaded = await load(() => dealerCustomerForSales(page.ctx, { customerId: recordId(id) }))
  if (loaded.kind === 'not_found') notFound()

  return (
    <RecordSuspense>
      {async () => {
        const t = await getTranslations('dealer')
        const w = await getTranslations('workspace')
        if (loaded.kind === 'not_configured') return <NotAvailable t={t} />
        const view = loaded.data
        const { party } = view
        return (
          <div className="flex flex-col gap-16" data-testid="dealer-customer">
            <div className="flex flex-col gap-4">
              <BackLink href="/dealer/customers">{t('sales.customer.back')}</BackLink>
              <PageHeader title={party.displayName} subtitle={t(`kind.${party.kind}`)} action={<StagePill t={w} stage={party.stage} size="md" />} />
            </div>
            <div className="grid gap-16 lg:grid-cols-12 lg:gap-6">
              <div className="flex min-w-0 flex-col gap-16 lg:col-span-8">
                <IndexCard tab={w('party.stepsTitle')} sector="saffron" className="flex flex-col gap-4">
                  <p className="text-body text-ink-2">{w(`stageHint.${party.stage}`)}</p>
                  <PartyRing t={w} party={party} size={64} showList />
                  <p className="text-label font-normal text-ink-2">{linkLine(w, party.link) ?? w('party.linkNone')}</p>
                </IndexCard>
                <Section id="sales" title={t('sales.customer.salesTitle')}>
                  <ul className="flex flex-col gap-2">
                    {view.deals.map((deal) => (
                      <li key={deal.dealId}>
                        <NextLink href={saleHref(deal.dealId)} className="text-body text-cobalt-700 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt-500">
                          {deal.community ?? deal.dealId}
                        </NextLink>
                      </li>
                    ))}
                  </ul>
                </Section>
              </div>
              <aside className="min-w-0 lg:col-span-4" aria-labelledby="customer-timeline-title">
                <div className="flex flex-col gap-4 lg:sticky lg:top-8">
                  <h2 id="customer-timeline-title" className="text-card text-ink">
                    {t('sales.sale.timelineTitle')}
                  </h2>
                  <FileSpine entries={dealerTimelineEntries(t, w, view.timeline)} label={t('sales.sale.timelineTitle')} expandHashLabel={w('deal.expandHash')} collapseHashLabel={w('deal.collapseHash')} empty={w('deal.timelineEmpty')} />
                </div>
              </aside>
            </div>
          </div>
        )
      }}
    </RecordSuspense>
  )
}
