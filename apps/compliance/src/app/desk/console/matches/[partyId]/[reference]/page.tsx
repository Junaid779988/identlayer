import { Hash, IndexCard, PageHeader, StatusPill } from '@identlayer/ui'
import { CircleCheck, CircleHelp, CircleMinus, CircleX } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import { notFound } from 'next/navigation'
import { OfficerForm } from '@/components/console/OfficerForm'
import { actorName, BackLink, countryName, DeadlineBadge, dealTitle, Facts, formErrors, listName, Section, SourceCite, Tag } from '@/components/console/parts'
import { formatDate, formatDateTime, formatNumber } from '@/i18n/format'
import { getPageContext } from '@/server/context'
import { deskClientInSession } from '@/server/desk-session'
import { matchForReview, UseCaseError, type MatchReview } from '@/server/usecases'
import { deskRecordMatchDecisionAction } from '../../../actions'
import { Banner, ConsoleUnavailable, consoleGate } from '../../../parts'

const countryOrNone = (value: string | null | undefined, none: string): string => (value ? countryName(value) : none)

const CALL_STATUS = { false_positive: 'cleared', partial: 'hold', confirmed: 'declined' } as const
const OUTCOME = {
  match: { icon: CircleCheck, tone: 'declined' },
  close: { icon: CircleMinus, tone: 'hold' },
  mismatch: { icon: CircleX, tone: 'cleared' },
  not_compared: { icon: CircleHelp, tone: 'plain' },
} as const

export const dynamic = 'force-dynamic'

