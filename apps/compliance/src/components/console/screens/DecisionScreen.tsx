import { ICON_SIZE, Button, CHECKLIST_ORDER, IndexCard, Link, PageHeader, ProgressRing, RiskMeter, RowCard, StatusPill, SummaryCard } from '@identlayer/ui'
import { Ban, FileText, Gavel, Info, TriangleAlert } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import NextLink from 'next/link'
import { OfficerForm } from '@/components/console/OfficerForm'
import { factorAnchor, meterReasons } from '@/components/console/riskEvidence'
import { CountryListLimits, ReassessmentNotice } from '@/components/console/countryList'
import { actorName, formErrors, matchHref, RatingTag, RecordSpine, Section, SourceCite, SubjectStatus, Tag, type ConsoleT } from '@/components/console/parts'
import { formatAmount, formatDate, formatDateTime, plural } from '@/i18n/format'
import { dealForDecision, linksWaitForOfficer, UseCaseError, type DealForDecision } from '@/server/usecases'
import { OfficerNeededNote } from '@/components/workspace/OfficerNeededNote'
import type { ConsoleScope } from '@/components/console/scope'
import { ScreenTop } from './frame'
import { RaiseReportSection } from '@/components/console/RaiseReport'
import { RetentionPanel } from '@/components/console/RetentionPanel'
import { recordId } from '@/components/shell/record'
import { SendLinkPanel } from '@/components/workspace/SendLinkPanel'
import type { ReactNode } from 'react'
import { withMatchReturn } from '@/config/return-paths'
import { sectorNouns, type SectorNouns } from '@/components/console/sectorNouns'

const DECISION_STATUS = { proceed: 'cleared', proceed_after_enhanced_checks: 'cleared', decline: 'declined', exit_relationship: 'declined', hold: 'hold' } as const
const RECOMMENDATION_TONE = { may_proceed: 'cleared', may_proceed_after_enhanced_checks: 'cleared', blocked: 'hold', blocked_for_good: 'declined' } as const

