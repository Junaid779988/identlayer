import { Hash, IndexCard, matchStatus, PageHeader, StatusPill } from '@identlayer/ui'
import { callStandingView } from '@/components/console/callStanding'
import { History, RefreshCw } from 'lucide-react'
import { Note } from '@/components/account/parts'
import { getTranslations } from 'next-intl/server'
import { OfficerForm } from '@/components/console/OfficerForm'
import { actorName, countryName, DeadlineBadge, Facts, formErrors, listName, Section, SourceCite } from '@/components/console/parts'
import { FieldOutcomeTag } from '@/components/console/fieldOutcome'
import { formatDate, formatDateTime, formatNumber } from '@/i18n/format'
import { matchForReview, UseCaseError, type MatchReview } from '@/server/usecases'
import type { ConsoleScope } from '@/components/console/scope'
import { ScreenTop } from './frame'
import { ProviderMatchSection } from '@/components/console/ProviderPanel'
import { recordId } from '@/components/shell/record'
import { matchReturnOf } from '@/config/return-paths'
import { sectorNouns } from '@/components/console/sectorNouns'

const countryOrNone = (value: string | null | undefined, none: string): string => (value ? countryName(value) : none)


/**
 * `from` is the address's `from` parameter: the page the review was opened
 * from. Only a path on the allowlist in config/return-paths.ts is followed: a
 * console page under the scope's own base (home, queue, a party, a deal's
 * decision page, monitoring; sector pass), or, on the console and for a
 * dealer organisation only, the dealer officer's customer or supplier file
 * (dealer pass). Anything else is ignored and the back link goes to the match
 * list. "Our record" is drawn in the organisation's sector colour
 * (scope.sector.colour, from the pack's colour token: lagoon, saffron, iris
 * or rose), on the console and the desk alike.
 */