/** A possible match in the client console, scoped to the client in the session. The call is recorded through the desk under the officer's name. */
export default async function DeskMatchReviewPage({ params }: { params: Promise<{ partyId: string; reference: string }> }) {
  const page = await getPageContext('desk', await deskClientInSession())
  if (page === null) return null
  const d = await getTranslations('desk')
  const gate = await consoleGate(page.ctx)
  if (gate.state !== 'open') return <ConsoleUnavailable t={d} state={gate.state} />
  const { partyId, reference } = await params
  let match: MatchReview
  try {
    match = await matchForReview(page.ctx, { partyId: decodeURIComponent(partyId), listEntryReference: decodeURIComponent(reference) })
  } catch (error) {
    if (error instanceof UseCaseError && (error.code === 'not_found' || error.code === 'invalid_input')) notFound()
    throw error
  }
  const t = await getTranslations('console')
  const c = await getTranslations('common')
  const list = listName(t, match.list)
  const latest = match.history[0]
  const percent = (value: number) => formatNumber(Math.round(value * 100))

  return (
    <div className="flex flex-col gap-12" data-testid="desk-match">
      <div className="flex flex-col gap-4">
        <Banner t={d} client={gate.client} />
        <BackLink href="/desk/console">{d('console.home')}</BackLink>
        <PageHeader title={t('review.title', { party: match.partyName })} subtitle={match.customer ? t('review.subtitleOwner', { customer: match.customer.name, deal: dealTitle(t, c, match.deal) }) : dealTitle(t, c, match.deal)} />
        <div className="flex flex-wrap items-center gap-3">
          {match.decision ? (
            <StatusPill status={CALL_STATUS[match.decision.decision]} label={t(`matches.call.${match.decision.decision}`)} />
          ) : (
            <StatusPill status="progress" label={t('review.waiting')} />
          )}
          <DeadlineBadge t={t} deadline={match.deadline} align="start" />
        </div>
      </div>

      <Section id="records" title={t('review.sideBySide')} description={t('review.sideBySideBody')}>
        <div className="grid gap-6 md:grid-cols-2">
          <IndexCard tab={t('review.partyTab')} sector="lagoon" data-testid="party-record">
            <Facts
              items={[
                [t('review.field.name'), match.comparisons.find((row) => row.field === 'name')?.party ?? t('review.notOnRecord')],
                [t('review.field.date_of_birth'), match.comparisons.find((row) => row.field === 'date_of_birth')?.party ?? t('review.dobWithProvider')],
                [t('review.field.nationality'), countryOrNone(match.comparisons.find((row) => row.field === 'nationality')?.party, t('review.notOnRecord'))],
                [t('review.kind'), t(`partyKind.${match.partyKind}`)],
              ]}
            />
          </IndexCard>
          <IndexCard tab={t('review.entryTab')} sector="cobalt" data-testid="list-entry">
            <Facts
              items={[
                [t('review.field.name'), match.comparisons.find((row) => row.field === 'name')?.entry.join(', ') || t('review.notOnEntry')],
                [t('review.field.date_of_birth'), match.comparisons.find((row) => row.field === 'date_of_birth')?.entry.map((value) => (value.length === 4 ? value : formatDate(value))).join(', ') || t('review.notOnEntry')],
                [t('review.field.nationality'), match.comparisons.find((row) => row.field === 'nationality')?.entry.map(countryName).join(', ') || t('review.notOnEntry')],
                [t('review.list'), <span key="list" data-testid="list-name">{list}</span>],
                [t('review.reference'), <span key="ref" className="font-mono text-label font-normal">{match.listEntryReference}</span>],
                ...(match.listVersionHash ? [[t('review.listVersion'), <Hash key="version" hash={match.listVersionHash} expandLabel={t('spine.expandHash')} collapseLabel={t('spine.collapseHash')} />] as const] : []),
              ]}
            />
          </IndexCard>
        </div>
      </Section>

      <Section id="matched" title={t('review.matched')} description={t('review.matchedBody', { score: percent(match.score), name: percent(match.nameScore) })}>
        <ul className="flex flex-col gap-3" data-testid="matched-fields">
          {match.comparisons.map((row) => {
            const look = OUTCOME[row.outcome]
            const Icon = look.icon
            return (
              <li key={row.field} className="flex flex-col gap-2 rounded-row border border-line bg-canvas p-4 md:flex-row md:items-start md:justify-between md:gap-6" data-field={row.field} data-outcome={row.outcome}>
                <div className="flex min-w-0 flex-col gap-1">
                  <p className="text-label text-ink">{t(`review.field.${row.field}`)}</p>
                  {row.details.map((detail) => (
                    <p key={detail} className="text-label font-normal text-ink-2">
                      {detail}
                    </p>
                  ))}
                </div>
                <Tag tone={look.tone} className="shrink-0 self-start" icon={<Icon aria-hidden size={16} strokeWidth={1.75} className="shrink-0" />}>
                  {t(`review.outcome.${row.outcome}`)}
                </Tag>
              </li>
            )
          })}
        </ul>
        <p className="max-w-reading text-caption font-normal text-ink-2">{t('review.scoreNote')}</p>
      </Section>

      {match.canDecide ? (
        <OfficerForm
          testId="match-decision-form"
          action={deskRecordMatchDecisionAction.bind(null, match.partyId, match.listEntryReference, match.deal?.dealId ?? null)}
          card={{ title: latest ? t('review.form.titleAgain') : t('review.form.title'), description: t('review.form.body') }}
          submit={t('review.form.submit')}
          submitting={t('review.form.submitting')}
          done={t('review.form.done')}
          errors={formErrors(t)}
          fields={[
            {
              kind: 'radio',
              name: 'decision',
              label: t('review.form.decision'),
              required: t('review.form.decisionRequired'),
              options: [
                { value: 'false_positive', label: t('matches.call.false_positive'), hint: t('review.form.hint.false_positive') },
                { value: 'partial', label: t('matches.call.partial'), hint: t('review.form.hint.partial') },
                { value: 'confirmed', label: t('matches.call.confirmed'), hint: t('review.form.hint.confirmed') },
              ],
            },
            { kind: 'textarea', name: 'reason', label: t('review.form.reason'), hint: t('review.form.reasonHint'), required: t('review.form.reasonRequired'), maxLength: 4000 },
          ]}
        />
      ) : (
        <p className="max-w-reading text-body text-ink-2">{t('readOnly')}</p>
      )}

      <Section id="consequences" title={t('review.consequences')} description={t('review.consequencesBody')}>
        <div className="grid gap-6 md:grid-cols-2">
          {(['partial', 'confirmed'] as const).map((call) => (
            <div key={call} className="flex flex-col gap-3">
              <h3 className="text-label text-ink">{t(`matches.call.${call}`)}</h3>
              <ol className="flex flex-col gap-3">
                {match.consequences
                  .filter((step) => step.onDecision === call)
                  .map((step) => (
                    <li key={step.text} className="flex flex-col gap-1">
                      <p className="text-label font-normal text-ink">{step.text}</p>
                      <SourceCite t={t} source={step.source} />
                    </li>
                  ))}
              </ol>
            </div>
          ))}
        </div>
      </Section>

      {match.history.length > 0 ? (
        <Section id="history" title={t('review.history')} description={t('review.historyBody')}>
          <ol className="flex flex-col gap-3" data-testid="match-history">
            {match.history.map((row) => (
              <li key={row.decidedAt} className="flex flex-col gap-2 rounded-row border border-line bg-canvas p-4">
                <div className="flex flex-wrap items-center gap-3">
                  <StatusPill size="sm" status={CALL_STATUS[row.decision]} label={t(`matches.call.${row.decision}`)} />
                  <span className="text-caption font-normal text-ink-2">{t('matches.decidedBy', { name: actorName(t, row.decidedBy), date: formatDateTime(row.decidedAt) })}</span>
                </div>
                <p className="text-body break-words text-ink">{row.reason}</p>
              </li>
            ))}
          </ol>
        </Section>
      ) : null}
    </div>
  )
}
