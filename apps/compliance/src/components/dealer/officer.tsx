import { formatDate } from '@/i18n/format'
import type { DealerMatchRow, DecisionView, RiskView, dealerRiskOptions } from '@/server/usecases'
import { OfficerForm, type FormErrorWords } from '@/components/console/OfficerForm'
import { actorName, matchHref, SourceCite, type ConsoleT } from '@/components/console/parts'
import { factorAnchor, meterReasons, type EvidenceTargets } from '@/components/console/riskEvidence'
import { RiskMeter } from '@identlayer/ui'
import { CountryListLimits, ReassessmentNotice } from '@/components/console/countryList'
import { callStandingView } from '@/components/console/callStanding'
import { CallStandingState } from '@/components/console/CallStandingState'
import NextLink from 'next/link'
import type { FormValues } from '@/components/console/OfficerForm'
import type { ActionResult } from '@/server/action-result'
import { officerSaleHref, type DealerT } from './parts'
import { withMatchReturn } from '@/config/return-paths'

const DECISIONS = ['proceed', 'proceed_after_enhanced_checks', 'hold', 'decline', 'exit_relationship'] as const

/** The decisions on a record, newest first, each with the officer's name and reason. */
/**
 * A dealer file's possible matches (customer or supplier): each row names the
 * party that matched (the file's own party or someone recorded beneath it),
 * the list entry, the call in force or "Waiting for a call" (brief 6.2.4), or
 * "Needs a new call" with the earlier call beside it when the entry changed
 * since the call (calls pass, the console's reading: callStandingView), in
 * the console's own words (`console.json` `matches.call` and `review.waiting`,
 * one message key set for the console and the dealer, icons pass), and
 * links to the console's match review for that party and entry, where the
 * named officer makes the call. An open match blocks proceed, so the review is
 * one click away. Rows are keyed by party plus reference: two parties can match
 * one entry. Only the first row per entry holds `#match-<reference>`, the
 * anchor a risk reason links to, so no two elements share an id. Officer pages
 * only; the review page runs the same officer gate (matchForReview starts with
 * requireOfficerView).
 */
/* `returnTo` is the file's own path: the review's back link leads back to it (config/return-paths.ts). */
export function DealerMatchList({ t, k, matches, empty, testId, returnTo }: { t: DealerT; k: ConsoleT; matches: readonly DealerMatchRow[]; empty: string; testId: string; returnTo: string }) {
  if (matches.length === 0) return <p className="text-body text-ink-2">{empty}</p>
  return (
    <ul className="flex flex-col gap-6" data-testid={testId}>
      {matches.map((match, index) => {
        const first = matches.findIndex((other) => other.listEntryReference === match.listEntryReference) === index
        const view = callStandingView(match.standing, match.decision)
        const action = view.waiting ? t('officer.customer.matchReview') : t('officer.customer.matchSeeCall')
        return (
          <li
            key={`${match.partyId}:${match.listEntryReference}`}
            id={first ? `match-${encodeURIComponent(match.listEntryReference)}` : undefined}
            data-testid="dealer-match"
            data-party={match.partyId}
            data-standing={match.standing.state}
            className="scroll-mt-24 flex flex-col gap-3 rounded-evidence border border-line bg-canvas p-4 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
          >
            <span className="flex min-w-0 flex-col gap-1">
              <span className="text-body text-ink break-words">{t('officer.customer.matchParty', { party: match.partyName })}</span>
              <span className="min-w-0 break-all font-mono text-label font-normal text-ink-2">{match.listEntryReference}</span>
            </span>
            <span className="flex flex-wrap items-center gap-x-4 gap-y-2">
              {/* Calls pass: read as the console reads it (callStandingView over callStandingOf); a call on a changed entry reads "Needs a new call" with the earlier call kept visible. */}
              <CallStandingState t={k} view={view} />
              <NextLink
                href={withMatchReturn(matchHref(match.partyId, match.listEntryReference), returnTo)}
                aria-label={t('officer.customer.matchLinkLabel', { action, party: match.partyName, reference: match.listEntryReference })}
                className="inline-flex min-h-11 items-center text-label text-cobalt-700 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt-500"
              >
                {action}
              </NextLink>
            </span>
          </li>
        )
      })}
    </ul>
  )
}

