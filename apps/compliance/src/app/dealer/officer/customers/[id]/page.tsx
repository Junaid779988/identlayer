import { IndexCard, PageHeader } from '@identlayer/ui'
import { getTranslations } from 'next-intl/server'
import { notFound } from 'next/navigation'
import NextLink from 'next/link'
import { formatNumber } from '@/i18n/format'
import { getPageContext } from '@/server/context'
import { dealerCustomerForOfficer } from '@/server/usecases'
import { BackLink, countryName, Facts, RecordSpine, Section, SourceCite } from '@/components/console/parts'
import { AssessForm, dealerEvidenceTargets, DecisionForm, DecisionList, flagTextFor, MatchState, RiskPanel } from '@/components/dealer/officer'
import { FormDisclosure } from '@/components/workspace/parts'
import { dealerFormErrors, IdentityPill, load, NotAvailable, officerCustomerHref, officerSaleHref, SaleStatusPill } from '@/components/dealer/parts'
import { assessAction, decideAction } from '@/app/dealer/officer/actions'
import { RecordSuspense } from '@/components/shell/RecordSuspense'
import { recordId } from '@/components/shell/record'

/** One customer as the officer sees them: identity, owners, what is missing with its source, screening, risk from the pack's own red flags, and the decision. */
export default async function DealerOfficerCustomerPage({ params }: { params: Promise<{ id: string }> }) {
  const page = await getPageContext('console')
  if (page === null) return null
  const { id } = await params
  const customerId = recordId(id)
  const loaded = await load(() => dealerCustomerForOfficer(page.ctx, { customerId }))
  if (loaded.kind === 'not_found') notFound()

  return (
    <RecordSuspense>
      {async () => {
        const t = await getTranslations('dealer')
        const k = await getTranslations('console')
        if (loaded.kind === 'not_configured') return <NotAvailable t={t} />
        const view = loaded.data
        const path = officerCustomerHref(customerId)
        const errors = dealerFormErrors(k)

        return (
          <div className="flex flex-col gap-12" data-testid="dealer-officer-customer">
            <div className="flex flex-col gap-4">
              <BackLink href="/dealer/officer/customers">{t('officer.customer.back')}</BackLink>
              <PageHeader title={view.customer.name} subtitle={t(`kind.${view.customer.kind}`)} action={<IdentityPill t={t} identity={view.identity} />} />
            </div>
            <div className="grid gap-12 lg:grid-cols-12 lg:gap-6">
              <div className="flex min-w-0 flex-col gap-16 lg:col-span-8">
                <IndexCard id="identity" tab={t('officer.customer.identityTitle')} sector="saffron" className="flex scroll-mt-24 flex-col gap-4">
                  <Facts
                    items={[
                      [t('sales.new.country'), view.customer.residenceCountry === null ? t('officer.supplier.notGiven') : countryName(view.customer.residenceCountry)],
                      [t('officer.customer.identityTitle'), <IdentityPill key="identity" t={t} identity={view.identity} />],
                    ]}
                  />
                </IndexCard>

                <Section id="owners" title={t('officer.customer.ownersTitle')}>
                  {view.owners.length === 0 ? (
                    <p className="text-body text-ink-2">{t('officer.customer.ownersEmpty')}</p>
                  ) : (
                    <ul className="flex flex-col gap-3">
                      {view.owners.map((owner) => (
                        <li key={owner.partyId} id={`owner-${encodeURIComponent(owner.partyId)}`} className="scroll-mt-24 flex flex-col gap-2 rounded-evidence border border-line bg-canvas p-4 sm:flex-row sm:items-center sm:justify-between">
                          <span className="flex flex-col gap-1">
                            <span className="text-body text-ink">{owner.name}</span>
                            <span className="text-label font-normal text-ink-2">
                              {owner.role}
                              {owner.percent !== null ? `, ${t('officer.customer.percent', { percent: formatNumber(owner.percent) })}` : ''}
                            </span>
                          </span>
                          <IdentityPill t={t} identity={owner.identity} />
                        </li>
                      ))}
                    </ul>
                  )}
                </Section>

                <Section id="missing" title={t('officer.customer.missingTitle')}>
                  {view.missing.length === 0 ? (
                    <p className="text-body text-ink-2">{t('officer.customer.missingEmpty')}</p>
                  ) : (
                    <ul className="flex flex-col gap-3" data-testid="missing">
                      {view.missing.map((item) => (
                        <li key={item.text} className="flex flex-col gap-1 rounded-evidence border border-line bg-canvas p-4">
                          <span className="text-body text-ink">{item.text}</span>
                          <SourceCite t={k} source={item.source} />
                        </li>
                      ))}
                    </ul>
                  )}
                  {view.toAssess.length > 0 ? (
                    <div className="flex flex-col gap-3">
                      <h3 className="text-label text-ink">{t('officer.customer.toAssessTitle')}</h3>
                      <ul className="flex flex-col gap-3">
                        {view.toAssess.map((item) => (
                          <li key={item.text} className="flex flex-col gap-1">
                            <span className="text-body text-ink-2">{item.text}</span>
                            <SourceCite t={k} source={item.source} />
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                </Section>

                <Section id="screening" title={t('officer.customer.matchesTitle')}>
                  {view.matches.length === 0 ? (
                    <p className="text-body text-ink-2">{t('officer.customer.matchesEmpty')}</p>
                  ) : (
                    <ul className="flex flex-col gap-2">
                      {view.matches.map((match) => (
                        <li key={match.listEntryReference} id={`match-${encodeURIComponent(match.listEntryReference)}`} className="scroll-mt-24 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-evidence border border-line bg-canvas p-4">
                          <span className="min-w-0 break-all font-mono text-label text-ink">{match.listEntryReference}</span>
                          <MatchState decided={match.decided} label={match.decided ? t('officer.customer.matchDecided') : t('officer.customer.matchOpen')} />
                        </li>
                      ))}
                    </ul>
                  )}
                </Section>

                <Section id="sales" title={t('officer.customer.salesTitle')}>
                  <ul className="flex flex-col gap-2">
                    {view.sales.map((sale) => (
                      <li key={sale.saleId} className="flex flex-wrap items-center justify-between gap-3">
                        <NextLink href={officerSaleHref(sale.saleId)} className="text-body text-cobalt-700 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt-500">
                          {sale.goods}
                        </NextLink>
                        <SaleStatusPill t={t} status={sale.status} />
                      </li>
                    ))}
                  </ul>
                </Section>

                <Section id="risk" title={t('officer.risk.title')}>
                  <RiskPanel
                    t={t}
                    k={k}
                    risk={view.risk}
                    flagText={flagTextFor(view.riskOptions)}
                    targets={dealerEvidenceTargets({ partyId: view.customer.customerId, answersAnchor: 'identity', ownerIds: view.owners.map((owner) => owner.partyId), matchRefs: view.matches.map((match) => match.listEntryReference), spine: view.spine })}
                  />
                  {view.mayPrepare ? (
                    <FormDisclosure label={t('officer.risk.assessTitle')}>
                      <AssessForm t={t} options={view.riskOptions} action={assessAction.bind(null, customerId, 'customer', path)} errors={errors} customer />
                    </FormDisclosure>
                  ) : null}
                </Section>

                <Section id="decisions" title={t('officer.sale.decisionsTitle')}>
                  <DecisionList t={t} k={k} decisions={view.decisions} empty={t('officer.sale.decisionsEmpty')} />
                  <DecisionForm t={t} may={view.mayDecide} action={decideAction.bind(null, 'party', customerId, path)} errors={errors} title={t('officer.sale.decideTitle')} />
                </Section>
              </div>
              <aside className="min-w-0 lg:col-span-4">
                <div className="flex flex-col gap-4 lg:sticky lg:top-8">
                  <RecordSpine t={k} events={view.spine} />
                </div>
              </aside>
            </div>
          </div>
        )
      }}
    </RecordSuspense>
  )
}
