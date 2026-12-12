import { ICON_SIZE, IndexCard, Link, PageHeader, RiskMeter, StatusPill } from '@identlayer/ui'
import { factorAnchor, meterReasons } from '@/components/console/riskEvidence'
import { CircleCheck, CircleDashed, FlaskConical, Lock, UserRoundCheck } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import NextLink from 'next/link'
import { OfficerForm } from '@/components/console/OfficerForm'
import { PartyCountriesForm } from '@/components/console/PartyCountriesForm'
import { BuyerFilePanel } from '@/components/files/BuyerFilePanel'
import { sectorNouns } from '@/components/console/sectorNouns'
import { withMatchReturn } from '@/config/return-paths'
import { RetentionPanel } from '@/components/console/RetentionPanel'
import { ProviderPanel } from '@/components/console/ProviderPanel'
import { CountryListLimits, ReassessmentNotice } from '@/components/console/countryList'
import { actorName, countryName, Facts, formErrors, listName, matchHref, RatingTag, RecordSpine, Section, SourceCite, SubjectStatus, Tag, type ConsoleT } from '@/components/console/parts'
import { formatDate, formatDateTime, formatNumber, plural } from '@/i18n/format'
/* The platform's source of funds and wealth types, the list submitSourceOfFunds accepts: no sector pack defines its own (calls pass). */
import { packPartyOffer, partyForOfficer, SOURCE_TYPES, UseCaseError, type OfficerPartyView, type OwnerNode } from '@/server/usecases'
import type { ConsoleScope } from '@/components/console/scope'
import { ScreenTop } from './frame'
import { RaiseReportSection } from '@/components/console/RaiseReport'
import { recordId } from '@/components/shell/record'
import { callStandingView } from '@/components/console/callStanding'
import { CallStandingState } from '@/components/console/CallStandingState'

const IDENTITY_STATUS = { passed: 'cleared', failed: 'declined', pending: 'progress', not_started: 'progress' } as const
const OBSERVATIONS = [
  'financial_profile_mismatch',
  'offshore_or_opaque_structure',
  'acts_through_third_party',
  'unusual_urgency_or_funding_pattern',
  'unusually_high_value',
  'funds_from_unconnected_jurisdiction',
  'funds_not_traceable',
  'introduced_by_intermediary',
] as const
const PEP = ['none', 'foreign', 'domestic', 'former', 'international_organisation', 'family_or_close_associate', 'unspecified'] as const

function OwnerTree({ t, base, node, top = false }: { t: ConsoleT; base: string; node: OwnerNode; top?: boolean }) {
  return (
    <li className="flex flex-col gap-3">
      <div className="flex flex-col gap-2 rounded-row border border-line bg-canvas p-4 md:flex-row md:items-center md:justify-between md:gap-6" data-owner={node.name}>
        <div className="flex min-w-0 flex-col gap-1">
          <p className="text-label text-ink">
            {top ? (
              node.name
            ) : (
              <Link asChild inline>
                <NextLink href={`${base}/parties/${encodeURIComponent(node.partyId)}`}>{node.name}</NextLink>
              </Link>
            )}
          </p>
          <p className="text-label font-normal text-ink-2">
            {top
              ? t('ownership.customer', { kind: t(`partyKind.${node.kind}`) })
              : node.ownershipPercent === null
                ? t('ownership.holderNoPercent', { role: t(`ownership.role.${(node.role ?? 'owner') as 'owner'}`) })
                : t('ownership.holder', { role: t(`ownership.role.${(node.role ?? 'owner') as 'owner'}`), percent: formatNumber(node.ownershipPercent) })}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {node.beneficialOwner ? <Tag icon={<UserRoundCheck aria-hidden size={ICON_SIZE.inline} strokeWidth={1.75} className="shrink-0" />}>{t('ownership.beneficialOwner')}</Tag> : null}
          {node.isNominee ? <Tag tone="hold">{t('ownership.nominee')}</Tag> : null}
          <StatusPill size="sm" status={node.identityVerified ? 'cleared' : 'progress'} label={t(node.identityVerified ? 'ownership.verified' : 'ownership.notVerified')} />
        </div>
      </div>
      {/* Trusts leftovers pass: a trust beneath the customer shows its group of beneficiaries beneath it (ER-058); the customer's own group is shown under the tree. */}
      {node.children.length > 0 || (!top && node.beneficiaryClass !== null) ? (
        <ul className="ms-4 flex flex-col gap-6 border-s border-line ps-4">
          {node.children.map((child) => (
            <OwnerTree key={child.partyId} t={t} base={base} node={child} />
          ))}
          {!top && node.beneficiaryClass !== null ? (
            <li className="flex flex-col gap-1 rounded-row border border-line bg-canvas p-4" data-testid="tree-beneficiary-class" data-trust={node.name}>
              <p className="text-label break-words text-ink">{node.beneficiaryClass}</p>
              <p className="text-label font-normal text-ink-2">{t('ownership.treeGroup')}</p>
            </li>
          ) : null}
        </ul>
      ) : null}
    </li>
  )
}

