import { dubaiDate } from '@identlayer/core'
import { FileSpine, IndexCard, PageHeader, RowCard, SummaryCard } from '@identlayer/ui'
import { getTranslations } from 'next-intl/server'
import { notFound } from 'next/navigation'
import NextLink from 'next/link'
import { formatDate } from '@/i18n/format'
import { getPageContext } from '@/server/context'
import { DEALER_PAYMENT_METHODS, dealerSaleForSales, linksWaitForOfficer, newLinkExpiresAt } from '@/server/usecases'
import { OfficerNeededNote } from '@/components/workspace/OfficerNeededNote'
import { OfficerForm } from '@/components/console/OfficerForm'
import { customerHref, dealerTimelineEntries, load, money, type DealerT, NotAvailable, SaleStatusPill } from '@/components/dealer/parts'
import { SendLinkPanel, type SendLinkWords } from '@/components/workspace/SendLinkPanel'
import { BackLink, Facts, FormDisclosure, formErrors, linkLine, PartyRing, ReadOnlyNote, Section, StagePill, type WorkspaceT } from '@/components/workspace/parts'
import { addPaymentAction, sendLinkAction } from '@/app/dealer/(sales)/actions'
import { RecordSuspense } from '@/components/shell/RecordSuspense'
import { recordId } from '@/components/shell/record'

function linkWords(t: DealerT, w: WorkspaceT): SendLinkWords {
  return {
    email: w('link.email'),
    emailHint: t('sales.linkEmailHint'),
    emailRequired: w('link.emailRequired'),
    emailInvalid: w('link.emailInvalid'),
    send: w('link.send'),
    sending: w('link.sending'),
    sent: w('link.sent'),
    create: w('link.create'),
    creating: w('link.creating'),
    created: w('link.created'),
    copy: w('link.copy'),
    copied: w('link.copied'),
    copyFailed: w('link.copyFailed'),
    ready: w('link.ready'),
    readyHint: w('link.readyHint'),
    readyUntil: w.raw('link.readyUntil') as string,
    errors: formErrors(w),
  }
}

/**
 * One sale as sales staff see it: the customer's own steps and link, the
 * payments and the record. It reads only the agent views, which carry nothing
 * a check found, so a sale at any amount reads the same.
 */
