import { dubaiDate } from '@identlayer/core'
import { FileSpine, IndexCard, PageHeader, RowCard, SummaryCard } from '@identlayer/ui'
import { FileText } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import NextLink from 'next/link'
import { notFound } from 'next/navigation'
import { formatAmount, formatDate, formatDateTime } from '@/i18n/format'
import { getPageContext } from '@/server/context'
import { dealFileForAgent, linksWaitForOfficer, newLinkExpiresAt } from '@/server/usecases'
import { recordId, recordOrNull } from '@/components/shell/record'
import { RecordSuspense } from '@/components/shell/RecordSuspense'
import { OfficerForm } from '@/components/console/OfficerForm'
import { SendLinkPanel, type SendLinkWords } from '@/components/workspace/SendLinkPanel'
import { OfficerNeededNote } from '@/components/workspace/OfficerNeededNote'
import {
  BackLink,
  DealStatusPill,
  Facts,
  FormDisclosure,
  formErrors,
  linkLine,
  PartyRing,
  partyHref,
  ReadOnlyNote,
  Section,
  StagePill,
  timelineEntries,
  WaitingTag,
  waitingAddsToStatus,
  type CommonT,
  type WorkspaceT,
  dealTitle,
} from '@/components/workspace/parts'
import { countryFormFields } from '@/components/workspace/countryFields'
import { addPartyAction, recordPaymentAction, sendLinkAction } from '@/app/app/(main)/deals/actions'

const PAYMENT_METHODS = ['cash', 'bank_transfer', 'cheque', 'virtual_asset'] as const

function linkWords(t: WorkspaceT): SendLinkWords {
  return {
    email: t('link.email'),
    emailHint: t('link.emailHint'),
    emailRequired: t('link.emailRequired'),
    emailInvalid: t('link.emailInvalid'),
    send: t('link.send'),
    sending: t('link.sending'),
    sent: t('link.sent'),
    create: t('link.create'),
    creating: t('link.creating'),
    created: t('link.created'),
    copy: t('link.copy'),
    copied: t('link.copied'),
    copyFailed: t('link.copyFailed'),
    ready: t('link.ready'),
    readyHint: t('link.readyHint'),
    readyUntil: t.raw('link.readyUntil') as string,
    errors: formErrors(t),
  }
}

function money(c: CommonT, value: number | null): string {
  const amount = formatAmount(value)
  return amount === null ? c('money.notSet') : c('money.aed', { amount })
}