export async function DecisionScreen({ scope, params }: { scope: ConsoleScope; params: { dealId: string } }) {
  let view: DealForDecision
  try {
    view = await dealForDecision(scope.ctx, { dealId: recordId(params.dealId) })
  } catch (error) {
    if (error instanceof UseCaseError && (error.code === 'not_found' || error.code === 'invalid_input')) return null
    throw error
  }
  /* The record is read, and the page has answered 404 if it is not there. The rest renders under the page's skeleton. */
  return async () => {
    const t = await getTranslations('console')
    const c = await getTranslations('common')
    /* Desk pass: a dealer's sale or a provider's engagement, opened on the desk's client console (the console sends their own officers to their sector's page), reads in the sector's nouns. */
    const nouns = await sectorNouns(scope)
    const title = nouns.title(view.deal)
    const price = formatAmount(view.deal.priceAed)
    const amount = price === null ? c('money.notSet') : c('money.aed', { amount: price })
    /* Providers keep no amount on an engagement, and no payments: the card is drawn only when one is on record. */
    const showPayments = nouns.kind !== 'provider' || view.paymentRows.length > 0
    const decided = view.deal.status === 'cleared' || view.deal.status === 'declined'
    const proceedKind = view.rating === 'high' ? 'proceed_after_enhanced_checks' : 'proceed'
    const proceedOpen = view.mayChoose.includes(proceedKind)
    const raise = await RaiseReportSection({ scope, subjectType: 'deal', subjectId: view.deal.dealId, description: nouns.raiseAbout })
    const enhancedChecks = view.partyDetail.reduce((least, party) => (party.rating === 'high' ? Math.min(least, party.enhancedChecks) : least), Number.POSITIVE_INFINITY)
    /*
     * Question 265, leftovers pass: where this surface sends links, the sender
     * reads first why they would stall while nobody may decide for the
     * organisation, as on the brokerage deal page. On the desk the words are
     * the client's (ask the client's owner), and name nobody by sector.
     */
    const w = await getTranslations('workspace')
    const officerNote = scope.actions.sendLink === undefined ? null : (
      <OfficerNeededNote t={w} state={await linksWaitForOfficer(scope.ctx)} who={scope.surface === 'desk' ? 'any' : nouns.kind === 'dealer' ? 'sale' : 'deal'} client={scope.surface === 'desk'} />
    )

    return (
      <div className="flex flex-col gap-16">
        <div className="flex flex-col gap-4">
          <ScreenTop scope={scope} list="decisions" label={t('decisions.back')} />
          <PageHeader
            title={title}
            /* Brief 7.2: "Sale, AED 3,450,000, agent Demo Agent". The agent is the deal's own (dealForDecision `agent`). */
            subtitle={
              /* Outside real estate: the record and, for a dealer, its amount. Who is the "agent" on a sale or an engagement is not settled (256). */
              nouns.kind === 'dealer'
                ? `${nouns.record}, ${amount}`
                : nouns.kind === 'provider'
                  ? nouns.record
                  : view.agent === null
                ? t('decision.subtitleNoAgent', { type: t(`decision.dealType.${view.deal.type}`), price: price === null ? c('money.notSet') : c('money.aed', { amount: price }) })
                : t('decision.subtitle', { type: t(`decision.dealType.${view.deal.type}`), price: price === null ? c('money.notSet') : c('money.aed', { amount: price }), agent: actorName(t, view.agent) })
            }
            action={
              view.canDecide ? (
                /* Brief 7.2: "Record decision" on the trailing side of the header. It takes the officer to the form, which keeps the same name. */
                <Button asChild data-testid="header-record-decision">
                  <a href="#record-decision">
                    <Gavel aria-hidden size={20} strokeWidth={1.75} className="shrink-0" />
                    {t('decision.form.submit')}
                  </a>
                </Button>
              ) : undefined
            }
          />
          <div className="flex flex-wrap items-center gap-3" data-testid="deal-status">
            <SubjectStatus t={t} status={view.deal.status} size="md" />
            <RatingTag t={t} rating={view.rating} />
          </div>
        </div>

        {/* 6 + 3 + 3 of twelve columns (brief 6.5). */}
        <div className="grid gap-6 md:grid-cols-12">
          <SummaryCard
            className="md:col-span-6"
            tone={RECOMMENDATION_TONE[view.recommendation]}
            label={t('decision.recommendationLabel')}
            note={t('decision.recommendationNote')}
            data-testid="recommendation"
            data-recommendation={view.recommendation}
          >
            <p className="text-card">{t(`decisions.recommendation.${view.recommendation}`)}</p>
          </SummaryCard>
          <SummaryCard className="md:col-span-3" tone={view.blockers > 0 ? 'hold' : 'cleared'} label={t('decision.blockersLabel')} figure={plural(view.blockers).n} data-testid="blocker-count" />
          <SummaryCard
            className="md:col-span-3"
            tone="lagoon"
            label={t('decision.enhancedLabel')}
            figure={plural(Number.isFinite(enhancedChecks) ? enhancedChecks : view.partyDetail.reduce((sum, party) => Math.max(sum, party.enhancedChecks), 0)).n}
            data-testid="enhanced-count"
          />
        </div>

        <div className="grid gap-16 lg:grid-cols-12 lg:gap-6">
          <div className="flex min-w-0 flex-col gap-16 lg:col-span-8">
            <Section id="parties" title={t('decision.parties')}>
              {officerNote}
              {view.partyDetail.length === 0 ? (
                <p className="text-body text-ink-2">{t('decisions.noParties')}</p>
              ) : (
                /* Brief 7.2: one index card per party, with its progress ring and risk meter. */
                <ul className="flex flex-col gap-6" data-testid="decision-parties">
                  {view.partyDetail.map((party) => (
                    <li key={party.partyId} data-party={party.partyId}>
                      <PartyCard t={t} nouns={nouns} colour={scope.sector.colour} base={scope.base} dealId={view.deal.dealId} party={party} link={linkPanels(t, scope, view.deal.dealId, party)} />
                    </li>
                  ))}
                </ul>
              )}
            </Section>

            {/* Brief 7.2: the Payments card, one row per payment, the engine's own marker on a payment that calls for a threshold report. */}
 {showPayments ? (
            <Section id="payments" title={t('decision.paymentsCard.title')}>
              <IndexCard sector={scope.sector.colour} className="flex flex-col gap-4" data-testid="decision-payments">
                {view.paymentRows.length === 0 ? (
                  <p className="text-body text-ink-2">{t('decision.paymentsCard.empty')}</p>
                ) : (
                  <ul className="flex flex-col gap-6" aria-label={nouns.paymentsCaption}>
                    {view.paymentRows.map((payment) => (
                      <li key={payment.id} id={`payment-${encodeURIComponent(payment.id)}`} className="scroll-mt-24 rounded-row target:outline-2 target:outline-offset-4 target:outline-cobalt-500" data-testid="decision-payment" data-payment={payment.id} data-reports={payment.reports.join(' ')}>
                        <RowCard className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
                          <span className="flex min-w-0 flex-col gap-1">
                            <span className="text-body font-medium text-ink">{t(`decision.paymentMethods.methods.${payment.method}`)}</span>
                            <span className="text-label font-normal text-ink-2">
                              {payment.paidOn !== null ? t('decision.paymentsCard.paidOn', { date: formatDate(payment.paidOn) }) : t('decision.paymentsCard.recordedOn', { date: formatDate(payment.recordedAt) })}
                            </span>
                          </span>
                          <span className="flex flex-wrap items-center gap-3 sm:justify-end">
                            <span className="font-mono text-body text-ink tabular-nums">{c('money.aed', { amount: formatAmount(payment.amountAed) ?? '0' })}</span>
                            {payment.reports.map((type) => (
                              <Tag key={type} tone="hold" icon={<FileText aria-hidden size={ICON_SIZE.inline} strokeWidth={1.75} className="shrink-0" />} data-testid="payment-report-marker">
                                <span aria-hidden>{type}</span>
                                <span className="sr-only">{t('decision.paymentsCard.calls', { type })}</span>
                              </Tag>
                            ))}
                          </span>
                        </RowCard>
                      </li>
                    ))}
                  </ul>
                )}
                {/* With no payment the empty line above says it once (review of the robustness pass). */}
                {view.paymentRows.length > 0 ? (
                  <p className="text-caption font-normal text-ink-2">
                    {t('decision.payments', plural(view.payments.count))}
                    {view.payments.count > 0 ? ` ${t('decision.paymentTotals', { total: formatAmount(view.payments.totalAed) ?? '0', cash: formatAmount(view.payments.cashAed) ?? '0' })}` : null}
                    {view.paymentRows.some((payment) => payment.reports.length > 0) ? ` ${t('decision.paymentsCard.callsNote')}` : null}
                  </p>
                ) : null}
              </IndexCard>
              {view.paymentMethods !== null ? (
                /* Expected against recorded payment methods, where the pack asks for it (RE-076 in the real estate pack). A prompt to look, never a finding. */
                <div className="flex flex-col gap-2 rounded-row border border-line bg-canvas p-4" data-testid="payment-methods" data-state={view.paymentMethods.state}>
                  <p className="text-label text-ink">{t('decision.paymentMethods.title')}</p>
                  {view.paymentMethods.expected.length > 0 ? (
                    <p className="text-body text-ink-2">{t('decision.paymentMethods.expected', { methods: view.paymentMethods.expected.map((method) => t(`decision.paymentMethods.methods.${method}`)).join(', ') })}</p>
                  ) : null}
                  <p className="flex items-start gap-2 text-body text-ink">
                    {view.paymentMethods.state === 'changed' ? <TriangleAlert aria-hidden size={20} strokeWidth={1.75} className="shrink-0 text-hold-700" /> : null}
                    <span>
                      {view.paymentMethods.state === 'changed'
                        ? t('decision.paymentMethods.changed')
                        : view.paymentMethods.state === 'as_expected'
                          ? t('decision.paymentMethods.asExpected')
                          : view.paymentMethods.state === 'no_payments'
                            ? t('decision.paymentMethods.noPayments')
                            : t('decision.paymentMethods.noExpectation')}
                    </span>
                  </p>
                  {view.paymentMethods.excludesNone ? (
                    /* No cited source limits how many methods may be expected (RE-076, RE-031): a plain note, not a finding (open question 184). */
                    <p className="flex items-start gap-2 text-body text-ink" data-testid="payment-methods-none-excluded">
                      <Info aria-hidden size={20} strokeWidth={1.75} className="shrink-0 text-ink-2" />
                      <span>{t('decision.paymentMethods.noneExcluded')}</span>
                    </p>
                  ) : null}
                  {view.paymentMethods.unexpected.length > 0 ? (
                    <ul className="flex flex-col gap-1" data-testid="unexpected-methods">
                      {view.paymentMethods.unexpected.map((row) => (
                        <li key={row.method} className="text-body text-ink">
                          {t('decision.paymentMethods.unexpectedLine', { method: t(`decision.paymentMethods.methods.${row.method}`), payments: t('decision.paymentMethods.paymentCount', plural(row.payments)), amount: formatAmount(row.amountAed) ?? '0' })}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  <p className="text-caption font-normal text-ink-2">{view.paymentMethods.rule.text}</p>
                  <SourceCite t={t} source={view.paymentMethods.rule.source} />
                </div>
              ) : null}
            </Section>
            ) : null}

            <Section id="blockers" title={t('decision.blockers')} description={view.blockerList.length === 0 ? undefined : t('decision.blockersBody')}>
              {view.blockerList.length === 0 ? (
                <p className="text-body text-ink-2" data-testid="no-blockers">
                  {t('decision.noBlockers')}
                </p>
              ) : (
                <ul className="flex flex-col gap-6" data-testid="blockers">
                  {view.blockerList.map((blocker) => (
                    <li key={`${blocker.ruleId}:${blocker.text}`} className="flex flex-col gap-2 rounded-row border border-line bg-canvas p-4" data-blocker={blocker.kind}>
                      <p className="text-body text-ink">{blocker.text}</p>
                      {blocker.absolute ? (
                        <Tag tone="declined" className="self-start" icon={<Ban aria-hidden size={ICON_SIZE.inline} strokeWidth={1.75} className="shrink-0" />}>
                          {t('decision.absolute')}
                        </Tag>
                      ) : null}
                      <SourceCite t={t} source={blocker.source} />
                    </li>
                  ))}
                </ul>
              )}
            </Section>


            {view.canDecide ? (
              <div id="record-decision" className="scroll-mt-24">
              <OfficerForm
                testId="decision-form"
                action={scope.actions.recordDecision.bind(null, view.deal.dealId)}
                card={{ title: decided ? t('decision.form.titleAgain') : t('decision.form.title'), description: t('decision.form.body') }}
                submit={t('decision.form.submit')}
                submitting={t('decision.form.submitting')}
                done={t('decision.form.done')}
                errors={formErrors(t)}
                fields={[
                  {
                    kind: 'radio',
                    name: 'decision',
                    label: t('decision.form.decision'),
                    required: t('decision.form.decisionRequired'),
                    options: [
                      { value: proceedKind, label: t(`decisions.kind.${proceedKind}`), hint: proceedOpen ? nouns.proceedHint : t('decision.form.hint.proceedBlocked'), disabled: !proceedOpen },
                      { value: 'decline', label: t('decisions.kind.decline'), hint: nouns.declineHint },
                      { value: 'hold', label: t('decisions.kind.hold'), hint: t('decision.form.hint.hold') },
                    ],
                  },
                  { kind: 'textarea', name: 'reason', label: t('decision.form.reason'), hint: t('decision.form.reasonHint'), required: t('decision.form.reasonRequired'), maxLength: 8000 },
                ]}
              />
              </div>
            ) : (
              <p className="max-w-reading text-body text-ink-2">{t('readOnly')}</p>
            )}

            {view.history.length > 0 ? (
              <Section id="history" title={t('decision.history')}>
                <ol className="flex flex-col gap-6" data-testid="decision-history">
                  {view.history.map((row) => (
                    <li key={row.id} className="flex flex-col gap-2 rounded-row border border-line bg-canvas p-4">
                      <div className="flex flex-wrap items-center gap-3">
                        <StatusPill size="sm" status={DECISION_STATUS[row.decision]} label={t(`decisions.kind.${row.decision}`)} />
                        <span className="text-caption font-normal text-ink-2">{t('decisions.by', { name: actorName(t, row.officer), date: formatDateTime(row.at) })}</span>
                      </div>
                      <p className="max-w-reading text-body break-words text-ink">{row.reason}</p>
                    </li>
                  ))}
                </ol>
              </Section>
            ) : null}

            <RetentionPanel scope={scope} subjectType="deal" subjectId={view.deal.dealId} />

            {raise}
          </div>

          {/* Brief 7.2: the file spine is sticky beside the cards on a wide screen, and scrolls on its own when longer than the window. */}
          <aside className="flex min-w-0 flex-col gap-4 lg:sticky lg:top-8 lg:col-span-4 lg:max-h-[calc(100vh-4rem)] lg:self-start lg:overflow-y-auto" aria-labelledby="spine-title" data-testid="decision-spine">
            <h2 id="spine-title" className="text-card text-ink">
              {t('spine.title')}
            </h2>
            <RecordSpine t={t} events={view.events} />
          </aside>
        </div>
      </div>
    )
  }
}

type PartyDetail = DealForDecision['partyDetail'][number]

/** A party or owner may be sent a link while they have only been invited or are still completing their steps: the same gate on both. */
const LINK_OPEN = new Set(['invited', 'in_progress'])

/**
 * The link panels on a party card, where the surface sends links (the
 * console and the desk's client console): one for the party and one for each
 * owner recorded beneath it (brief 7.3, step 3: each owner gets their own
 * link). A panel is open while that person has only been invited, folded
 * behind "Send a new link" once they started, and absent once they sent their
 * steps. The use-case behind the action checks the person again.
 */
function linkPanels(t: ConsoleT, scope: ConsoleScope, dealId: string, party: PartyDetail) {
  const send = scope.actions.sendLink
  const words = scope.linkWords
  if (send === undefined || words === undefined) return null
  const own = LINK_OPEN.has(party.status)
  const owners = party.owners.filter((owner) => LINK_OPEN.has(owner.status))
  if (!own && owners.length === 0) return null
  return (
    <div className="flex flex-col gap-6 border-t border-line pt-6">
      {own ? (
        <SendLinkPanel
          words={words.words}
          action={send.bind(null, dealId, party.partyId)}
          testId="send-link"
          title={party.status === 'invited' ? words.title : words.resendTitle}
          description={words.description}
          folded={party.status !== 'invited'}
        />
      ) : null}
      {owners.length > 0 ? (
        <div className="flex flex-col gap-4" data-testid="owner-links">
          <div className="flex flex-col gap-1">
            <h4 className="text-label text-ink">{t('decision.owners.title')}</h4>
            <p className="text-body text-ink-2">{t('decision.owners.description')}</p>
          </div>
          <ul className="flex flex-col gap-6">
            {owners.map((owner) => (
              <li key={owner.partyId} className="flex flex-col gap-2 rounded-row border border-line p-4" data-owner={owner.partyId}>
                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-body font-medium break-words text-ink">{owner.name}</span>
                  <SubjectStatus t={t} status={owner.status} />
                </div>
                <SendLinkPanel
                  words={words.words}
                  action={send.bind(null, dealId, owner.partyId)}
                  testId="send-owner-link"
                  title={t(owner.status === 'invited' ? 'decision.owners.sendTitle' : 'decision.owners.resendTitle', { name: owner.name })}
                  description={words.description}
                  folded={owner.status !== 'invited'}
                />
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  )
}

/** One party on the deal (brief 7.2): its side as the index tab, its checklist as a progress ring, its latest rating as a risk meter. */
function PartyCard({ t, nouns, colour, base, dealId, party, link }: { t: ConsoleT; nouns: SectorNouns; colour: ConsoleScope['sector']['colour']; base: string; dealId: string; party: PartyDetail; link: ReactNode }) {
  const href = `${base}/parties/${encodeURIComponent(party.partyId)}`
  const needed = CHECKLIST_ORDER.filter((key) => party.checklist[key] !== 'not_needed')
  const done = needed.filter((key) => party.checklist[key] === 'done').length
  const parts = Object.fromEntries(
    CHECKLIST_ORDER.map((key) => [key, { label: `${t(`decision.checklist.${key}`)}: ${t(`decision.checklist.state.${party.checklist[key]}`)}`, done: party.checklist[key] === 'done', notNeeded: party.checklist[key] === 'not_needed' }]),
  ) as Parameters<typeof ProgressRing>[0]['parts']
  return (
     <IndexCard tab={nouns.partyTab(party.side)} sector={colour} className="flex flex-col gap-6" data-testid="decision-party-card">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
        <div className="flex min-w-0 flex-col gap-1">
          <h3 className="text-card break-words text-ink">
            <Link asChild inline>
              <NextLink href={href}>{party.name}</NextLink>
            </Link>
          </h3>
          <p className="text-label font-normal text-ink-2">
            {t('decision.partyMissing', plural(party.missing))}
            {party.rating === 'high' ? ` ${t('decision.partyEnhanced', plural(party.enhancedChecks))}` : ''}
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <SubjectStatus t={t} status={party.status} />
          </div>
        </div>
        <ProgressRing parts={parts} showList center={plural(done).n} summary={t('decision.checklist.summary', { done: plural(done).n, total: plural(needed.length).n })} />
      </div>
      <div className="flex max-w-reading flex-col gap-2 border-t border-line pt-6" data-testid="decision-party-risk">
        {party.rating === null ? (
          <p className="text-body text-ink-2">{t('decision.notRated')}</p>
        ) : (
          <RiskMeter
            level={party.rating}
            labels={{ low: t('risk.level.low'), medium: t('risk.level.medium'), high: t('risk.level.high') }}
            summary={t('risk.summary', { rating: t(`rating.${party.rating}`) })}
            reasonsLabel={t('risk.why')}
            reasons={meterReasons(
              party.riskReasons,
              (factorId) => `${href}#${factorAnchor(factorId)}`,
              {
                /* A payment on this deal is in the Payments card below; one on another deal is on that deal's page. */
                payment: (evidence) => `${evidence.dealId === dealId ? '' : `${base}/decisions/${encodeURIComponent(evidence.dealId)}`}#payment-${encodeURIComponent(evidence.paymentId)}`,
                /* The review returns to this deal's page (config/return-paths.ts, sector pass). */
                screening: (evidence) => withMatchReturn(matchHref(evidence.partyId, evidence.listEntryReference, base), `${base}/decisions/${encodeURIComponent(dealId)}`),
                answer: (evidence) => `${base}/parties/${encodeURIComponent(evidence.partyId)}#identity`,
                ownership: () => `${href}#ownership`,
                report: (evidence) => `${base}/reports/${encodeURIComponent(evidence.reportId)}`,
                /* The party page's file spine holds the party's own events only. */
                event: (evidence) => (evidence.subjectId === party.partyId ? `${href}#evidence-${evidence.hash}` : null),
              },
              t('risk.toFactor'),
            )}
          />
        )}
        {/* Country limits pass: beside a country reason the meter shows, and a rating the list has moved past. */}
        {party.rating !== null && party.countryList !== null ? <CountryListLimits t={t} view={party.countryList} /> : null}
        {party.rating !== null && party.reassessment !== null ? <ReassessmentNotice t={t} reason={party.reassessment} /> : null}
      </div>
      {link}
    </IndexCard>
  )
}