export default async function DealerSalePage({ params }: { params: Promise<{ id: string }> }) {
  const page = await getPageContext('workspace')
  if (page === null) return null
  const { id } = await params
  const loaded = await load(() => dealerSaleForSales(page.ctx, { saleId: recordId(id) }))
  if (loaded.kind === 'not_found') notFound()
  /* When a link sent now stops working, under the organisation's chosen lifetime, as a Dubai date (address pass). */
  const linkUntil = await newLinkExpiresAt(page.ctx)

  return (
    <RecordSuspense>
      {async () => {
        const t = await getTranslations('dealer')
        const w = await getTranslations('workspace')
        const c = await getTranslations('common')
        if (loaded.kind === 'not_configured') return <NotAvailable t={t} />
        const { sale, file } = loaded.data
        const customer = file.deal.parties[0] ?? null
        const paid = file.payments.reduce((total, payment) => total + payment.amountAed, 0)
        /* Question 265, leftovers pass: whoever may send the customer's link reads first why it would stall while nobody may decide, as on the brokerage deal page. */
        const officerWait = file.canWrite ? await linksWaitForOfficer(page.ctx) : ({ waiting: false } as const)

        return (
          <div className="flex flex-col gap-16" data-testid="dealer-sale">
            <div className="flex flex-col gap-4">
              <BackLink href="/dealer">{t('sales.sale.back')}</BackLink>
              <PageHeader
                title={sale.goods}
                subtitle={t('sales.sale.subtitle', { customer: customer?.displayName ?? t('sales.home.noCustomer'), amount: money(c, paid) })}
                action={<SaleStatusPill t={t} status={sale.status} size="md" />}
              />
            </div>
            {!file.canWrite ? <ReadOnlyNote>{t('sales.new.readOnly')}</ReadOnlyNote> : null}

            <div className="grid gap-16 lg:grid-cols-12 lg:gap-6">
              <div className="flex min-w-0 flex-col gap-16 lg:col-span-8">
                <SummaryCard tone="cobalt" label={t('sales.sale.nextTitle')} data-testid="sale-next">
                  <p className="text-card">{t(`sales.next.${file.deal.next}`)}</p>
                </SummaryCard>

                <Section id="customer" title={t('sales.sale.customerTitle')} description={t('sales.sale.customerDescription')}>
                  <OfficerNeededNote t={w} state={officerWait} who="sale" />
                  {customer === null ? (
                    <p className="text-body text-ink-2">{t('sales.sale.customerEmpty')}</p>
                  ) : (
                    <IndexCard tab={t(`kind.${customer.kind}`)} sector="saffron" className="flex flex-col gap-6" data-testid="sale-customer">
                      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                        <h3 className="text-card text-ink">
                          <NextLink href={customerHref(customer.partyId)} className="rounded-control underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt-500">
                            {customer.displayName}
                          </NextLink>
                        </h3>
                        <StagePill t={w} stage={customer.stage} />
                      </div>
                      <p className="max-w-reading text-body text-ink-2">{w(`stageHint.${customer.stage}`)}</p>
                      <PartyRing t={w} party={customer} showList />
                      {linkLine(w, customer.link) !== null ? <p className="text-label font-normal text-ink-2">{linkLine(w, customer.link)}</p> : null}
                      {file.canWrite && customer.stage !== 'with_compliance' ? (
                        <div className="border-t border-line pt-6">
                          <SendLinkPanel
                            words={linkWords(t, w)}
                            action={sendLinkAction.bind(null, sale.saleId, customer.partyId)}
                            testId="send-link"
                            title={w(customer.stage === 'needs_link' ? 'link.title' : 'link.resendTitle')}
                            description={w('link.description', { date: formatDate(linkUntil) })}
                            folded={customer.stage !== 'needs_link' && customer.stage !== 'link_expired'}
                          />
                        </div>
                      ) : null}
                    </IndexCard>
                  )}
                </Section>

                <Section id="payments" title={t('sales.sale.paymentsTitle')}>
                  {file.payments.length === 0 ? (
                    <p className="text-body text-ink-2">{t('sales.sale.paymentsEmpty')}</p>
                  ) : (
                    <ul className="flex flex-col gap-6" data-testid="payments">
                      {file.payments.map((payment) => (
                        <li key={payment.id}>
                          <RowCard className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
                            <span className="flex flex-col gap-1">
                              <span className="text-body font-medium text-ink">{t(`method.${payment.method === 'mortgage' ? 'other' : payment.method}`)}</span>
                              <span className="text-label font-normal text-ink-2">
                                {payment.paidOn !== null ? w('deal.paidOn', { date: formatDate(payment.paidOn) }) : w('deal.recordedOn', { date: formatDate(payment.recordedAt) })}
                              </span>
                            </span>
                            <span className="font-mono text-body text-ink tabular-nums">{money(c, payment.amountAed)}</span>
                          </RowCard>
                        </li>
                      ))}
                    </ul>
                  )}
                  {file.canWrite ? (
                    <FormDisclosure label={t('sales.sale.addPayment')}>
                      <OfficerForm
                        testId="add-payment"
                        action={addPaymentAction.bind(null, sale.saleId)}
                        fields={[
                          { kind: 'radio', name: 'method', label: t('sales.new.method'), defaultValue: 'cash', options: DEALER_PAYMENT_METHODS.map((method) => ({ value: method, label: t(`method.${method}`) })) },
                          { kind: 'text', name: 'amountAed', label: t('sales.new.amount'), required: t('sales.new.amountRequired'), mono: true, maxLength: 24 },
                          { kind: 'date', name: 'paidOn', label: t('sales.new.paidOn'), max: dubaiDate(page.ctx.now) },
                          { kind: 'checkboxes', name: 'thirdPartyPayer', label: t('sales.new.thirdParty'), options: [{ value: 'yes', label: t('sales.new.thirdParty') }] },
                        ]}
                        submit={t('sales.sale.addPayment')}
                        submitting={t('sales.sale.paymentSubmitting')}
                        done={t('sales.sale.paymentDone')}
                        errors={formErrors(w)}
                      />
                    </FormDisclosure>
                  ) : null}
                </Section>

                <Section id="facts" title={t('sales.sale.factsTitle')}>
                  <Facts
                    items={[
                      [t('sales.sale.facts.goods'), sale.goods],
                      [t('sales.sale.facts.reference'), sale.reference !== null ? <span className="font-mono">{sale.reference}</span> : t('sales.sale.noReference')],
                      [t('sales.sale.facts.recorded'), formatDate(sale.createdAt)],
                    ]}
                  />
                </Section>
              </div>
              <aside className="min-w-0 lg:col-span-4" aria-labelledby="sale-timeline-title">
                <div className="flex flex-col gap-4 lg:sticky lg:top-8">
                  <h2 id="sale-timeline-title" className="text-card text-ink">
                    {t('sales.sale.timelineTitle')}
                  </h2>
                  <FileSpine entries={dealerTimelineEntries(t, w, file.timeline)} label={t('sales.sale.timelineTitle')} expandHashLabel={w('deal.expandHash')} collapseHashLabel={w('deal.collapseHash')} empty={w('deal.timelineEmpty')} />
                </div>
              </aside>
            </div>
          </div>
        )
      }}
    </RecordSuspense>
  )
}