export default async function DealPage({ params }: { params: Promise<{ id: string }> }) {
  const page = await getPageContext('workspace')
  if (page === null) return null
  const { id } = await params
  const file = await recordOrNull(dealFileForAgent(page.ctx, { dealId: recordId(id) }))
  if (file === null) notFound()
  /* Question 265: whoever may send links reads first why links would stall while no officer is named. */
  const officerWait = file.canWrite ? await linksWaitForOfficer(page.ctx) : ({ waiting: false } as const)
  /* When a link sent now stops working, under the lifetime the organisation chose (1, 2, 3, 7 or 14 days), as a Dubai date (address pass). */
  const linkUntil = file.canWrite ? formatDate(await newLinkExpiresAt(page.ctx)) : ''

  return (
    <RecordSuspense>
      {async () => {
        const t = await getTranslations('workspace')
        const c = await getTranslations('common')
        const { deal } = file
        const errors = formErrors(t)

        return (
          <div className="flex flex-col gap-16" data-testid="deal-page">
            <div className="flex flex-col gap-4">
              <BackLink href="/app/deals">{t('deal.back')}</BackLink>
              <PageHeader
                title={dealTitle(c, deal)}
                subtitle={t('deal.subtitle', { type: t(`deal.type.${deal.type}`), price: money(c, deal.priceAed) })}
                action={<DealStatusPill c={c} status={deal.status} size="md" />}
              />
            </div>
            {!file.canWrite ? <ReadOnlyNote>{t('deal.readOnly')}</ReadOnlyNote> : null}

            <div className="grid gap-16 lg:grid-cols-12 lg:gap-6">
              <div className="flex min-w-0 flex-col gap-16 lg:col-span-8">
                <SummaryCard tone="cobalt" label={t('deal.nextTitle')} data-testid="deal-next">
                  <div className="flex flex-col gap-3">
                    <p className="text-card">{t(`next.${deal.next}`)}</p>
                    {waitingAddsToStatus(deal.waitingOn) ? <WaitingTag t={t} waitingOn={deal.waitingOn} className="self-start" /> : null}
                  </div>
                </SummaryCard>

                <Section id="parties" title={t('deal.partiesTitle')} description={t('deal.partiesDescription')}>
                  <OfficerNeededNote t={t} state={officerWait} />
                  {deal.parties.length === 0 ? (
                    <p className="max-w-reading text-body text-ink-2" data-testid="parties-empty">
                      {t('deal.partiesEmpty')}
                    </p>
                  ) : (
                    <ul className="flex flex-col gap-6" data-testid="deal-parties">
                      {deal.parties.map((party) => {
                        const line = linkLine(t, party.link)
                        const offerLink = file.canWrite && party.stage !== 'with_compliance'
                        return (
                          <li key={party.partyId} className="min-w-0" data-testid="deal-party" data-party={party.displayName}>
                            <IndexCard tab={c(`side.${party.side}`)} sector="lagoon" className="flex flex-col gap-6">
                              <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                                <div className="flex min-w-0 flex-col gap-2">
                                  <h3 className="text-card text-ink">
                                    <NextLink href={partyHref(party.partyId)} className="rounded-[2px] underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt-500">
                                      {party.displayName}
                                    </NextLink>
                                  </h3>
                                  <p className="text-label font-normal text-ink-2">{t(`kind.${party.kind}`)}</p>
                                </div>
                                <StagePill t={t} stage={party.stage} />
                              </div>
                              <p className="max-w-reading text-body text-ink-2">{t(`stageHint.${party.stage}`)}</p>
                              <PartyRing t={t} party={party} showList />
                              {line !== null ? <p className="text-label font-normal text-ink-2">{line}</p> : null}
                              {offerLink ? (
                                <div className="border-t border-line pt-6">
                                  <SendLinkPanel
                                    words={linkWords(t)}
                                    action={sendLinkAction.bind(null, deal.dealId, party.partyId)}
                                    testId="send-link"
                                    title={t(party.stage === 'needs_link' ? 'link.title' : 'link.resendTitle')}
                                    description={t('link.description', { date: linkUntil })}
                                    folded={party.stage !== 'needs_link' && party.stage !== 'link_expired'}
                                  />
                                </div>
                              ) : null}
                            </IndexCard>
                          </li>
                        )
                      })}
                    </ul>
                  )}
                  {file.canWrite ? (
                    <FormDisclosure label={t('deal.addPartyTitle')} description={t('deal.addPartyDescription')}>
                      <OfficerForm
                        testId="add-party"
                        action={addPartyAction.bind(null, deal.dealId)}
                        fields={[
                          { kind: 'radio', name: 'side', label: t('addParty.side'), defaultValue: deal.parties.some((party) => party.side === 'buyer') ? 'seller' : 'buyer', options: [{ value: 'buyer', label: c('side.buyer') }, { value: 'seller', label: c('side.seller') }] },
                          { kind: 'radio', name: 'kind', label: t('addParty.kind'), defaultValue: 'individual', options: [{ value: 'individual', label: t('kind.individual') }, { value: 'company', label: t('kind.company') }, { value: 'legal_arrangement', label: t('kind.legal_arrangement') }] },
                          { kind: 'text', name: 'displayName', label: t('addParty.name'), hint: t('addParty.nameHint'), required: t('addParty.nameRequired'), maxLength: 200 },
                          /* Countries pass: residence for every kind, nationality for a person (brief 13; question 377 for a company's registration). */
                          ...countryFormFields((key) => c(`country.${key}`), { kindField: 'kind' }),
                        ]}
                        submit={t('deal.addParty')}
                        submitting={t('deal.addingParty')}
                        done={t('deal.partyAdded')}
                        errors={errors}
                      />
                    </FormDisclosure>
                  ) : null}
                </Section>

                <Section id="payments" title={t('deal.paymentsTitle')} description={t('deal.paymentsDescription')}>
                  {/* The methods named when the deal started (brief 8), written once. Never the officer's comparison with the payments. */}
                  <p className="max-w-reading text-body text-ink-2" data-testid="expected-methods">
                    {file.expectedPaymentMethods.length > 0
                      ? t('deal.expectedMethods', { methods: file.expectedPaymentMethods.map((method) => t(`dealNew.method.${method}`)).join(', ') })
                      : t('deal.expectedMethodsNone')}
                  </p>
                  {file.payments.length === 0 ? (
                    <p className="text-body text-ink-2" data-testid="payments-empty">
                      {t('deal.paymentsEmpty')}
                    </p>
                  ) : (
                    <ul className="flex flex-col gap-6" data-testid="payments">
                      {file.payments.map((payment) => (
                        <li key={payment.id}>
                          <RowCard className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
                            <span className="flex flex-col gap-1">
                              <span className="text-body font-medium text-ink">{t(`payment.methods.${payment.method}`)}</span>
                              <span className="text-label font-normal text-ink-2">
                                {payment.paidOn !== null ? t('deal.paidOn', { date: formatDate(payment.paidOn) }) : t('deal.recordedOn', { date: formatDate(payment.recordedAt) })}
                              </span>
                            </span>
                            <span className="font-mono text-body text-ink tabular-nums">{money(c, payment.amountAed)}</span>
                          </RowCard>
                        </li>
                      ))}
                    </ul>
                  )}
                  {file.canWrite ? (
                    <FormDisclosure label={t('payment.title')}>
                      <OfficerForm
                        testId="record-payment"
                        action={recordPaymentAction.bind(null, deal.dealId)}
                        fields={[
                          { kind: 'radio', name: 'method', label: t('payment.method'), defaultValue: 'bank_transfer', options: PAYMENT_METHODS.map((method) => ({ value: method, label: t(`payment.methods.${method}`) })) },
                          { kind: 'text', name: 'amountAed', label: t('payment.amount'), hint: t('payment.amountHint'), required: t('payment.amountRequired'), mono: true, maxLength: 24 },
                          { kind: 'date', name: 'paidOn', label: t('payment.paidOn'), max: dubaiDate(page.ctx.now) },
                          ...(deal.parties.length > 0
                            ? [{ kind: 'select' as const, name: 'payerPartyId', label: t('payment.payer'), placeholder: t('payment.payerPlaceholder'), optionalLabel: t('dealNew.optional'), options: deal.parties.map((party) => ({ value: party.partyId, label: party.displayName })) }]
                            : []),
                        ]}
                        submit={t('payment.submit')}
                        submitting={t('payment.submitting')}
                        done={t('payment.done')}
                        errors={errors}
                      />
                    </FormDisclosure>
                  ) : null}
                </Section>

                <Section id="documents" title={t('deal.documentsTitle')} description={t('deal.documentsDescription')}>
                  {file.documents.length === 0 ? (
                    <p className="max-w-reading text-body text-ink-2" data-testid="documents-empty">
                      {t('deal.documentsEmpty')}
                    </p>
                  ) : (
                    <ul className="flex flex-col gap-6" data-testid="documents">
                      {file.documents.map((document) => (
                        <li key={document.id} className="flex items-start gap-3 rounded-evidence border border-line bg-canvas p-4">
                          <FileText aria-hidden size={20} strokeWidth={1.75} className="mt-1 shrink-0 text-ink-2" />
                          <span className="flex min-w-0 flex-col gap-1">
                            <span className="text-body text-ink">{t('deal.documentFrom', { name: document.partyName })}</span>
                            <span className="text-label font-normal text-ink-2">{formatDateTime(document.receivedAt)}</span>
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </Section>

                <Section id="property" title={t('deal.factsTitle')}>
                  <Facts
                    items={[
                      [t('deal.facts.emirate'), deal.emirate ?? t('deal.facts.notGiven')],
                      [t('deal.facts.reference'), deal.reference !== null ? <span className="font-mono">{deal.reference}</span> : t('deal.facts.notGiven')],
                      [t('deal.facts.tenure'), t(`deal.tenure.${deal.tenure}`)],
                    ]}
                  />
                </Section>
              </div>

              <aside className="min-w-0 lg:col-span-4" aria-labelledby="timeline-title">
                <div className="flex flex-col gap-4 lg:sticky lg:top-8">
                  <h2 id="timeline-title" className="text-card text-ink">
                    {t('deal.timelineTitle')}
                  </h2>
                  <FileSpine
                    entries={timelineEntries(t, file.timeline)}
                    label={t('deal.timelineTitle')}
                    expandHashLabel={t('deal.expandHash')}
                    collapseHashLabel={t('deal.collapseHash')}
                    empty={t('deal.timelineEmpty')}
                  />
                </div>
              </aside>
            </div>
          </div>
        )
      }}
    </RecordSuspense>
  )
}
