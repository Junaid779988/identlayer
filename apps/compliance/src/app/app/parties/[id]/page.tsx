import { FileSpine, IndexCard, PageHeader, StatusPill } from '@identlayer/ui'
import { getTranslations } from 'next-intl/server'
import NextLink from 'next/link'
import { notFound } from 'next/navigation'
import { getPageContext } from '@/server/context'
import { partyForAgent } from '@/server/usecases'
import { recordId, recordOrNull } from '@/components/shell/record'
import { RecordSuspense } from '@/components/shell/RecordSuspense'
import { BackLink, dealHref, dealTitle, linkLine, PartyRing, Section, StagePill, timelineEntries, WaitingTag } from '@/components/workspace/parts'

const IDENTITY_PILL = { done: 'cleared', open: 'progress', try_again: 'hold', not_needed: 'progress' } as const

export default async function PartyPage({ params }: { params: Promise<{ id: string }> }) {
  const page = await getPageContext('workspace')
  if (page === null) return null
  const { id } = await params
  const view = await recordOrNull(partyForAgent(page.ctx, { partyId: recordId(id) }))
  if (view === null) notFound()

  return (
    <RecordSuspense>
      {async () => {
        const t = await getTranslations('workspace')
        const c = await getTranslations('common')
        const { party } = view
        const line = linkLine(t, party.link)

        return (
          <div className="flex flex-col gap-16" data-testid="party-page">
            <div className="flex flex-col gap-4">
              <BackLink href="/app/parties">{t('party.back')}</BackLink>
              <PageHeader title={party.displayName} subtitle={t(`kind.${party.kind}`)} action={<StagePill t={t} stage={party.stage} size="md" />} />
            </div>

            <div className="grid gap-16 lg:grid-cols-12 lg:gap-6">
              <div className="flex min-w-0 flex-col gap-16 lg:col-span-8">
                <div className="grid gap-6 md:grid-cols-2">
                  <IndexCard tab={t('party.identityTitle')} sector="lagoon" className="flex h-full flex-col gap-4">
                    <StatusPill status={IDENTITY_PILL[party.steps.identity]} label={t(`party.identity.${party.steps.identity}`)} />
                    <p className="text-body text-ink-2">{t(`stageHint.${party.stage}`)}</p>
                    <WaitingTag t={t} waitingOn={party.waitingOn} className="self-start" />
                  </IndexCard>
                  <IndexCard tab={t('party.stepsTitle')} sector="lagoon" className="h-full">
                    <PartyRing t={t} party={party} size={64} showList />
                  </IndexCard>
                </div>

                <Section id="outstanding" title={t('party.outstandingTitle')}>
                  {view.outstanding.length === 0 ? (
                    <p className="text-body text-ink-2" data-testid="outstanding-empty">
                      {t('party.outstandingEmpty')}
                    </p>
                  ) : (
                    <ul className="flex flex-col gap-6" data-testid="outstanding">
                      {view.outstanding.map((step) => (
                        <li key={step} className="flex items-center justify-between gap-4 rounded-evidence border border-line bg-canvas p-4">
                          <span className="text-body text-ink">{t(`step.${step}`)}</span>
                          <span className="text-label font-normal text-ink-2">{t(`stepState.${party.steps[step]}`)}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </Section>

                <Section id="link" title={t('party.linkTitle')}>
                  <p className="text-body text-ink-2">{line ?? t('party.linkNone')}</p>
                </Section>

                <Section id="deals" title={t('party.dealsTitle')}>
                  <ul className="flex flex-col gap-2">
                    {view.deals.map((deal) => (
                      <li key={deal.dealId}>
                        <NextLink href={dealHref(deal.dealId)} className="text-body text-cobalt-700 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt-500">
                          {t('parties.onDeal', { side: c(`side.${deal.side}`), deal: dealTitle(c, deal) })}
                        </NextLink>
                      </li>
                    ))}
                  </ul>
                </Section>
              </div>
              <aside className="min-w-0 lg:col-span-4" aria-labelledby="party-timeline-title">
                <div className="flex flex-col gap-4 lg:sticky lg:top-8">
                  <h2 id="party-timeline-title" className="text-card text-ink">
                    {t('party.timelineTitle')}
                  </h2>
                  <FileSpine entries={timelineEntries(t, view.timeline)} label={t('party.timelineTitle')} expandHashLabel={t('deal.expandHash')} collapseHashLabel={t('deal.collapseHash')} empty={t('deal.timelineEmpty')} />
                </div>
              </aside>
            </div>
          </div>
        )
      }}
    </RecordSuspense>
  )
}
