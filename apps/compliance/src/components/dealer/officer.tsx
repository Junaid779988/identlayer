import { formatDate } from '@/i18n/format'
import type { DecisionView, RiskView, dealerRiskOptions } from '@/server/usecases'
import { OfficerForm, type FormErrorWords } from '@/components/console/OfficerForm'
import { actorName, SourceCite, type ConsoleT } from '@/components/console/parts'
import { factorAnchor, meterReasons, type EvidenceTargets } from '@/components/console/riskEvidence'
import { ICON_SIZE, ICON_STROKE, RiskMeter } from '@identlayer/ui'
import { CircleCheck, CircleDot } from 'lucide-react'
import type { FormValues } from '@/components/console/OfficerForm'
import type { ActionResult } from '@/server/action-result'
import { officerSaleHref, type DealerT } from './parts'

const DECISIONS = ['proceed', 'proceed_after_enhanced_checks', 'hold', 'decline', 'exit_relationship'] as const

/** The decisions on a record, newest first, each with the officer's name and reason. */
/** A screening match's state on a dealer file: icon plus label, never the words alone (CLAUDE.md design rules). Officer pages only. */
export function MatchState({ decided, label }: { decided: boolean; label: string }) {
  const Icon = decided ? CircleCheck : CircleDot
  return (
    <span className="inline-flex items-center gap-1 text-label font-normal text-ink-2">
      <Icon aria-hidden size={ICON_SIZE.inline} strokeWidth={ICON_STROKE} className="shrink-0" />
      {label}
    </span>
  )
}

export function DecisionList({ t, k, decisions, empty }: { t: DealerT; k: ConsoleT; decisions: readonly DecisionView[]; empty: string }) {
  if (decisions.length === 0) return <p className="text-body text-ink-2">{empty}</p>
  return (
    <ul className="flex flex-col gap-3" data-testid="decisions">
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
