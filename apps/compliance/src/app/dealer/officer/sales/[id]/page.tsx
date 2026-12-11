import { dubaiDate } from '@identlayer/core'
import { ICON_SIZE, IndexCard, PageHeader, RowCard } from '@identlayer/ui'
import { CircleHelp } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import { notFound } from 'next/navigation'
import NextLink from 'next/link'
import { formatDate } from '@/i18n/format'
import { getPageContext } from '@/server/context'
import { dealerSaleForOfficer } from '@/server/usecases'
import { OfficerForm } from '@/components/console/OfficerForm'
import { BackLink, DeadlineBadge, Facts, RatingTag, RecordSpine, Section, SourceCite } from '@/components/console/parts'
import { DecisionForm, DecisionList } from '@/components/dealer/officer'
import { dealerFormErrors, IdentityPill, load, money, NotAvailable, officerCustomerHref, officerSaleHref, ReportStatusPill, SaleStatusPill } from '@/components/dealer/parts'
import { decideAction, flagAction, markFiledAction, markReadyAction } from '@/app/dealer/officer/actions'

import { RecordSuspense } from '@/components/shell/RecordSuspense'
import { recordId } from '@/components/shell/record'

/** One sale as the officer sees it: the dealer reports the pack's rules raised, why, the deadline as the pack gives it, and the decision. */
export default async function DealerOfficerSalePage({ params }: { params: Promise<{ id: string }> }) {
  const page = await getPageContext('console')
  if (page === null) return null
  const { id } = await params
  const saleId = recordId(id)
  const loaded = await load(() => dealerSaleForOfficer(page.ctx, { saleId }))
  if (loaded.kind === 'not_found') notFound()

  return (
    <RecordSuspense>
      {async () => {
        const t = await getTranslations('dealer')
        const k = await getTranslations('console')
        const c = await getTranslations('common')
        if (loaded.kind === 'not_configured') return <NotAvailable t={t} />
        const view = loaded.data
        const path = officerSaleHref(saleId)
        const errors = dealerFormErrors(k)
        const paid = view.payments.reduce((total, payment) => total + payment.amountAed, 0)

        return (
          <div className="flex flex-col gap-16" data-testid="dealer-officer-sale">
            <div className="flex flex-col gap-4">
              <BackLink href="/dealer/officer">{t('officer.sale.back')}</BackLink>
              <PageHeader
                title={view.sale.goods}
                subtitle={t('officer.sale.subtitle', { customer: view.customers.map((item) => item.name).join(', '), amount: money(c, paid) })}
                action={<SaleStatusPill t={t} status={view.sale.status} size="md" />}
              />
            </div>

            <div className="grid gap-16 lg:grid-cols-12 lg:gap-6">
              <div className="flex min-w-0 flex-col gap-16 lg:col-span-8">
                <Section id="reports" title={t('officer.sale.reportsTitle')}>
                  {view.reports.length === 0 ? (
                    <p className="text-body text-ink-2" data-testid="reports-empty">
                      {t('officer.sale.reportsEmpty')}
                    </p>
                  ) : (
                    <ul className="flex flex-col gap-6">
                      {view.reports.map((report) => (
                        <li key={report.reportId} data-testid="officer-report" data-type={report.type} data-status={report.status}>
                          <IndexCard tab={report.type} sector="saffron" className="flex flex-col gap-6">
                            <div className="flex flex-wrap items-start justify-between gap-4">
                              <ReportStatusPill t={t} status={report.status} />
                              <DeadlineBadge t={k} deadline={report.deadline} />
                            </div>
                            <div className="flex flex-col gap-3">
                              <h3 className="text-label text-ink">{t('officer.sale.triggeredBy')}</h3>
                              <ul className="flex flex-col gap-3">
                                {report.triggers.map((trigger) => (
                                  <li key={trigger.triggerId} className="flex flex-col gap-1">
                                    <span className="text-body text-ink">{trigger.explanation}</span>
                                    <SourceCite t={k} source={trigger.source} />
                                  </li>
                                ))}
                              </ul>
                            </div>
                            {report.gaps.length > 0 ? (
                              <div className="flex flex-col gap-2">
                                <h3 className="text-label text-ink">{t('officer.sale.gaps')}</h3>
                                <ul className="flex flex-col gap-2">
                                  {report.gaps.map((gap) => (
                                    <li key={gap.text} className="flex items-start gap-1 text-label font-normal text-ink-2">
                                      <CircleHelp aria-hidden size={ICON_SIZE.inline} strokeWidth={1.75} className="mt-1 shrink-0" />
                                      <span>{gap.openQuestion === null ? gap.text : `${gap.text} ${t('officer.supplier.notConfirmedQuestion', { number: String(gap.openQuestion) })}`}</span>
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            ) : null}
                            {report.status === 'filed' ? (
                              <Facts
                                items={[
                                  [t('officer.sale.goaml'), <span key="ref" className="font-mono">{report.goamlReference}</span>],
                                  [t('officer.sale.markedFiledOn'), report.filedAt === null ? '' : formatDate(report.filedAt)],
                                ]}
                              />
                            ) : view.mayDecide ? (
                              <div className="border-t border-line pt-6">
                                {report.status === 'draft' ? (
                                  <OfficerForm
                                    testId="mark-ready"
                                    intro={<p className="text-body text-ink-2">{t('officer.sale.markReadyHint')}</p>}
                                    action={markReadyAction.bind(null, report.reportId, path)}
                                    fields={[]}
                                    submit={t('officer.sale.markReady')}
                                    submitting={t('officer.sale.markingReady')}
                                    done={t('officer.sale.markedReady')}
                                    errors={errors}
                                    buttonVariant="secondary"
                                  />
                                ) : (
                                  <OfficerForm
                                    testId="mark-filed"
                                    action={markFiledAction.bind(null, report.reportId, path)}
                                    fields={[
                                      { kind: 'text', name: 'goamlReference', label: t('officer.sale.goamlReference'), required: t('officer.sale.goamlReferenceRequired'), mono: true, maxLength: 120 },
                                      { kind: 'date', name: 'filedOn', label: t('officer.sale.filedOn'), required: t('officer.sale.filedOnRequired'), max: dubaiDate(page.ctx.now) },
                                    ]}
                                    submit={t('officer.sale.markFiled')}
                                    submitting={t('officer.sale.markingFiled')}
                                    done={t('officer.sale.markedFiled')}
                                    errors={errors}
                                  />
                                )}
                              </div>
                            ) : null}
                          </IndexCard>
                        </li>
                      ))}
                    </ul>
                  )}
                </Section>

                <Section id="customers" title={t('officer.sale.customersTitle')}>
                  <ul className="flex flex-col gap-6">
                    {view.customers.map((customer) => (
                      <li key={customer.customerId}>
                        <RowCard asChild>
                          <NextLink href={officerCustomerHref(customer.customerId)} className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
                            <span className="flex flex-col gap-1">
                              <span className="text-body font-medium text-ink">{customer.name}</span>
                              <span className="text-label font-normal text-ink-2">{t(`kind.${customer.kind}`)}</span>
                            </span>
                            <span className="flex flex-wrap items-center gap-2">
                              <IdentityPill t={t} identity={customer.identity} />
                              <RatingTag t={k} rating={customer.rating} />
                            </span>
                          </NextLink>
                        </RowCard>
                      </li>
                    ))}
                  </ul>
                </Section>

                <Section id="payments" title={t('officer.sale.paymentsTitle')}>
                  {view.payments.length === 0 ? (
                    <p className="text-body text-ink-2">{t('officer.sale.paymentsEmpty')}</p>
                  ) : (
                    <ul className="flex flex-col gap-6" data-testid="officer-payments">
                      {view.payments.map((payment) => (
                        <li key={payment.paymentId} id={`payment-${encodeURIComponent(payment.paymentId)}`} className="scroll-mt-24 rounded-row target:outline-2 target:outline-offset-4 target:outline-cobalt-500">
                          <RowCard className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
                            <span className="flex flex-col gap-1">
                              <span className="text-body font-medium text-ink">{t(`method.${payment.method as 'cash'}`)}</span>
                              <span className="text-label font-normal text-ink-2">
                                {formatDate(payment.paidOn ?? payment.recordedAt)}
                                {payment.thirdPartyPayer ? `, ${t('officer.sale.thirdParty')}` : ''}
                              </span>
                            </span>
                            <span className="font-mono text-body text-ink tabular-nums">{money(c, payment.amountAed)}</span>
                          </RowCard>
                        </li>
                      ))}
                    </ul>
                  )}
                </Section>

                <Section id="blockers" title={t('officer.sale.blockersTitle')}>
                  {view.blockers.length === 0 ? (
                    <p className="text-body text-ink-2">{t('officer.sale.blockersEmpty')}</p>
                  ) : (
                    <ul className="flex flex-col gap-6" data-testid="blockers">
                      {view.blockers.map((blocker) => (
                        <li key={blocker.text} className="flex flex-col gap-1 rounded-evidence border border-line bg-canvas p-4">
                          <span className="text-body text-ink">{blocker.text}</span>
                          <SourceCite t={k} source={blocker.source} />
                        </li>
                      ))}
                    </ul>
                  )}
                </Section>

                <Section id="decisions" title={t('officer.sale.decisionsTitle')}>
                  <DecisionList t={t} k={k} decisions={view.decisions} empty={t('officer.sale.decisionsEmpty')} />
                  <DecisionForm t={t} may={view.mayDecide} action={decideAction.bind(null, 'deal', saleId, path)} errors={errors} title={t('officer.sale.decideTitle')} />
                </Section>

                {view.mayDecide ? (
                  <Section id="suspicion" title={t('officer.sale.flagTitle')} description={t('officer.sale.flagDescription')}>
                    <OfficerForm
                      testId="flag-suspicion"
                      action={flagAction.bind(null, saleId, path)}
                      fields={[
                        { kind: 'radio', name: 'reportType', label: t('officer.sale.reportType'), defaultValue: 'STR', options: [{ value: 'STR', label: 'STR' }, { value: 'SAR', label: 'SAR' }] },
                        { kind: 'textarea', name: 'reason', label: t('officer.form.reason'), hint: t('officer.form.reasonHint'), required: t('officer.form.reasonRequired'), maxLength: 8000 },
                      ]}
                      submit={t('officer.sale.flagSubmit')}
                      submitting={t('officer.sale.flagSubmitting')}
                      done={t('officer.sale.flagDone')}
                      errors={errors}
                      buttonVariant="secondary"
                    />
                  </Section>
                ) : null}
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