export function DecisionList({ t, k, decisions, empty }: { t: DealerT; k: ConsoleT; decisions: readonly DecisionView[]; empty: string }) {
  if (decisions.length === 0) return <p className="text-body text-ink-2">{empty}</p>
  return (
    <ul className="flex flex-col gap-6" data-testid="decisions">
      {decisions.map((decision) => (
        <li key={`${decision.at}:${decision.decision}`} className="flex flex-col gap-1 rounded-evidence border border-line bg-canvas p-4">
          <span className="text-body font-medium text-ink">{t(`officer.decision.${decision.decision as (typeof DECISIONS)[number]}`)}</span>
          <span className="text-body text-ink-2 break-words">{decision.reason}</span>
          <span className="text-caption text-ink-2">{t('officer.decision.by', { officer: actorName(k, decision.officer), date: formatDate(decision.at) })}</span>
        </li>
      ))}
    </ul>
  )
}

/** "Record decision". Shown to the named officer only; anyone else sees why not. The use-case refuses anyone else as well. */
export function DecisionForm({ t, may, action, errors, title }: { t: DealerT; may: boolean; action: (values: FormValues) => Promise<ActionResult<unknown>>; errors: FormErrorWords; title: string }) {
  if (!may) return <p className="text-label font-normal text-ink-2">{t('officer.form.notOfficer')}</p>
  return (
    <OfficerForm
      testId="decide"
      card={{ title, description: t('officer.sale.decideDescription') }}
      action={action}
      fields={[
        { kind: 'radio', name: 'decision', label: t('officer.form.decision'), defaultValue: 'proceed', options: DECISIONS.map((value) => ({ value, label: t(`officer.decision.${value}`) })) },
        { kind: 'textarea', name: 'reason', label: t('officer.form.reason'), hint: t('officer.form.reasonHint'), required: t('officer.form.reasonRequired'), maxLength: 8000 },
      ]}
      submit={t('officer.form.submit')}
      submitting={t('officer.form.submitting')}
      done={t('officer.form.done')}
      errors={errors}
    />
  )
}

/**
 * The latest assessment as the risk meter (brief 6.7): the segmented bar, the
 * top three reasons each linking to the record behind it (or to its factor
 * row, saying so), then every factor with its source, and the red flags
 * recorded. Officers only, as before: the pages that render it are behind the
 * dealer officer gate.
 */
