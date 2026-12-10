import { Link, PageHeader, StatusPill, SummaryCard } from '@identlayer/ui'
import { Ban } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import NextLink from 'next/link'
import { OfficerForm } from '@/components/console/OfficerForm'
import { actorName, dealTitle, formErrors, RatingTag, RecordSpine, Section, SourceCite, SubjectStatus, Tag } from '@/components/console/parts'
import { formatAmount, formatDateTime, plural } from '@/i18n/format'
import { dealForDecision, UseCaseError, type DealForDecision } from '@/server/usecases'
import type { ConsoleScope } from '@/components/console/scope'
import { ScreenTop } from './frame'
import { RaiseReportSection } from '@/components/console/RaiseReport'
import { RetentionPanel } from '@/components/console/RetentionPanel'
import { recordId } from '@/components/shell/record'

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
    const title = dealTitle(t, c, view.deal)
    const price = formatAmount(view.deal.priceAed)
    const decided = view.deal.status === 'cleared' || view.deal.status === 'declined'
    const proceedKind = view.rating === 'high' ? 'proceed_after_enhanced_checks' : 'proceed'
    const proceedOpen = view.mayChoose.includes(proceedKind)
    const raise = await RaiseReportSection({ scope, subjectType: 'deal', subjectId: view.deal.dealId })
    const enhancedChecks = view.partyDetail.reduce((least, party) => (party.rating === 'high' ? Math.min(least, party.enhancedChecks) : least), Number.POSITIVE_INFINITY)

    return (
      <div className="flex flex-col gap-12">
        <div className="flex flex-col gap-4">
          <ScreenTop scope={scope} list="decisions" label={t('decisions.back')} />
          <PageHeader title={title} subtitle={t('decision.subtitle', { type: t(`decision.dealType.${view.deal.type}`), price: price === null ? c('money.notSet') : c('money.aed', { amount: price }) })} />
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

        <div className="grid gap-12 lg:grid-cols-12 lg:gap-6">
          <div className="flex min-w-0 flex-col gap-12 lg:col-span-8">
            <Section id="blockers" title={t('decision.blockers')} description={view.blockerList.length === 0 ? undefined : t('decision.blockersBody')}>
              {view.blockerList.length === 0 ? (
                <p className="text-body text-ink-2" data-testid="no-blockers">
                  {t('decision.noBlockers')}
                </p>
              ) : (
                <ul className="flex flex-col gap-3" data-testid="blockers">
                  {view.blockerList.map((blocker) => (
                    <li key={`${blocker.ruleId}:${blocker.text}`} className="flex flex-col gap-2 rounded-row border border-line bg-canvas p-4" data-blocker={blocker.kind}>
                      <p className="text-body text-ink">{blocker.text}</p>
                      {blocker.absolute ? (
                        <Tag tone="declined" className="self-start" icon={<Ban aria-hidden size={16} strokeWidth={1.75} className="shrink-0" />}>
                          {t('decision.absolute')}
                        </Tag>
                      ) : null}
                      <SourceCite t={t} source={blocker.source} />
                    </li>
                  ))}
                </ul>
              )}
            </Section>

            <Section id="parties" title={t('decision.parties')}>
              {view.partyDetail.length === 0 ? (
                <p className="text-body text-ink-2">{t('decisions.noParties')}</p>
              ) : (
                <ul className="flex flex-col gap-3" data-testid="decision-parties">
                  {view.partyDetail.map((party) => (
                    <li key={party.partyId} className="flex flex-col gap-3 rounded-row border border-line bg-canvas p-4 md:flex-row md:items-start md:justify-between md:gap-6">
                      <div className="flex min-w-0 flex-col gap-1">
                        <p className="text-label text-ink">
                          <Link asChild inline>
                            <NextLink href={`${scope.base}/parties/${encodeURIComponent(party.partyId)}`}>{party.name}</NextLink>
                          </Link>
                        </p>
                        <p className="text-label font-normal text-ink-2">{c(`side.${party.side}`)}</p>
                        <p className="text-caption font-normal text-ink-2">
                          {t('decision.partyMissing', plural(party.missing))}
                          {party.rating === 'high' ? ` ${t('decision.partyEnhanced', plural(party.enhancedChecks))}` : ''}
                        </p>
                      </div>
                      <div className="flex shrink-0 flex-wrap items-center gap-3">
                        <RatingTag t={t} rating={party.rating} />
                        <SubjectStatus t={t} status={party.status} />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              <p className="text-caption font-normal text-ink-2">
                {t('decision.payments', plural(view.payments.count))}
                {view.payments.count > 0 ? ` ${t('decision.paymentTotals', { total: formatAmount(view.payments.totalAed) ?? '0', cash: formatAmount(view.payments.cashAed) ?? '0' })}` : null}
              </p>
            </Section>

            {view.canDecide ? (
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
                      { value: proceedKind, label: t(`decisions.kind.${proceedKind}`), hint: proceedOpen ? t('decision.form.hint.proceed') : t('decision.form.hint.proceedBlocked'), disabled: !proceedOpen },
                      { value: 'decline', label: t('decisions.kind.decline'), hint: t('decision.form.hint.decline') },
                      { value: 'hold', label: t('decisions.kind.hold'), hint: t('decision.form.hint.hold') },
                    ],
                  },
                  { kind: 'textarea', name: 'reason', label: t('decision.form.reason'), hint: t('decision.form.reasonHint'), required: t('decision.form.reasonRequired'), maxLength: 8000 },
                ]}
              />
            ) : (
              <p className="max-w-reading text-body text-ink-2">{t('readOnly')}</p>
            )}

            {view.history.length > 0 ? (
              <Section id="history" title={t('decision.history')}>
                <ol className="flex flex-col gap-3" data-testid="decision-history">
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

          <aside className="flex min-w-0 flex-col gap-4 lg:col-span-4" aria-labelledby="spine-title">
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