export async function PartyScreen({ scope, params }: { scope: ConsoleScope; params: { id: string } }) {
  let view: OfficerPartyView
  try {
    view = await partyForOfficer(scope.ctx, { partyId: recordId(params.id) })
  } catch (error) {
    if (error instanceof UseCaseError && (error.code === 'not_found' || error.code === 'invalid_input')) return null
    throw error
  }
  /* The record is read, and the page has answered 404 if it is not there. The rest renders under the page's skeleton. */
  return async () => {
    const t = await getTranslations('console')
    const c = await getTranslations('common')
    const errors = formErrors(t)
    const { party, risk, enhanced } = view
    /* Sector pass: the record the party is on reads as a deal, a sale or an engagement, and the cards take the sector's colour. */
    const nouns = await sectorNouns(scope)
    /* Desk pass: outside real estate, the risk form's observations and the source of funds section are the client's pack's own (server/usecases/packPartyOffer.ts); null for a brokerage. */
    const packView = nouns.kind === 'brokerage' ? null : await packPartyOffer(scope.ctx, party.kind, party.partyId)
    const observationOptions =
      packView === null
        ? OBSERVATIONS.map((value) => ({ value, label: value === 'financial_profile_mismatch' ? nouns.profileMismatch : t(`risk.form.observation.${value}`) }))
        : packView.observations.map((item) => ({ value: item.code, label: item.label }))
    /* Every link to a match review carries this page as its return path (config/return-paths.ts). */
    const here = `${scope.base}/parties/${encodeURIComponent(party.partyId)}`
    const review = (partyId: string, reference: string): string => withMatchReturn(matchHref(partyId, reference, scope.base), here)
    const deal = view.deals.find((item) => item.status === 'open' || item.status === 'on_hold') ?? view.deals[0] ?? null
    const wealthOpen = enhanced.measures.some((measure) => measure.checkId === 'source_of_wealth' && !measure.done)
    const wealthRecorded = view.funds.some((row) => row.kind === 'wealth')
    const raise = await RaiseReportSection({ scope, subjectType: 'party', subjectId: party.partyId })

    return (
      <div className="flex flex-col gap-16">
        <div className="flex flex-col gap-4">
          <ScreenTop scope={scope} list="parties" label={t('parties.back')} />
          <PageHeader
            title={party.name}
            subtitle={view.customer ? t('party.subtitleOwner', { kind: t(`partyKind.${party.kind}`), customer: view.customer.name }) : t('party.subtitle', { kind: t(`partyKind.${party.kind}`), deal: nouns.title(deal) })}
          />
          <div className="flex flex-wrap items-center gap-3">
            <SubjectStatus t={t} status={party.status} size="md" />
            <RatingTag t={t} rating={risk?.rating ?? null} />
          </div>
          {view.canDecide ? null : <p className="max-w-reading text-body text-ink-2">{t('readOnly')}</p>}
        </div>

        <div className="grid gap-16 lg:grid-cols-12 lg:gap-6">
          <div className="flex min-w-0 flex-col gap-16 lg:col-span-8">
            <Section id="identity" title={t('identity.title')}>
              <IndexCard tab={t('identity.tab')} sector={scope.sector.colour} data-testid="identity-card">
                <div className="flex flex-col gap-6">
                  <StatusPill status={IDENTITY_STATUS[view.identity.state]} label={t(`identity.state.${view.identity.state}`)} className="self-start" />
                  {view.identity.checks.length === 0 ? (
                    <p className="text-body text-ink-2">{t('identity.none')}</p>
                  ) : (
                    <ul className="flex flex-col gap-4">
                      {view.identity.checks.map((check) => (
                        <li key={check.id} className="flex flex-col gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-label text-ink">{formatDateTime(check.at)}</span>
                            {check.simulated ? <Tag icon={<FlaskConical aria-hidden size={ICON_SIZE.inline} strokeWidth={1.75} className="shrink-0" />}>{c('simulated')}</Tag> : null}
                          </div>
                          <p className="text-label font-normal text-ink-2">
                            {check.status === 'completed' ? t(check.reviewAnswer === 'GREEN' ? 'identity.answerPassed' : 'identity.answerFailed') : t('identity.answerPending')}
                          </p>
                        </li>
                      ))}
                    </ul>
                  )}
                  <Facts
                    items={[
                      [t('party.residence'), party.residenceCountry ? countryName(party.residenceCountry) : t('review.notOnRecord')],
                      [t('party.nationality'), party.nationalityCountry ? countryName(party.nationalityCountry) : t('review.notOnRecord')],
                      [t('party.added'), formatDate(party.createdAt)],
                    ]}
                  />
                  {/* Countries pass: an officer or deputy sets or corrects a country (brief 13); the event keeps the earlier value. */}
                  {view.canPrepare && scope.actions.recordPartyCountry ? (
                    <PartyCountriesForm kind={party.kind} action={scope.actions.recordPartyCountry.bind(null, party.partyId)} />
                  ) : null}
                </div>
              </IndexCard>
            </Section>

            {view.ownership ? (
              <Section
                id="ownership"
                title={t('ownership.title')}
                description={
                  view.ownership.thresholdPercent === null
                    ? undefined
                    : /* Trusts leftovers pass: worded for the party's kind; a trust is not a company (ER-055, ER-056; ER-058 for a trust's roles). */
                      t(party.kind === 'legal_arrangement' ? 'ownership.bodyTrust' : 'ownership.body', { percent: formatNumber(view.ownership.thresholdPercent) })
                }
              >
                {view.ownership.thresholdPercent === null ? null : <SourceCite t={t} source={view.ownership.thresholdSource} />}
                {view.ownership.thresholdPercent === null ? null : <SourceCite t={t} source={view.ownership.arrangementSource} />}
                <ul className="flex flex-col gap-6" data-testid="ownership-tree">
                  <OwnerTree t={t} base={scope.base} node={view.ownership.tree} top />
                </ul>
                {view.ownership.tree.children.length === 0 && view.ownership.beneficiaryClass === null ? <p className="text-body text-ink-2">{t('ownership.none')}</p> : null}
                {view.ownership.beneficiaryClass !== null ? (
                  <p className="text-body text-ink" data-testid="beneficiary-class">
                    {t('ownership.beneficiaryClass', { group: view.ownership.beneficiaryClass })}
                  </p>
                ) : null}
                {party.kind === 'legal_arrangement' && view.ownership.beneficiaryClass === null && view.canPrepare && scope.actions.recordBeneficiaryClass ? (
                  <OfficerForm
                    testId="beneficiary-class-form"
                    action={scope.actions.recordBeneficiaryClass.bind(null, party.partyId)}
                    card={{ title: t('ownership.group.title'), description: t('ownership.group.body') }}
                    submit={t('ownership.group.submit')}
                    submitting={t('ownership.group.submitting')}
                    done={t('ownership.group.done')}
                    errors={{ ...errors, conflict: t('ownership.group.recorded') }}
                    fields={[
                      { kind: 'textarea', name: 'beneficiaryClass', label: t('ownership.group.label'), hint: t('ownership.group.hint'), required: t('ownership.group.required'), rows: 3, maxLength: 500 },
                    ]}
                  />
                ) : null}
              </Section>
            ) : null}

            {packView !== null && packView.fundsChecks.length === 0 ? null : (
            <Section id="funds" title={t('funds.title')} description={t('funds.body')}>
              {packView === null ? null : (
                <ul className="flex flex-col gap-4" data-testid="funds-pack-checks">
                  {packView.fundsChecks.map((check) => (
                    <li key={check.id} className="flex flex-col gap-1" data-check={check.id}>
                      <p className="max-w-reading text-label font-normal text-ink">{check.text}</p>
                      <SourceCite t={t} source={check.source} />
                    </li>
                  ))}
                </ul>
              )}
              {view.funds.length === 0 ? (
                <p className="text-body text-ink-2">{t('funds.none')}</p>
              ) : (
                <ul className="flex flex-col gap-6">
                  {view.funds.map((row) => (
                    <li key={row.id}>
                      <IndexCard tab={t(`funds.kind.${row.kind}`)} sector={scope.sector.colour} data-testid={`funds-${row.kind}`}>
                        <div className="flex flex-col gap-6">
                          <div className="flex flex-col gap-2">
                            <div className="flex flex-wrap items-center gap-3">
                              <p className="text-label text-ink">{t(`funds.type.${row.sourceType as (typeof SOURCE_TYPES)[number]}`)}</p>
                              <StatusPill size="sm" status={row.verifiedAt ? 'cleared' : 'progress'} label={t(row.verifiedAt ? 'funds.verified' : 'funds.notVerified')} />
                            </div>
                            <p className="max-w-reading text-body break-words text-ink-2">{row.description}</p>
                            <p className="text-caption font-normal text-ink-2">
                              {t('funds.documents', plural(row.documents))}.
                              {row.verifiedAt && row.verifiedBy ? ` ${t('funds.verifiedBy', { name: actorName(t, row.verifiedBy), date: formatDate(row.verifiedAt) })}` : ''}
                            </p>
                            {row.files.length > 0 ? (
                              <ul className="flex flex-col gap-2" data-testid={`documents-${row.kind}`}>
                                {row.files.map((file, index) => (
                                  <li key={file.sha256} className="flex flex-col gap-1">
                                    <Link asChild className="self-start text-label">
                                      <a href={`${scope.base}/parties/${encodeURIComponent(party.partyId)}/documents/${file.sha256}`} download data-testid="open-document">
                                        {t('funds.openDocument', { n: formatNumber(index + 1) })}
                                      </a>
                                    </Link>
                                    <span className="text-caption font-normal text-ink-2">{t('funds.openDocumentAbout', { type: t(`funds.fileType.${file.type}`) })}</span>
                                  </li>
                                ))}
                              </ul>
                            ) : null}
                          </div>
                          {row.verifiedAt === null && view.canDecide ? (
                            <OfficerForm
                              testId={`verify-${row.kind}-form`}
                              action={scope.actions.verifySourceOfFunds.bind(null, row.id)}
                              submit={t(`funds.form.submit.${row.kind}`)}
                              submitting={t('funds.form.submitting')}
                              done={t(`funds.form.done.${row.kind}`)}
                              errors={errors}
                              buttonVariant="secondary"
                              fields={[{ kind: 'textarea', name: 'note', label: t('funds.form.note'), hint: t('funds.form.noteHint'), required: t('funds.form.noteRequired'), rows: 3, maxLength: 2000 }]}
                            />
                          ) : null}
                        </div>
                      </IndexCard>
                    </li>
                  ))}
                </ul>
              )}
            </Section>
            )}

            <Section id="screening" title={t('screening.title')} description={t('screening.body')}>
              {view.screenings.length === 0 ? (
                <p className="text-body text-ink-2">{t('screening.none')}</p>
              ) : (
                <ul className="flex flex-col gap-6" data-testid="screenings">
                  {view.screenings.map((row) => (
                    <li key={row.id} className="flex flex-col gap-2 rounded-row border border-line bg-canvas p-4 md:flex-row md:items-center md:justify-between md:gap-6">
                      <div className="flex min-w-0 flex-col gap-1">
                        <p className="text-label text-ink">{listName(t, row.list)}</p>
                        <p className="text-caption font-normal text-ink-2">
                          {formatDateTime(row.at)}. {row.byProvider ? t('screening.byProvider') : t('screening.ownList')}
                        </p>
                        {row.simulated ? <Tag className="self-start" icon={<FlaskConical aria-hidden size={ICON_SIZE.inline} strokeWidth={1.75} className="shrink-0" />}>{c('simulated')}</Tag> : null}
                      </div>
                      <StatusPill size="sm" className="shrink-0 self-start" status={row.result === 'clear' ? 'cleared' : 'hold'} label={row.result === 'clear' ? t('screening.clear') : t('screening.possible', plural(row.matches))} />
                    </li>
                  ))}
                </ul>
              )}
              {view.matches.length > 0 ? (
                <ul className="flex flex-col gap-6" data-testid="party-matches">
                  {view.matches.map((match) => (
                    <li key={`${match.partyId}:${match.listEntryReference}`} className="flex flex-col gap-2 rounded-row border border-line bg-canvas p-4 md:flex-row md:items-center md:justify-between md:gap-6">
                      <p className="min-w-0 text-label font-normal text-ink">{t('screening.match', { party: match.partyName, list: listName(t, match.list), entry: match.entryName })}</p>
                      <div className="flex shrink-0 flex-wrap items-center gap-3">
                        {/* Calls pass: one reading of the call's standing (callStandingView); "Needs a new call" keeps the earlier call visible. */}
                        <CallStandingState t={t} view={callStandingView(match.standing, match.decision?.decision ?? null)} />
                        <Link asChild className="text-label">
                          <NextLink href={review(match.partyId, match.listEntryReference)}>{match.standing.state === 'in_force' ? t('action.open') : t('action.review')}</NextLink>
                        </Link>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : null}
            </Section>

            <Section id="risk" title={t('risk.title')} description={t('risk.body')}>
              {risk === null ? (
                <p className="text-body text-ink-2" data-testid="risk-none">
                  {t('risk.none')}
                </p>
              ) : (
                <IndexCard tab={t('risk.tab')} sector={scope.sector.colour} data-testid="risk-card">
                  <div className="flex flex-col gap-8">
                    <div className="flex max-w-reading flex-col gap-3">
                      <RiskMeter
                        level={risk.rating}
                        labels={{ low: t('risk.level.low'), medium: t('risk.level.medium'), high: t('risk.level.high') }}
                        summary={t('risk.summary', { rating: t(`rating.${risk.rating}`) })}
                        reasonsLabel={t('risk.why')}
                        reasons={meterReasons(
                          [...risk.factors].sort((a, b) => b.weight - a.weight),
                          (factorId) => `#${factorAnchor(factorId)}`,
                          {
                            payment: (evidence) => `${nouns.href(scope.base, evidence.dealId)}#payment-${encodeURIComponent(evidence.paymentId)}`,
                            screening: (evidence) => review(evidence.partyId, evidence.listEntryReference),
                            answer: (evidence) => (evidence.partyId === party.partyId ? '#identity' : `${scope.base}/parties/${encodeURIComponent(evidence.partyId)}#identity`),
                            ownership: () => (view.ownership === null ? null : '#ownership'),
                            report: (evidence) => `${scope.base}/reports/${encodeURIComponent(evidence.reportId)}`,
                            event: (evidence) => (view.events.some((event) => event.hash === evidence.hash) ? `#evidence-${evidence.hash}` : null),
                          },
                          t('risk.toFactor'),
                        )}
                      />
                      {/* Country limits pass: the list's date and what it leaves out, beside a country reason; and a rating the list has moved past. */}
                      {risk.countryList !== null && risk.factors.some((factor) => factor.country) ? <CountryListLimits t={t} view={risk.countryList} /> : null}
                      {risk.reassessment !== null ? <ReassessmentNotice t={t} reason={risk.reassessment} /> : null}
                      <p className="text-caption font-normal text-ink-2">
                        {t('risk.score', { score: formatNumber(risk.score), cap: formatNumber(risk.cap), medium: formatNumber(risk.thresholds.medium), high: formatNumber(risk.thresholds.high) })}
                      </p>
                      <p className="text-caption font-normal text-ink-2">{t('risk.assessed', { date: formatDateTime(risk.assessedAt), pack: risk.packVersion, engine: risk.engineVersion })}</p>
                    </div>
                    <div className="flex flex-col gap-3">
                      <h3 className="text-label text-ink">{t('risk.factors', plural(risk.factors.length))}</h3>
                      {risk.factors.length === 0 ? (
                        <p className="text-body text-ink-2">{t('risk.noFactors')}</p>
                      ) : (
                        <ol className="flex flex-col gap-4" data-testid="risk-factors">
                          {risk.factors.map((factor) => (
                            <li key={factor.factorId} id={factorAnchor(factor.factorId)} className="flex scroll-mt-24 flex-col gap-2 border-t border-line pt-4 target:outline-2 target:outline-offset-4 target:outline-cobalt-500" data-factor={factor.factorId}>
                              <div className="flex items-start justify-between gap-4">
                                <p className="min-w-0 text-body text-ink">{factor.reason}</p>
                                <span className="shrink-0 font-mono text-label tabular-nums text-ink" data-testid="factor-weight">
                                  {t('risk.weight', { weight: formatNumber(factor.weight) })}
                                </span>
                              </div>
                              {factor.officerOnly ? <Tag className="self-start" icon={<Lock aria-hidden size={ICON_SIZE.inline} strokeWidth={1.75} className="shrink-0" />}>{t('risk.officerOnly')}</Tag> : null}
                              {factor.source ? <SourceCite t={t} source={factor.source} /> : <p className="text-caption font-normal text-ink-2">{t('source.missing')}</p>}
                            </li>
                          ))}
                        </ol>
                      )}
                      <p className="max-w-reading text-caption font-normal text-ink-2">{t('risk.weightsNote')}</p>
                    </div>
                  </div>
                </IndexCard>
              )}
              {view.canPrepare ? (
                <details className="group rounded-row border border-line bg-canvas p-4" data-testid="assess-risk" data-observations={packView === null ? "console" : "pack"}>
                  <summary className="cursor-pointer text-label text-cobalt-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt-500">{t(risk === null ? 'risk.form.open' : 'risk.form.openAgain')}</summary>
                  <div className="pt-6">
                    <OfficerForm
                      testId="assess-risk-form"
                      action={scope.actions.assessPartyRisk.bind(null, party.partyId, deal?.dealId ?? null)}
                      submit={t('risk.form.submit')}
                      submitting={t('risk.form.submitting')}
                      done={t('risk.form.done')}
                      errors={errors}
                      buttonVariant="secondary"
                      intro={<p className="text-body text-ink-2">{t('risk.form.body')}</p>}
                      fields={[
                        { kind: 'radio', name: 'onboardingChannel', label: t('risk.form.channel'), options: [{ value: 'face_to_face', label: t('risk.form.channelOption.face_to_face') }, { value: 'non_face_to_face', label: t('risk.form.channelOption.non_face_to_face') }] },
                        { kind: 'radio', name: 'pep', label: t('risk.form.pep'), hint: t('risk.form.pepHint'), defaultValue: 'none', options: PEP.map((value) => ({ value, label: t(`risk.form.pepOption.${value}`) })) },
                        { kind: 'checkboxes', name: 'observations', label: t('risk.form.observations'), hint: t('risk.form.observationsHint'), options: observationOptions },
                      ]}
                    />
                  </div>
                </details>
              ) : null}
            </Section>

            {enhanced.required || enhanced.recorded.length > 0 ? (
              <Section id="enhanced" title={t('enhanced.title')} description={enhanced.required ? nouns.enhancedRequired : t('enhanced.body')}>
                {enhanced.rule && enhanced.required ? (
                  <div className="flex flex-col gap-1">
                    <p className="max-w-reading text-label font-normal text-ink">{enhanced.rule.text}</p>
                    <SourceCite t={t} source={enhanced.rule.source} />
                  </div>
                ) : null}
                <ul className="flex flex-col gap-6" data-testid="enhanced-checklist">
                  <li className="flex flex-col gap-2 rounded-row border border-line bg-canvas p-4" data-check="recorded" data-done={enhanced.recorded.length > 0 ? 'true' : 'false'}>
                    <div className="flex items-start gap-3">
                      {enhanced.recorded.length > 0 ? <CircleCheck aria-hidden size={20} strokeWidth={1.75} className="shrink-0 text-cleared-700" /> : <CircleDashed aria-hidden size={20} strokeWidth={1.75} className="shrink-0 text-ink-2" />}
                      <div className="flex min-w-0 flex-col gap-1">
                        <p className="text-label text-ink">{t('enhanced.atLeastOne')}</p>
                        <p className="text-caption font-normal text-ink-2">{enhanced.recorded.length > 0 ? t('enhanced.done') : t('enhanced.open')}</p>
                      </div>
                    </div>
                  </li>
                  {enhanced.measures.map((measure) => (
                    <li key={measure.checkId} className="flex flex-col gap-2 rounded-row border border-line bg-canvas p-4" data-check={measure.checkId} data-done={measure.done ? 'true' : 'false'}>
                      <div className="flex items-start gap-3">
                        {measure.done ? <CircleCheck aria-hidden size={20} strokeWidth={1.75} className="shrink-0 text-cleared-700" /> : <CircleDashed aria-hidden size={20} strokeWidth={1.75} className="shrink-0 text-ink-2" />}
                        <div className="flex min-w-0 flex-col gap-1">
                          <p className="text-label font-normal text-ink">{measure.text}</p>
                          <p className="text-caption font-normal text-ink-2">{measure.done ? t('enhanced.done') : t('enhanced.open')}</p>
                          <SourceCite t={t} source={measure.source} />
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
                {enhanced.recorded.length > 0 ? (
                  <ul className="flex flex-col gap-6" data-testid="enhanced-recorded">
                    {enhanced.recorded.map((row) => (
                      <li key={row.id} className="flex flex-col gap-1 rounded-row border border-line bg-canvas p-4">
                        <p className="text-label break-words text-ink">{row.measure}</p>
                        <p className="text-body break-words text-ink-2">{row.finding}</p>
                        <p className="text-caption font-normal text-ink-2">{t('enhanced.recordedBy', { name: actorName(t, row.recordedBy), date: formatDateTime(row.at) })}</p>
                      </li>
                    ))}
                  </ul>
                ) : null}
                {view.canPrepare ? (
                  <OfficerForm
                    testId="enhanced-check-form"
                    action={scope.actions.recordEnhancedCheck.bind(null, party.partyId)}
                    card={{ title: t('enhanced.form.title'), description: t('enhanced.form.body') }}
                    submit={t('enhanced.form.submit')}
                    submitting={t('enhanced.form.submitting')}
                    done={t('enhanced.form.done')}
                    errors={errors}
                    fields={[
                      { kind: 'text', name: 'measure', label: t('enhanced.form.measure'), hint: t('enhanced.form.measureHint'), required: t('enhanced.form.measureRequired'), maxLength: 500 },
                      { kind: 'textarea', name: 'finding', label: t('enhanced.form.finding'), required: t('enhanced.form.findingRequired'), rows: 3, maxLength: 4000 },
                    ]}
                  />
                ) : null}
                {wealthOpen && !wealthRecorded && view.canPrepare ? (
                  <OfficerForm
                    testId="wealth-form"
                    action={scope.actions.recordSourceOfWealth.bind(null, party.partyId, deal?.dealId ?? null)}
                    card={{ title: t('wealth.title'), description: t('wealth.body') }}
                    submit={t('wealth.submit')}
                    submitting={t('wealth.submitting')}
                    done={t('wealth.done')}
                    errors={errors}
                    fields={[
                      { kind: 'select', name: 'sourceType', label: t('wealth.type'), placeholder: t('wealth.typePlaceholder'), required: t('wealth.typeRequired'), options: SOURCE_TYPES.map((value) => ({ value, label: t(`funds.type.${value}`) })) },
                      { kind: 'textarea', name: 'description', label: t('wealth.description'), hint: t('wealth.descriptionHint'), required: t('wealth.descriptionRequired'), rows: 3, maxLength: 2000 },
                    ]}
                  />
                ) : null}
              </Section>
            ) : null}

            <Section id="missing" title={t('missing.title')} description={view.missing.length === 0 ? undefined : t('missing.body')}>
              {view.missing.length === 0 && view.toAssess.length === 0 ? (
                <p className="text-body text-ink-2">{t('missing.none')}</p>
              ) : (
                <ul className="flex flex-col gap-4" data-testid="missing">
                  {[...view.missing, ...view.toAssess].map((item) => (
                    <li key={`${item.checkId}:${item.text}`} className="flex flex-col gap-1">
                      <p className="text-body text-ink">{item.text}</p>
                      <SourceCite t={t} source={item.source} />
                    </li>
                  ))}
                </ul>
              )}
            </Section>

            <ProviderPanel scope={scope} partyId={party.partyId} returnPath={here} />

            <RetentionPanel scope={scope} subjectType="party" subjectId={party.partyId} />

            {/* A buyer file is the brokerage's (a file a developer may be shown); no other sector issues one. */}
            {nouns.kind === 'brokerage' ? <BuyerFilePanel scope={scope} partyId={party.partyId} /> : null}

            {raise}
          </div>

          <aside className="flex min-w-0 flex-col gap-4 lg:col-span-4" aria-labelledby="spine-title">
            <h2 id="spine-title" className="text-card text-ink">
              {t('spine.title')}
            </h2>
            <RecordSpine t={t} events={view.events.map((event) => ({ ...event, summary: nouns.spineSummary(event) }))} />
          </aside>
        </div>
      </div>
    )
  }
}