export function RiskPanel({ t, k, risk, flagText, targets }: { t: DealerT; k: ConsoleT; risk: RiskView | null; flagText: (id: string) => string; targets: EvidenceTargets }) {
  if (risk === null) return <p className="text-body text-ink-2" data-testid="risk-none">{t('officer.risk.none')}</p>
  const top = [...risk.reasons].sort((a, b) => b.weight - a.weight)
  return (
    <div className="flex flex-col gap-6" data-testid="risk">
      <div className="flex max-w-reading flex-col gap-3" data-testid="risk-meter" data-level={risk.rating}>
        <RiskMeter
          level={risk.rating}
          labels={{ low: k('risk.level.low'), medium: k('risk.level.medium'), high: k('risk.level.high') }}
          summary={k('risk.summary', { rating: k(`rating.${risk.rating}`) })}
          reasonsLabel={k('risk.why')}
          reasons={meterReasons(top, (factorId) => `#${factorAnchor(factorId)}`, targets, k('risk.toFactor'))}
        />
        {/* Country limits pass: the list's date and limits beside a country reason, and a rating the list has moved past. */}
        {risk.countryList !== null ? <CountryListLimits t={k} view={risk.countryList} /> : null}
        {risk.reassessment !== null ? <ReassessmentNotice t={k} reason={risk.reassessment} /> : null}
        <span className="text-label font-normal text-ink-2">{t('officer.risk.assessedOn', { date: formatDate(risk.at) })}</span>
      </div>
      <div className="flex flex-col gap-3">
        <h3 className="text-label text-ink">{t('officer.risk.reasons')}</h3>
        {risk.reasons.length === 0 ? (
          <p className="text-body text-ink-2">{k('risk.noFactors')}</p>
        ) : (
          <ul className="flex flex-col gap-3" data-testid="risk-factors">
            {risk.reasons.map((reason) => (
              <li key={reason.factorId} id={factorAnchor(reason.factorId)} className="flex scroll-mt-24 flex-col gap-1 target:outline-2 target:outline-offset-4 target:outline-cobalt-500" data-factor={reason.factorId}>
                <span className="text-body text-ink">{reason.reason}</span>
                <SourceCite t={k} source={reason.source} />
              </li>
            ))}
          </ul>
        )}
      </div>
      {risk.recordedFlags.length > 0 ? (
        <div className="flex flex-col gap-2">
          <h3 className="text-label text-ink">{t('officer.risk.recordedFlags')}</h3>
          <ul className="flex list-disc flex-col gap-1 ps-6 text-body text-ink-2">
            {risk.recordedFlags.map((id) => (
              <li key={id}>{flagText(id)}</li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  )
}

/** "Assess risk": the pack's own observations and red flags for this kind of file, nothing else. */
export function AssessForm({ t, options, action, errors, customer }: { t: DealerT; options: ReturnType<typeof dealerRiskOptions>; action: (values: FormValues) => Promise<ActionResult<unknown>>; errors: FormErrorWords; customer: boolean }) {
  return (
    <OfficerForm
      testId="assess-risk"
      intro={<p className="text-body text-ink-2">{t('officer.risk.assessDescription')}</p>}
      action={action}
      fields={[
        { kind: 'checkboxes', name: 'observations', label: t('officer.risk.observations'), options: options.observations.map((item) => ({ value: item.code, label: item.reason })) },
        ...options.redFlags.map((group, index) => ({
          kind: 'checkboxes' as const,
          name: `redFlags${index}`,
          label: group.group,
          ...(index === 0 ? { hint: t('officer.risk.redFlagsHint') } : {}),
          options: group.flags.map((flag) => ({ value: flag.id, label: flag.text })),
        })),
        ...(customer
          ? [
              {
                kind: 'radio' as const,
                name: 'pep',
                label: t('officer.risk.pep'),
                defaultValue: 'none',
                options: [
                  { value: 'none', label: t('officer.risk.pepNone') },
                  { value: 'foreign', label: t('officer.risk.pepForeign') },
                  { value: 'domestic', label: t('officer.risk.pepDomestic') },
                  { value: 'former', label: t('officer.risk.pepFormer') },
                  { value: 'international_organisation', label: t('officer.risk.pepOrganisation') },
                  { value: 'family_or_close_associate', label: t('officer.risk.pepFamily') },
                ],
              },
              { kind: 'radio' as const, name: 'channel', label: t('officer.risk.channel'), defaultValue: 'face_to_face', options: [{ value: 'face_to_face', label: t('officer.risk.channelFace') }, { value: 'non_face_to_face', label: t('officer.risk.channelRemote') }] },
            ]
          : []),
      ]}
      submit={t('officer.risk.submit')}
      submitting={t('officer.risk.submitting')}
      done={t('officer.risk.done')}
      errors={errors}
    />
  )
}

export function flagTextFor(options: ReturnType<typeof dealerRiskOptions>): (id: string) => string {
  const texts = new Map(options.redFlags.flatMap((group) => group.flags.map((flag) => [flag.id, flag.text] as const)))
  return (id) => texts.get(id) ?? id
}

/**
 * Where the dealer officer's customer and supplier files show each kind of
 * record behind a risk reason. A payment is on its sale's page; a screening
 * match, an owner and the file's own answers are on this page; an event is on
 * this page's file spine. Anything else (a report, a record of another file)
 * links to the factor row.
 */
export function dealerEvidenceTargets(page: {
  partyId: string
  /** The section that shows the file's own answers: "identity" for a customer, "origin" for a supplier. */
  answersAnchor: string
  ownerIds?: readonly string[]
  matchRefs?: readonly string[]
  spine: readonly { hash: string }[]
}): EvidenceTargets {
  const owners = new Set(page.ownerIds ?? [])
  const matches = new Set(page.matchRefs ?? [])
  return {
    payment: (evidence) => `${officerSaleHref(evidence.dealId)}#payment-${encodeURIComponent(evidence.paymentId)}`,
    screening: (evidence) => (matches.has(evidence.listEntryReference) ? `#match-${encodeURIComponent(evidence.listEntryReference)}` : null),
    answer: (evidence) => (evidence.partyId === page.partyId ? `#${page.answersAnchor}` : owners.has(evidence.partyId) ? `#owner-${encodeURIComponent(evidence.partyId)}` : null),
    ownership: () => (owners.size > 0 ? '#owners' : null),
    event: (evidence) => (page.spine.some((entry) => entry.hash === evidence.hash) ? `#evidence-${evidence.hash}` : null),
  }
}
