import { ICON_SIZE, IndexCard, Link, PageHeader, RiskMeter, StatusPill } from '@identlayer/ui'
import { ChevronDown, CircleCheck, CircleDashed, CircleHelp, Flag, Lock } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import NextLink from 'next/link'
import { notFound } from 'next/navigation'
import { OfficerForm } from '@/components/console/OfficerForm'
import { PartyCountriesForm } from '@/components/console/PartyCountriesForm'
import { countryLabel } from '@/components/workspace/countryFields'
import { factorAnchor, meterReasons } from '@/components/console/riskEvidence'
import { CountryListLimits, ReassessmentNotice } from '@/components/console/countryList'
import { actorName, formErrors, RatingTag, RecordSpine, SourceCite, SubjectStatus } from '@/components/console/parts'
import {
  EngagementSource,
  IdentityTag,
  loadEngagementWorkspace,
  orNotFound,
  OutcomePill,
  ScreenedTag,
  sectorWords,
  serviceLabel,
  Tag,
  WorkspaceClosed,
  type SectorT,
} from '@/components/sectors/engagement'
import { FormDisclosure, Section } from '@/components/workspace/parts'
import { formatDateTime, formatNumber, plural } from '@/i18n/format'
import { homePathFor } from '@/server/access'
import { getPageContext } from '@/server/context'
import { engagementForOfficer, type OfficerEngagementView } from '@/server/usecases'
import { engagementOutcomeForStaff } from '@identlayer/core'
import { assessRiskAction, confirmControlAction, decideEngagementAction, flagEngagementSuspicionAction, recordPartyCountryAction, recordRedFlagAction } from '../actions'
import { RecordSuspense } from '@/components/shell/RecordSuspense'

export const dynamic = 'force-dynamic'

const DECISION_STATUS = { proceed: 'cleared', proceed_after_enhanced_checks: 'cleared', decline: 'declined', exit_relationship: 'declined', hold: 'hold' } as const
const icon16 = { 'aria-hidden': true, size: ICON_SIZE.inline, strokeWidth: 1.75, className: 'shrink-0' } as const

type Route = OfficerEngagementView['reporting']['officerRaised'][number]

function Deadline({ t, deadline }: { t: SectorT; deadline: Route['deadline'] }) {
  if (deadline.kind === 'without_delay') return <Tag tone="hold" icon={<CircleDashed {...icon16} />}>{t('officer.deadline.without_delay')}</Tag>
  if (deadline.kind === 'business_days') return <Tag tone="hold" icon={<CircleDashed {...icon16} />}>{t('officer.deadline.business_days', plural(deadline.days))}</Tag>
  return <Tag icon={<CircleHelp {...icon16} />}>{t('officer.deadline.not_confirmed')}</Tag>
}

/** One report the pack names: what it is, its deadline and where each is stated, and every other period the sources give. */
function RouteCard({ t, route }: { t: SectorT; route: Route }) {
  return (
    <li className="flex flex-col gap-3 rounded-row border border-line bg-canvas p-4" data-route={route.reportType}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-label text-ink">{route.name}</span>
        <Deadline t={t} deadline={route.deadline} />
      </div>
      {route.deadline.kind === 'business_days' ? <p className="text-label font-normal text-ink-2">{t(`officer.deadline.from.${route.deadline.from}`)}</p> : null}
      <p className="max-w-reading text-body text-ink-2">{route.description}</p>
      {route.platform === null ? null : <p className="text-caption font-normal text-ink-2">{t('officer.platform', { name: route.platform.name })}</p>}
      <EngagementSource t={t} source={route.source} />
      {route.deadline.kind === 'not_confirmed' && route.deadline.openQuestions.length > 0 ? (
        <p className="text-caption font-normal text-ink-2">{t('officer.deadline.openQuestions', { list: route.deadline.openQuestions.join(', ') })}</p>
      ) : null}
      {route.deadlineSource === null ? null : (
        <div className="flex flex-col gap-1">
          <p className="text-caption text-ink">{t('officer.deadline.source')}</p>
          <EngagementSource t={t} source={route.deadlineSource} />
        </div>
      )}
      {route.otherDeadlines.length === 0 ? null : (
        <details className="group">
          <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-control text-label text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt-500 md:min-h-10 [&::-webkit-details-marker]:hidden">
            <ChevronDown aria-hidden size={ICON_SIZE.inline} strokeWidth={1.75} className="shrink-0 transition-transform group-open:rotate-180" />
            {t('officer.deadline.others')}
          </summary>
          <ul className="mt-3 flex flex-col gap-3">
            {route.otherDeadlines.map((item, index) => (
              <li key={index} className="flex flex-col gap-1 border-s border-line ps-4">
                <p className="max-w-reading text-body text-ink">{item.text}</p>
                <EngagementSource t={t} source={item.source} />
              </li>
            ))}
          </ul>
        </details>
      )}
    </li>
  )
}