export async function MatchScreen({ scope, params, from }: { scope: ConsoleScope; params: { partyId: string; reference: string }; from?: string | string[] | undefined }) {
  const { partyId, reference } = params
  const returnTo = matchReturnOf(from, { base: scope.surface === 'desk' ? '/desk/console' : '/console', sector: scope.sector.kind })
  let match: MatchReview
  try {
    match = await matchForReview(scope.ctx, { partyId: recordId(partyId), listEntryReference: recordId(reference) })
  } catch (error) {
    if (error instanceof UseCaseError && (error.code === 'not_found' || error.code === 'invalid_input')) return null
    throw error
  }
  /* The record is read, and the page has answered 404 if it is not there. The rest renders under the page's skeleton. */
  return async () => {
    const t = await getTranslations('console')
    const nouns = await sectorNouns(scope)
    const list = listName(t, match.list)
    const latest = match.history[0]
    const standingView = callStandingView(match.standing, match.decision?.decision ?? null)
    const percent = (value: number) => formatNumber(Math.round(value * 100))

    return (
      <div className="flex flex-col gap-16">
        <div className="flex flex-col gap-4">
          <ScreenTop scope={scope} list="matches" label={t('matches.back')} back={returnTo === null ? null : { href: returnTo.href, label: returnTo.kind === 'decision' ? nouns.backToRecord : t(`review.backTo.${returnTo.kind}`) }} />
          <PageHeader title={t('review.title', { party: match.partyName })} subtitle={match.customer ? t('review.subtitleOwner', { customer: match.customer.name, deal: nouns.title(match.deal) }) : nouns.title(match.deal)} />
          <div className="flex flex-wrap items-center gap-3">
            {/* Calls pass: one reading of the standing (callStandingView); the earlier call is named here and kept in the history below. */}
            <StatusPill status={matchStatus[standingView.state]} label={t(standingView.label)} />
            {standingView.earlierCall !== null ? (
              <span className="text-label font-normal text-ink-2" data-testid="review-earlier-call">
                {t('review.earlierCall', { call: t(`matches.call.${standingView.earlierCall}`) })}
              </span>
            ) : null}
            <DeadlineBadge t={t} deadline={match.deadline} align="start" />
          </div>
          {/* Desk pass: the call against an earlier list version, and a changed entry, said in words. Officers only (matchForReview); the earlier call is never changed. */}
          {match.standing.state === 'needs_new_call' ? (
            <div className="max-w-reading" data-testid="call-standing" data-state="needs_new_call">
              <Note tone="hold" icon={<RefreshCw aria-hidden size={20} strokeWidth={1.75} className="shrink-0" />}>
                {t('review.standing.needsNewCall')}
              </Note>
            </div>
          ) : match.standing.state === 'in_force' && match.standing.earlierListVersion ? (
            <div className="max-w-reading" data-testid="call-standing" data-state="earlier_version">
              <Note icon={<History aria-hidden size={20} strokeWidth={1.75} className="shrink-0" />}>{t('review.standing.earlierVersion')}</Note>
            </div>
          ) : null}
        </div>

        <Section id="records" title={t('review.sideBySide')} description={t('review.sideBySideBody')}>
          <div className="grid gap-6 md:grid-cols-2">
            <IndexCard tab={t('review.partyTab')} sector={scope.sector.colour} data-testid="party-record">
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
          <ul className="flex flex-col gap-6" data-testid="matched-fields">
            {match.comparisons.map((row) => (
              <li key={row.field} className="flex flex-col gap-2 rounded-row border border-line bg-canvas p-4 md:flex-row md:items-start md:justify-between md:gap-6" data-field={row.field} data-outcome={row.outcome}>
                <div className="flex min-w-0 flex-col gap-1">
                  <p className="text-label text-ink">{t(`review.field.${row.field}`)}</p>
                  {row.details.map((detail) => (
                    <p key={detail} className="text-label font-normal text-ink-2">
                      {detail}
                    </p>
                  ))}
                </div>
                <FieldOutcomeTag outcome={row.outcome} label={t(`review.outcome.${row.outcome}`)} className="shrink-0 self-start" />
              </li>
            ))}
          </ul>
          <p className="max-w-reading text-caption font-normal text-ink-2">{t('review.scoreNote')}</p>
        </Section>

        <ProviderMatchSection scope={scope} partyId={match.partyId} listEntryReference={match.listEntryReference} />

        {match.canDecide ? (
          <OfficerForm
            testId="match-decision-form"
            action={scope.actions.recordMatchDecision.bind(null, match.partyId, match.listEntryReference, match.deal?.dealId ?? null, match.listEntryHash)}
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
            <ol className="flex flex-col gap-6" data-testid="match-history">
              {match.history.map((row) => (
                <li key={row.decidedAt} className="flex flex-col gap-2 rounded-row border border-line bg-canvas p-4" data-testid="match-history-row" data-earlier-version={row.earlierListVersion ? 'true' : 'false'} data-entry-changed={row.entryChanged ? 'true' : 'false'}>
                  <div className="flex flex-wrap items-center gap-3">
                    <StatusPill size="sm" status={matchStatus[row.decision]} label={t(`matches.call.${row.decision}`)} />
                    <span className="text-caption font-normal text-ink-2">{t('matches.decidedBy', { name: actorName(t, row.decidedBy), date: formatDateTime(row.decidedAt) })}</span>
                  </div>
                  <p className="text-body break-words text-ink">{row.reason}</p>
                  {row.listVersionHash === null ? null : (
                    <div className="flex flex-col items-start gap-1">
                      <span className="text-caption font-normal text-ink-2">{row.earlierListVersion ? t('review.madeAgainstEarlier') : t('review.madeAgainst')}</span>
                      <Hash hash={row.listVersionHash} expandLabel={t('spine.expandHash')} collapseLabel={t('spine.collapseHash')} />
                    </div>
                  )}
                  {row.entryChanged ? <p className="text-caption font-normal text-ink-2">{t('review.entryChangedSince')}</p> : null}
                </li>
              ))}
            </ol>
          </Section>
        ) : null}
      </div>
    )
  }
}