/**
 * One engagement as the officer reads it: the covered service and the pack's
 * steps for it, the client and owners with their checks and possible
 * matches, the pack's red flags and risk factors, the decision, and the
 * reporting path. Only officers reach this page; every action on it is the
 * named officer's.
 */
export default async function OfficerEngagementPage({ params }: { params: Promise<{ id: string }> }) {
  const page = await getPageContext('console')
  if (page === null) return null
  const workspace = await loadEngagementWorkspace(page.ctx)
  if (workspace === null) return <WorkspaceClosed home={homePathFor(page.user)} />
  const { id } = await params
  const view = await orNotFound(engagementForOfficer(page.ctx, { engagementId: id }))
  if (view === null) notFound()

  return (
    <RecordSuspense>
      {async () => {
        const t = await sectorWords(workspace.packId)
        const c = await getTranslations('console')
        const common = await getTranslations('common')
        const errors = formErrors(c)
        const engagementId = view.engagement.engagementId
        const client = view.parties[0] ?? null
        const rating = view.risk.assessment?.rating ?? null
        const shownRating = rating === 'low' || rating === 'medium' || rating === 'high' ? rating : null
        const proceedKind = view.proceed.rating === 'high' ? 'proceed_after_enhanced_checks' : 'proceed'
        const proceedOpen = (view.proceed.officerMayChoose as readonly string[]).includes(proceedKind)
        const finished = view.engagement.status === 'cleared' || view.engagement.status === 'declined'

        return (
          <div className="flex flex-col gap-16" data-testid="officer-engagement" data-pack={workspace.packId}>
            <div className="flex flex-col gap-4">
              <Link asChild quiet className="self-start text-label">
                <NextLink href="/provider/officer">{t('officer.back')}</NextLink>
              </Link>
              <PageHeader title={view.engagement.title} subtitle={serviceLabel(t, view.service.id)} action={<SubjectStatus t={c} status={view.engagement.status} size="md" />} />
              <p className="flex max-w-reading items-start gap-2 text-label font-normal text-ink-2">
                <Lock {...icon16} />
                <span>{t('officer.officerOnly')}</span>
              </p>
              <p className="flex flex-wrap items-center gap-2 text-label font-normal text-ink-2">
                {t('officer.staffView')} <OutcomePill t={t} outcome={engagementOutcomeForStaff(view.engagement.status)} />
              </p>
            </div>

            <div className="grid gap-16 lg:grid-cols-12 lg:gap-6">
              <div className="flex min-w-0 flex-col gap-16 lg:col-span-8">
                <Section id="service" title={t('service.label')}>
                  <IndexCard tab={serviceLabel(t, view.service.id)} sector={view.sector}>
                    <div className="flex flex-col gap-3">
                      <p className="max-w-reading text-body text-ink">{view.service.text}</p>
                      <EngagementSource t={t} source={view.service.source} />
                    </div>
                  </IndexCard>
                </Section>

                <Section id="parties" title={t('officer.partiesTitle')}>
                  <ul className="flex flex-col gap-6" data-testid="officer-parties">
                    {view.parties.map((party) => (
                      <li key={party.partyId} id={`party-${encodeURIComponent(party.partyId)}`} className="flex scroll-mt-24 flex-col gap-3 rounded-row border border-line bg-canvas p-4">
                        <div className="flex flex-col gap-1">
                          <p className="text-label break-words text-ink">{party.name}</p>
                          <p className="text-caption font-normal text-ink-2">
                            {t(`kind.${party.kind}`)}
                            {party.role === null ? null : ` · ${t.has(`role.${party.role}` as never) ? t(`role.${party.role}` as never) : party.role}`}
                            {party.ownershipPercent === null ? null : ` · ${t('detail.ownership', { percent: formatNumber(party.ownershipPercent) })}`}
                            {party.isNominee ? ` · ${t('detail.nominee')}` : null}
                          </p>
                          {party.beneficiaryClass === null ? null : (
                            <p className="text-body break-words text-ink" data-testid="beneficiary-class">
                              {t('officer.beneficiaryClass', { group: party.beneficiaryClass })}
                            </p>
                          )}
                          {/* Countries pass: as recorded, and correctable below. */}
                          <p className="text-caption font-normal text-ink-2" data-testid="party-countries-recorded">
                            {common('country.residence')}: {countryLabel(party.residenceCountry, common('country.none'))}
                            {party.kind === 'individual' ? ` · ${common('country.nationality')}: ${countryLabel(party.nationalityCountry, common('country.none'))}` : null}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <IdentityTag t={t} identity={party.identity} />
                          <ScreenedTag t={t} screened={party.screened} />
                          <Tag tone={party.undecidedMatches > 0 ? 'hold' : 'plain'} icon={<CircleDashed {...icon16} />} data-testid="possible-matches">
                            {t('officer.possibleMatches', plural(party.possibleMatches))}
                          </Tag>
                        </div>
                        <Link asChild inline className="self-start text-label">
                          <NextLink href={`/console/parties/${encodeURIComponent(party.partyId)}`}>{t('officer.openParty')}</NextLink>
                        </Link>
                        {view.canPrepare ? <PartyCountriesForm kind={party.kind} action={recordPartyCountryAction.bind(null, party.partyId)} /> : null}
                      </li>
                    ))}
                  </ul>
                </Section>

                <Section id="controls" title={t('officer.controlsTitle')} description={t('officer.controlsDescription')}>
                  {view.controls.length === 0 ? (
                    <p className="text-body text-ink-2">{t('officer.controlsEmpty')}</p>
                  ) : (
                    <ul className="flex flex-col gap-6" data-testid="controls">
                      {view.controls.map((control) => (
                        <li key={control.id} className="flex flex-col gap-3 rounded-row border border-line bg-canvas p-4" data-control={control.id}>
                          <div className="flex flex-wrap items-center gap-2">
                            {control.confirmed === null ? (
                              <Tag icon={<CircleDashed {...icon16} />}>{t('officer.notConfirmedYet')}</Tag>
                            ) : (
                              <Tag tone="cleared" icon={<CircleCheck {...icon16} />}>
                                {t('officer.confirmed', { name: actorName(c, control.confirmed.by), date: formatDateTime(control.confirmed.at) })}
                              </Tag>
                            )}
                            {control.strength === null ? null : <Tag icon={<CircleDashed {...icon16} />}>{t(`officer.strength.${control.strength}`)}</Tag>}
                          </div>
                          <p className="max-w-reading text-body text-ink">{control.text}</p>
                          <EngagementSource t={t} source={control.source} />
                          {control.confirmed !== null ? <p className="max-w-reading text-label font-normal break-words text-ink-2">{control.confirmed.note}</p> : null}
                          {control.confirmed === null && view.canDecide ? (
                            <FormDisclosure label={t('officer.confirm')} plain>
                              <OfficerForm
                                action={confirmControlAction.bind(null, engagementId, control.id)}
                                submit={t('officer.confirm')}
                                submitting={t('officer.confirming')}
                                done={t('officer.confirmDone')}
                                errors={errors}
                                buttonVariant="secondary"
                                fields={[{ kind: 'textarea', name: 'note', label: t('officer.confirmNote'), required: t('officer.confirmNoteRequired'), rows: 3, maxLength: 4000 }]}
                              />
                            </FormDisclosure>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  )}
                </Section>

                <Section id="red-flags" title={t('officer.redFlagsTitle')} description={t('officer.redFlagsDescription')}>
                  {view.redFlags.recorded.length === 0 ? (
                    <p className="text-body text-ink-2" data-testid="red-flags-empty">{t('officer.recordedEmpty')}</p>
                  ) : (
                    <ul className="flex flex-col gap-6" data-testid="red-flags-recorded">
                      {view.redFlags.recorded.map((item) => (
                        <li key={item.flagId} className="flex flex-col gap-2 rounded-row border border-line bg-canvas p-4" data-flag={item.flagId}>
                          <p className="flex items-start gap-2 text-label text-ink">
                            <Flag {...icon16} />
                            <span className="break-words">{item.text}</span>
                          </p>
                          <EngagementSource t={t} source={item.source} />
                          {item.entries.map((entry) => (
                            <div key={entry.id} id={`record-${encodeURIComponent(entry.id)}`} className="flex scroll-mt-24 flex-col gap-1 border-s border-line ps-4">
                              <p className="max-w-reading text-body break-words text-ink">{entry.note}</p>
                              <p className="text-caption font-normal text-ink-2">{t('officer.recordedBy', { name: actorName(c, entry.by), date: formatDateTime(entry.at) })}</p>
                            </div>
                          ))}
                        </li>
                      ))}
                    </ul>
                  )}
                  {view.canDecide ? (
                    <FormDisclosure label={t('officer.recordFlag')} testId="record-red-flag">
                      <OfficerForm
                        testId="red-flag-form"
                        action={recordRedFlagAction.bind(null, engagementId)}
                        submit={t('officer.recordFlag')}
                        submitting={t('officer.recordingFlag')}
                        done={t('officer.flagDone')}
                        errors={errors}
                        fields={[
                          {
                            kind: 'pick',
                            name: 'flagId',
                            label: t('officer.flagChoice'),
                            required: t('officer.flagRequired'),
                            options: view.redFlags.groups.flatMap((group) => group.flags.map((flag) => ({ value: flag.id, label: flag.text, group: group.group }))),
                            words: { search: t('officer.flagSearch'), searchHint: t('officer.flagSearchHint'), shown: t('officer.flagShown'), noMatch: t('officer.flagNoMatch') },
                          },
                          { kind: 'textarea', name: 'note', label: t('officer.flagNote'), required: t('officer.flagNoteRequired'), rows: 3, maxLength: 4000 },
                        ]}
                      />
                    </FormDisclosure>
                  ) : null}
                  <details className="group">
                    <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-control text-label text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt-500 md:min-h-10 [&::-webkit-details-marker]:hidden">
                  <ChevronDown aria-hidden size={ICON_SIZE.inline} strokeWidth={1.75} className="shrink-0 transition-transform group-open:rotate-180" />
                  {t('officer.allFlags')}</summary>
                    <div className="mt-4 flex flex-col gap-6">
                      {view.redFlags.groups.map((group) => (
                        <div key={`${group.category}-${group.group}`} className="flex flex-col gap-2">
                          <h3 className="text-label text-ink">{group.group}</h3>
                          <ul className="flex flex-col gap-3">
                            {group.flags.map((flag) => (
                              <li key={flag.id} className="flex flex-col gap-1">
                                <p className="max-w-reading text-body text-ink">{flag.text}</p>
                                <EngagementSource t={t} source={flag.source} />
                              </li>
                            ))}
                          </ul>
                        </div>
                      ))}
                    </div>
                  </details>
                </Section>

                <Section id="risk" title={t('officer.riskTitle')} description={t('officer.riskDescription')}>
                  <div className="flex flex-col gap-4 rounded-index border border-line bg-canvas p-6 md:p-7" data-testid="risk">
                    {view.risk.assessment === null || shownRating === null ? (
                      <>
                        <div className="flex flex-wrap items-center gap-3">
                          <RatingTag t={c} rating={shownRating} />
                        </div>
                        <p className="text-body text-ink-2">{t('officer.riskNone')}</p>
                      </>
                    ) : (
                      <>
                        {/* The risk meter (brief 6.7): officer-only, as the whole page is. Each of the top three reasons links to the record behind it, or to its factor row below, saying so. */}
                        <div className="flex max-w-reading flex-col gap-3" data-testid="risk-meter" data-level={shownRating}>
                          <RiskMeter
                            level={shownRating}
                            labels={{ low: c('risk.level.low'), medium: c('risk.level.medium'), high: c('risk.level.high') }}
                            summary={c('risk.summary', { rating: c(`rating.${shownRating}`) })}
                            reasonsLabel={c('risk.why')}
                            reasons={meterReasons(
                              [...view.risk.assessment.reasons].sort((a, b) => b.weight - a.weight),
                              (factorId) => `#${factorAnchor(factorId)}`,
                              {
                                answer: (evidence) => (view.parties.some((party) => party.partyId === evidence.partyId) ? `#party-${encodeURIComponent(evidence.partyId)}` : null),
                                screening: (evidence) => (view.parties.some((party) => party.partyId === evidence.partyId) ? `#party-${encodeURIComponent(evidence.partyId)}` : null),
                                ownership: () => '#parties',
                                record: (evidence) => (view.redFlags.recorded.some((item) => item.entries.some((entry) => entry.id === evidence.entryId)) ? `#record-${encodeURIComponent(evidence.entryId)}` : null),
                                report: (evidence) => (view.reporting.reports.some((report) => report.id === evidence.reportId) ? `#report-${encodeURIComponent(evidence.reportId)}` : null),
                                event: (evidence) => (view.events.some((event) => event.hash === evidence.hash) ? `#evidence-${evidence.hash}` : null),
                              },
                              c('risk.toFactor'),
                            )}
                          />
                          {/* Country limits pass: the list's date and limits beside a country reason, and a rating the list has moved past. */}
                          {view.risk.assessment.countryList !== null ? <CountryListLimits t={c} view={view.risk.assessment.countryList} /> : null}
                          {view.risk.assessment.reassessment !== null ? <ReassessmentNotice t={c} reason={view.risk.assessment.reassessment} /> : null}
                          <span className="text-caption font-normal text-ink-2">{t('officer.riskScore', { score: formatNumber(view.risk.assessment.score) })}</span>
                        </div>
                        <div className="flex flex-col gap-2">
                          <h3 className="text-label text-ink">{t('officer.riskReasons')}</h3>
                          <ul className="flex flex-col gap-3" data-testid="risk-factors">
                            {view.risk.assessment.reasons.map((reason, index) => (
                              <li key={`${reason.factorId}-${index}`} id={factorAnchor(reason.factorId)} className="flex scroll-mt-24 flex-col gap-1 target:outline-2 target:outline-offset-4 target:outline-cobalt-500" data-factor={reason.factorId}>
                                <p className="flex flex-wrap items-center gap-2 text-body text-ink">
                                  <span>{reason.reason}</span>
                                  {reason.officerOnly ? <Tag icon={<Lock {...icon16} />}>{t('officer.officerOnlyReason')}</Tag> : null}
                                </p>
                                <SourceCite t={c} source={reason.source} />
                              </li>
                            ))}
                          </ul>
                        </div>
                      </>
                    )}
                    {view.canPrepare && client !== null ? (
                      <FormDisclosure label={t('officer.assess')} plain testId="assess-risk">
                        <OfficerForm
                          action={assessRiskAction.bind(null, engagementId)}
                          submit={t('officer.assess')}
                          submitting={t('officer.assessing')}
                          done={t('officer.assessDone')}
                          errors={errors}
                          buttonVariant="secondary"
                          fields={[{ kind: 'checkboxes', name: 'observations', label: t('officer.observations'), options: view.risk.observations.map((item) => ({ value: item.code, label: item.reason })) }]}
                        />
                      </FormDisclosure>
                    ) : null}
                  </div>
                  <details className="group">
                    <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-control text-label text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt-500 md:min-h-10 [&::-webkit-details-marker]:hidden">
                  <ChevronDown aria-hidden size={ICON_SIZE.inline} strokeWidth={1.75} className="shrink-0 transition-transform group-open:rotate-180" />
                  {t('officer.factorsTitle')}</summary>
                    <ul className="mt-4 flex flex-col gap-3">
                      {view.risk.factors.map((factor) => (
                        <li key={factor.id} className="flex flex-col gap-1">
                          <p className="flex flex-wrap items-center gap-2 text-body text-ink">
                            <span>{factor.reason}</span>
                            {factor.officerOnly ? <Tag icon={<Lock {...icon16} />}>{t('officer.officerOnlyReason')}</Tag> : null}
                          </p>
                          <EngagementSource t={t} source={factor.source} />
                        </li>
                      ))}
                    </ul>
                  </details>
                </Section>

                <Section id="decision" title={t('officer.decisionTitle')} description={t('officer.decisionBody')}>
                  {view.proceed.blockers.length > 0 ? (
                    <div className="flex flex-col gap-2">
                      <h3 className="text-label text-ink">{t('officer.blockers')}</h3>
                      <ul className="flex list-disc flex-col gap-1 ps-4 text-body text-ink-2">
                        {view.proceed.blockers.map((blocker) => (
                          <li key={blocker}>{blocker}</li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                  {view.decisions.length === 0 ? (
                    <p className="text-body text-ink-2">{t('officer.decisionsEmpty')}</p>
                  ) : (
                    <ol className="flex flex-col gap-6" data-testid="decision-history">
                      {view.decisions.map((row) => (
                        <li key={row.id} className="flex flex-col gap-2 rounded-row border border-line bg-canvas p-4">
                          <div className="flex flex-wrap items-center gap-3">
                            <StatusPill size="sm" status={DECISION_STATUS[row.decision as keyof typeof DECISION_STATUS] ?? 'progress'} label={c(`decisions.kind.${row.decision as keyof typeof DECISION_STATUS}`)} />
                            <span className="text-caption font-normal text-ink-2">{c('decisions.by', { name: actorName(c, row.by), date: formatDateTime(row.at) })}</span>
                          </div>
                          <p className="max-w-reading text-body break-words text-ink">{row.reason}</p>
                        </li>
                      ))}
                    </ol>
                  )}
                  {view.canDecide && !finished ? (
                    <OfficerForm
                      testId="decision-form"
                      action={decideEngagementAction.bind(null, engagementId)}
                      card={{ title: c('decision.form.title'), description: t('officer.decisionBody') }}
                      submit={c('decision.form.submit')}
                      submitting={c('decision.form.submitting')}
                      done={c('decision.form.done')}
                      errors={errors}
                      fields={[
                        {
                          kind: 'radio',
                          name: 'decision',
                          label: c('decision.form.decision'),
                          required: c('decision.form.decisionRequired'),
                          options: [
                            { value: proceedKind, label: c(`decisions.kind.${proceedKind}`), disabled: !proceedOpen },
                            { value: 'decline', label: c('decisions.kind.decline') },
                            { value: 'hold', label: c('decisions.kind.hold') },
                          ],
                        },
                        { kind: 'textarea', name: 'reason', label: c('decision.form.reason'), hint: c('decision.form.reasonHint'), required: c('decision.form.reasonRequired'), maxLength: 8000 },
                      ]}
                    />
                  ) : null}
                </Section>

                <Section id="reporting" title={t('officer.reportingTitle')} description={t('officer.reportingDescription')}>
                  <div className="flex flex-col gap-4" data-testid="reporting">
                    <h3 className="text-label text-ink">{t('officer.raisedByOfficer')}</h3>
                    <ul className="flex flex-col gap-6">
                      {view.reporting.officerRaised.map((route) => (
                        <RouteCard key={route.reportType} t={t} route={route} />
                      ))}
                    </ul>
                    {view.reporting.fromChecks.length > 0 ? (
                      <>
                        <h3 className="text-label text-ink">{t('officer.fromChecks')}</h3>
                        <ul className="flex flex-col gap-6">
                          {view.reporting.fromChecks.map((route) => (
                            <RouteCard key={route.reportType} t={t} route={route} />
                          ))}
                        </ul>
                      </>
                    ) : null}
                    {view.reporting.carveOut === null ? null : (
                      <IndexCard tab={t('officer.carveOutTitle')} sector={view.sector} data-testid="carve-out">
                        <div className="flex flex-col gap-3">
                          {view.reporting.carveOut.statements.map((statement) => (
                            <div key={statement.id} className="flex flex-col gap-1">
                              <p className="max-w-reading text-body text-ink">{statement.text}</p>
                              <EngagementSource t={t} source={statement.source} />
                            </div>
                          ))}
                          <p className="text-label font-normal text-ink-2">{t('officer.carveOutNote', { number: String(view.reporting.carveOut.openQuestion) })}</p>
                        </div>
                      </IndexCard>
                    )}
                    <h3 className="text-label text-ink">{t('officer.reportsTitle')}</h3>
                    {view.reporting.reports.length === 0 ? (
                      <p className="text-body text-ink-2">{t('officer.reportsEmpty')}</p>
                    ) : (
                      <ul className="flex flex-col gap-2" data-testid="engagement-reports">
                        {view.reporting.reports.map((report) => (
                          <li key={report.id} id={`report-${encodeURIComponent(report.id)}`} className="scroll-mt-24">
                            <Link asChild inline className="text-label">
                              <NextLink href={`/console/reports/${encodeURIComponent(report.id)}`}>
                                {t('officer.reportStatus', { type: report.type, status: c(`reports.status.${report.status as 'draft'}`) })}
                              </NextLink>
                            </Link>
                          </li>
                        ))}
                      </ul>
                    )}
                    {view.canDecide && client !== null ? (
                      <FormDisclosure label={t('officer.raiseReport')} testId="raise-report">
                        <OfficerForm
                          action={flagEngagementSuspicionAction.bind(null, engagementId, client.partyId)}
                          submit={t('officer.raiseReport')}
                          submitting={t('officer.raisingReport')}
                          done={t('officer.raiseDone')}
                          errors={errors}
                          fields={[
                            { kind: 'radio', name: 'reportType', label: t('officer.reportType'), required: t('officer.reportTypeRequired'), options: view.reporting.officerRaised.map((route) => ({ value: route.reportType, label: route.name })) },
                            { kind: 'textarea', name: 'reason', label: t('officer.reportReason'), required: t('officer.reportReasonRequired'), rows: 4, maxLength: 8000 },
                          ]}
                        />
                      </FormDisclosure>
                    ) : null}
                  </div>
                </Section>
              </div>

              <aside className="flex min-w-0 flex-col gap-4 lg:col-span-4" aria-labelledby="spine-title">
                <h2 id="spine-title" className="text-card text-ink">
                  {t('officer.historyTitle')}
                </h2>
                <RecordSpine t={c} events={view.events} />
              </aside>
            </div>
          </div>
        )
      }}
    </RecordSuspense>
  )
}
