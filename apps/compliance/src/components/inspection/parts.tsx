import { ICON_SIZE, Hash, IndexCard, Link, RowCard, StatusPill, type Status } from '@identlayer/ui'
import { CircleCheck, CircleDashed, FileText, Gauge, Lock } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import NextLink from 'next/link'
import type { ReactNode } from 'react'
import { Facts, Section, Tag } from '@/components/console/parts'
import { formatAmount, formatDate, formatDateTime, formatNumber, formatShortDate } from '@/i18n/format'
import type { InspectionCite, InspectionIndex, InspectionPackSummary, ListLabel } from '@/server/usecases'

export type InspectionT = Awaited<ReturnType<typeof getTranslations<'inspection'>>>
export type CommonT = Awaited<ReturnType<typeof getTranslations<'common'>>>
export type ProgrammeT = Awaited<ReturnType<typeof getTranslations<'programme'>>>

const ICON = { 'aria-hidden': true, size: 20, strokeWidth: 1.75, className: 'shrink-0' } as const
const SMALL_ICON = { 'aria-hidden': true, size: ICON_SIZE.inline, strokeWidth: 1.75, className: 'shrink-0' } as const

/* Words ------------------------------------------------------------------- */

export function periodText(t: InspectionT, period: { from: string; to: string }): string {
  return t('period.range', { from: formatDate(period.from), to: formatDate(period.to) })
}

/** The period with short dates ("1 Dec 2026 to 10 Dec 2026"), for the dense table, where the long form wrapped to five lines at 390. */
export function periodShortText(t: InspectionT, period: { from: string; to: string }): string {
  return t('period.range', { from: formatShortDate(period.from), to: formatShortDate(period.to) })
}

export function dealText(c: CommonT, deal: { community: string | null; unit: string | null } | null, none: string): string {
  if (deal === null) return none
  if (deal.community !== null && deal.unit !== null) return c('deal.title', { community: deal.community, unit: deal.unit })
  return deal.community ?? c('deal.untitled')
}

export function citeText(t: InspectionT, cite: InspectionCite | null): string | null {
  if (cite === null) return null
  if (cite.kind === 'requirement') return t('cite.requirement', { id: cite.id })
  return cite.openQuestion === null ? t('cite.notConfirmed') : t('cite.notConfirmedQuestion', { number: String(cite.openQuestion) })
}

function listText(t: InspectionT, label: ListLabel): string {
  if (label.kind === 'pack') return label.name
  if (label.kind === 'provider') return t('list.provider', { provider: label.provider })
  return t(`list.${label.kind}`)
}

/* What a pack holds -------------------------------------------------------- */

const HOLDS = ['approval', 'deals', 'screening', 'risk', 'decisions', 'reports', 'chain', 'access'] as const

/** The contents of every pack, and the records identlayer does not hold, each with what it cites. */
export function HoldsSection({
  t,
  recordIds,
  approvalIds,
  programmeHeld,
  notHeld,
}: {
  t: InspectionT
  recordIds: readonly string[]
  approvalIds: readonly string[]
  programmeHeld: readonly string[]
  notHeld: ReadonlyArray<{ id: keyof InspectionNotHeldWords; requirementIds: readonly string[] }>
}) {
  const items = programmeHeld.length > 0 ? [...HOLDS, 'programme' as const] : HOLDS
  return (
    <Section id="holds" title={t('holds.title')} description={t('holds.body')}>
      <div className="grid gap-6 md:grid-cols-12">
        <ul className="flex flex-col gap-4 md:col-span-7" data-testid="inspection-holds">
          {items.map((item) => (
            <li key={item} className="flex items-start gap-3">
              <CircleCheck {...ICON} className="mt-0.5 shrink-0 text-cleared-700" />
              <div className="flex min-w-0 flex-col gap-1">
                <p className="text-body text-ink">{t(`holds.${item}`)}</p>
                {item === 'approval' ? <p className="text-caption font-normal text-ink-2">{t('holds.cite', { ids: approvalIds.join(', ') })}</p> : null}
                {item === 'access' ? <p className="text-caption font-normal text-ink-2">{t('holds.cite', { ids: recordIds.join(', ') })}</p> : null}
              </div>
            </li>
          ))}
        </ul>
        <div className="flex flex-col gap-4 self-start rounded-index border border-line bg-canvas p-7 md:col-span-5" data-testid="inspection-not-held">
          <div className="flex flex-col gap-1">
            <h3 className="text-label text-ink">{t('holds.notHeldTitle')}</h3>
            <p className="text-label font-normal text-ink-2">{t('holds.notHeldBody')}</p>
          </div>
          <ul className="flex flex-col gap-4">
            {notHeld.map((record) => (
              <li key={record.id} className="flex items-start gap-3">
                <CircleDashed {...ICON} className="mt-0.5 shrink-0 text-ink-2" />
                <div className="flex min-w-0 flex-col gap-1">
                  <p className="text-body text-ink">{t(`notHeld.${record.id}.title`)}</p>
                  <p className="text-caption font-normal text-ink-2">{t('holds.cite', { ids: record.requirementIds.join(', ') })}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Section>
  )
}

export type InspectionNotHeldWords = { business_risk_assessment: unknown; policies: unknown; training: unknown; independent_audit: unknown }

/* Refusal ------------------------------------------------------------------ */

export function RefusalCard({ t, reason }: { t: InspectionT; reason: 'not_named_officer' | 'officer_not_approved' }) {
  return (
    <div className="flex max-w-reading items-start gap-4 rounded-index border border-line bg-canvas p-7" data-testid="inspection-refusal" data-reason={reason}>
      <Lock {...ICON} className="mt-1 shrink-0 text-ink-2" />
      <div className="flex max-w-reading flex-col gap-2">
        <h2 className="text-card text-ink">{t('refusal.title')}</h2>
        <p className="text-body text-ink-2">{t(`refusal.${reason}`)}</p>
      </div>
    </div>
  )
}

/* Exported packs ------------------------------------------------------------ */

export function PackRows({ t, packs, base = '/console' }: { t: InspectionT; packs: readonly InspectionPackSummary[]; base?: string }) {
  return (
    <ul className="flex flex-col gap-6" data-testid="inspection-packs">
      {packs.map((pack) => {
        const period = pack.period ? periodText(t, pack.period) : t('history.periodUnknown')
        return (
          <li key={pack.packId} data-pack={pack.packId} data-intact={pack.intact ? 'yes' : 'no'}>
            <RowCard status={pack.intact ? 'cleared' : 'declined'} className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between md:gap-6">
              <div className="flex min-w-0 flex-col gap-1">
                <p className="text-label text-ink">{period}</p>
                <p className="text-body text-ink-2">{t('history.by', { name: pack.exportedBy ?? '', date: formatDateTime(pack.exportedAt) })}</p>
                {pack.deals !== null && pack.reports !== null ? (
                  <p className="text-caption font-normal text-ink-2">
                    {pack.scope?.kind === 'selected' ? `${t('scope.selectedCount', { deals: formatNumber(pack.scope.deals), parties: formatNumber(pack.scope.parties) })} ` : `${t('scope.all')}. `}
                    {t('history.counts', { deals: formatNumber(pack.deals), reports: formatNumber(pack.reports) })}
                  </p>
                ) : null}
                <Hash hash={pack.rootHash} expandLabel={t('detail.expandHash')} collapseLabel={t('detail.collapseHash')} className="mt-1 self-start" />
              </div>
              <div className="flex shrink-0 flex-col items-start gap-3 md:items-end">
                <StatusPill size="sm" status={pack.intact ? 'cleared' : 'declined'} label={pack.intact ? t('history.intact') : t('history.changed')} />
                <Link asChild className="text-label">
                  <NextLink href={`${base}/inspection/${encodeURIComponent(pack.packId)}`}>
                    {t('history.open')}
                    <span className="sr-only">, {t('history.openAbout', { period })}</span>
                  </NextLink>
                </Link>
              </div>
            </RowCard>
          </li>
        )
      })}
    </ul>
  )
}

/* The index, on screen ------------------------------------------------------- */

const IDENTITY_STATUS: Record<InspectionIndex['deals'][number]['parties'][number]['identity'], Status | null> = { passed: 'cleared', failed: 'declined', pending: 'progress', not_started: null }
const REPORT_STATUS = { draft: 'progress', ready: 'hold', filed: 'cleared' } as const satisfies Record<string, Status>
const DEAL_STATUS: Record<string, Status> = { cleared: 'cleared', declined: 'declined', on_hold: 'hold' }
const RATING_TONE = { low: 'cleared', medium: 'hold', high: 'declined' } as const
const REVIEW_STATUS = { not_signed: 'hold', current: 'cleared', due_soon: 'hold', overdue: 'declined' } as const satisfies Record<string, Status>
const POLICY_STATUS = { missing: null, review_overdue: 'declined', awaiting_approval: 'progress', review_due_soon: 'hold', approved: 'cleared' } as const satisfies Record<string, Status | null>

function PreviewBlock({ id, title, body, children }: { id: string; title: string; body?: string; children: ReactNode }) {
  return (
    <section aria-labelledby={`${id}-title`} className="flex flex-col gap-4 border-t border-line pt-8 first:border-t-0 first:pt-0" data-testid={id}>
      <div className="flex flex-col gap-1">
        <h3 id={`${id}-title`} className="text-card text-ink">
          {title}
        </h3>
        {body !== undefined ? <p className="max-w-reading text-body text-ink-2">{body}</p> : null}
      </div>
      {children}
    </section>
  )
}

/** The index as the screen shows it, read from the stored pack. The same content as the printed index, laid out for reading. */
export function IndexPreview({ t, c, p, index }: { t: InspectionT; c: CommonT; p: ProgrammeT; index: InspectionIndex }) {
  const notOnRecord = t('pdf.notOnRecord')
  const unnamed = t('pdf.nameNotOnRecord')
  return (
    <IndexCard tab={t('pdf.documentLabel')} sector="lagoon" data-testid="inspection-preview">
      <div className="flex flex-col gap-8">
        <div className="flex flex-col gap-6">
          <div className="flex flex-col gap-1">
            <h3 className="text-section text-ink">{index.organisation.name}</h3>
            <p className="max-w-reading text-body text-ink-2">{t('pdf.subtitle', { period: periodText(t, index.period) })}</p>
          </div>
          <Facts
            items={[
              [t('preview.period'), periodText(t, index.period)],
              [t('preview.scope'), index.scope.kind === 'all' ? t('scope.all') : t('scope.selectedCount', { deals: formatNumber(index.scope.deals), parties: formatNumber(index.scope.parties) })],
              [t('preview.exportedBy'), `${t('pdf.exportedBy', { name: index.exportedBy.name ?? unnamed, role: t(`role.${index.exportedBy.role}`) })}, ${formatDateTime(index.exportedAt)}`],
              [t('preview.licence'), index.organisation.tradeLicenceNumber ?? notOnRecord],
              [t('preview.goaml'), <span key="goaml" className="font-mono">{index.organisation.goamlOrgReference ?? notOnRecord}</span>],
              [t('preview.packVersion'), t('pdf.packVersion', { id: index.organisation.sectorPack.id, version: index.organisation.sectorPack.version })],
            ]}
          />
        </div>

        <PreviewBlock id="preview-officer" title={t('pdf.officerTitle')} body={t('pdf.officerBody', { ids: index.officerApproval.requirementIds.join(', ') })}>
          <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
            <Facts
              items={[
                [t('preview.officer'), index.officerApproval.officer ?? unnamed],
                [t('preview.officerReference'), <span key="ref" className="font-mono">{index.officerApproval.supervisorReference ?? notOnRecord}</span>],
                [t('preview.officerApproved'), index.officerApproval.approvedAt ? formatDate(index.officerApproval.approvedAt) : t('pdf.officerNotApproved')],
                [t('preview.officerOutsourced'), index.officerApproval.outsourced ? t('pdf.outsourced') : t('pdf.inHouse')],
              ]}
            />
            <StatusPill size="sm" status={index.officerApproval.status === 'approved' ? 'cleared' : 'hold'} label={t(`approval.${index.officerApproval.status as 'none' | 'submitted' | 'returned' | 'approved'}`)} />
          </div>
        </PreviewBlock>

        <PreviewBlock id="preview-deals" title={t('pdf.dealsTitle')} body={t('pdf.dealsBody')}>
          {index.deals.length === 0 ? (
            <p className="text-body text-ink-2">{t('preview.dealsEmpty')}</p>
          ) : (
            <ol className="flex flex-col gap-6">
              {index.deals.map((deal) => (
                <li key={deal.dealId} className="flex flex-col gap-4 rounded-evidence border border-line p-4 md:p-6" data-deal={deal.dealId}>
                  <div className="flex flex-col gap-2 md:flex-row md:items-start md:justify-between md:gap-6">
                    <div className="flex min-w-0 flex-col gap-1">
                      <p className="text-label text-ink">{dealText(c, deal, t('pdf.noDeal'))}</p>
                      <p className="text-caption font-normal text-ink-2">
                        <span className="font-mono">{deal.reference ?? notOnRecord}</span>
                        {'. '}
                        {deal.priceAed === null ? c('money.notSet') : t('preview.price', { amount: formatAmount(deal.priceAed) ?? '' })}
                        {'. '}
                        {t('preview.agent', { name: deal.agent ?? unnamed })}
                        {'. '}
                        {deal.cashAed > 0 ? t('preview.cash', { amount: formatAmount(deal.cashAed) ?? '' }) : t('preview.payments', { count: formatNumber(deal.payments) })}
                      </p>
                    </div>
                    <StatusPill size="sm" status={DEAL_STATUS[deal.status] ?? 'progress'} label={t(`dealStatus.${(['open', 'on_hold', 'cleared', 'declined'].includes(deal.status) ? deal.status : 'open') as 'open'}`)} />
                  </div>
                  <ul className="flex flex-col gap-4">
                    {deal.parties.map((party) => {
                      const identity = IDENTITY_STATUS[party.identity]
                      return (
                        <li key={party.partyId} className="flex flex-col gap-2 border-s-2 border-line ps-4" data-party={party.partyId}>
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-body text-ink">{t('pdf.partyTitle', { name: party.name, side: t(`side.${party.side}`) })}</p>
                            {identity === null ? (
                              <Tag>{t(`identity.${party.identity}`)}</Tag>
                            ) : (
                              <StatusPill size="sm" status={identity} label={t(`identity.${party.identity}`)} />
                            )}
                            {party.rating === null ? null : (
                              <Tag tone={RATING_TONE[party.rating]} icon={<Gauge {...SMALL_ICON} />}>
                                {t('preview.rating', { rating: t(`rating.${party.rating}`) })}
                              </Tag>
                            )}
                          </div>
                          <ul className="flex flex-col gap-1 text-caption font-normal text-ink-2">
                            {party.kind !== 'individual' ? <li>{t('preview.owners', { verified: formatNumber(party.ownersVerified), owners: formatNumber(party.owners) })}</li> : null}
                            <li>{t('preview.funds', { verified: formatNumber(party.funds.verified), declared: formatNumber(party.funds.declared), documents: formatNumber(party.funds.documents) })}</li>
                            <li>{t('preview.screening', { screenings: formatNumber(party.screenings), matches: formatNumber(party.possibleMatches), calls: formatNumber(party.matchCalls) })}</li>
                            {/* Calls pass: a call on a changed list entry, counted as the console reads it (callStandingOf). */}
                            {party.matchCallsNeedingNewCall > 0 ? <li data-testid="inspection-needs-new-call">{t('preview.needsNewCall', { count: formatNumber(party.matchCallsNeedingNewCall) })}</li> : null}
                            {party.factors.map((factor, position) => {
                              const cite = citeText(t, factor.cite)
                              return (
                                <li key={position} className="text-ink">
                                  {factor.reason}
                                  {cite !== null ? <span className="text-ink-2"> ({cite})</span> : null}
                                </li>
                              )
                            })}
                            {party.funds.documentsNotIncluded > 0 ? <li className="text-declined-700">{t('pdf.documentsNotIncluded', { count: formatNumber(party.funds.documentsNotIncluded) })}</li> : null}
                            <li>
                              {t('preview.fileAt')} <span className="font-mono break-all">{party.path}</span>
                            </li>
                          </ul>
                        </li>
                      )
                    })}
                  </ul>
                  {deal.decisions.length > 0 ? (
                    <ul className="flex flex-col gap-2" aria-label={t('pdf.dealsTitle')}>
                      {deal.decisions.map((decision, position) => (
                        <li key={position} className="flex flex-col gap-1 border-s-2 border-ink-3 ps-4">
                          <p className="text-label text-ink">
                            {t('preview.decision', { decision: t(`decision.${decision.decision}`), subject: decision.subjectName ?? t('pdf.theDeal'), officer: decision.officer ?? unnamed, date: formatDate(decision.at) })}
                          </p>
                          <p className="text-caption font-normal text-ink-2">{t('preview.reason', { reason: decision.reason })}</p>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </li>
              ))}
            </ol>
          )}
        </PreviewBlock>

        <PreviewBlock id="preview-reports" title={t('pdf.reportsTitle')} body={t('pdf.reportsBody')}>
          {index.reports.length === 0 ? (
            <p className="text-body text-ink-2">{t('preview.reportsEmpty')}</p>
          ) : (
            <ul className="flex flex-col gap-3">
              {index.reports.map((report) => (
                <li key={report.reportId} className="flex flex-col gap-2 border-b border-line pb-3 last:border-b-0 md:flex-row md:items-start md:justify-between md:gap-6" data-report-type={report.type} data-report-status={report.status}>
                  <div className="flex min-w-0 flex-col gap-1">
                    <p className="text-label text-ink">{t('pdf.reportTitle', { type: report.typeName, code: report.type })}</p>
                    <p className="text-caption font-normal text-ink-2">
                      {t('preview.about', { deal: dealText(c, report.deal, t('pdf.noDeal')), party: report.partyName ?? t('pdf.noParty') })} {t('preview.opened', { date: formatDate(report.createdAt) })}
                    </p>
                    {report.status === 'filed' ? (
                      <p className="text-caption font-normal text-ink-2">
                        {t('preview.goamlReference')} <span className="font-mono text-ink">{report.goamlReference ?? notOnRecord}</span>. {t('preview.filedBy', { officer: report.filedBy ?? unnamed, date: report.filedAt ? formatDate(report.filedAt) : notOnRecord })}
                      </p>
                    ) : (
                      <p className="text-caption font-normal text-ink-2" data-deadline={report.deadline.kind}>
                        {report.deadline.kind === 'not_confirmed'
                          ? t('pdf.deadlineNotConfirmed')
                          : report.deadline.kind === 'due'
                            ? t('pdf.deadlineDue', { date: formatDate(report.deadline.dueOn) })
                            : report.deadline.kind === 'without_delay'
                              ? t('pdf.deadlineWithoutDelay')
                              : t('preview.notFiled')}
                      </p>
                    )}
                  </div>
                  <StatusPill size="sm" status={REPORT_STATUS[report.status]} label={t(`reportStatus.${report.status}`)} />
                </li>
              ))}
            </ul>
          )}
        </PreviewBlock>

        <PreviewBlock id="preview-record" title={t('pdf.recordTitle')} body={t('pdf.recordBody', { ids: index.recordRequirementIds.join(', ') })}>
          <div className="grid gap-6 md:grid-cols-3">
            <div className="flex flex-col gap-2">
              <p className="text-label text-ink">{t('preview.chain')}</p>
              <StatusPill size="sm" status={index.chain.ok ? 'cleared' : 'declined'} label={index.chain.ok ? t('chain.ok') : t('chain.broken')} className="self-start" />
              <p className="text-caption font-normal text-ink-2">
                {index.chain.ok ? t('pdf.chainOk', { count: formatNumber(index.chain.events) }) : t('pdf.chainBroken', { number: String(index.chain.firstBrokenSeq ?? '') })} {t('pdf.chainInPack', { count: formatNumber(index.chain.inPack) })}
              </p>
            </div>
            <div className="flex flex-col gap-2">
              <p className="text-label text-ink">{t('preview.access')}</p>
              <p className="text-caption font-normal text-ink-2">{t('pdf.accessLine', { count: formatNumber(index.accessLog) })}</p>
            </div>
            <div className="flex flex-col gap-2">
              <p className="text-label text-ink">{t('preview.lists')}</p>
              {index.lists.length === 0 ? (
                <p className="text-caption font-normal text-ink-2">{t('preview.listsEmpty')}</p>
              ) : (
                <ul className="flex flex-col gap-1">
                  {index.lists.map((list) => (
                    <li key={list.listId} className="text-caption font-normal text-ink-2">
                      {t('pdf.listLine', { list: listText(t, list.label), count: formatNumber(list.screenings), versions: list.versionHashes.map((hash) => hash.slice(0, 12)).join(', ') })}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </PreviewBlock>

        {index.programme.businessRiskAssessment !== null || index.programme.policies !== null || index.programme.training !== null ? (
          <PreviewBlock id="preview-programme" title={t('programme.title')} body={t('programme.body')}>
            <ProgrammePreview t={t} p={p} programme={index.programme} />
          </PreviewBlock>
        ) : null}

        <PreviewBlock id="preview-not-held" title={t('pdf.notHeldTitle')} body={t('pdf.notHeldBody')}>
          <ul className="flex flex-col gap-3">
            {index.notHeld.map((record) => (
              <li key={record.id} className="flex items-start gap-3" data-not-held={record.id}>
                <CircleDashed {...ICON} className="mt-0.5 shrink-0 text-ink-2" />
                <div className="flex min-w-0 flex-col gap-1">
                  <p className="text-body text-ink">
                    {t(`notHeld.${record.id}.title`)}. <span className="text-ink-2">{t('notHeldLabel')}</span>
                  </p>
                  <p className="text-caption font-normal text-ink-2">
                    {t(`notHeld.${record.id}.body`)} {t('pdf.notHeldCite', { ids: record.requirementIds.join(', ') })}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </PreviewBlock>
      </div>
    </IndexCard>
  )
}

function ProgrammePreview({ t, p, programme }: { t: InspectionT; p: ProgrammeT; programme: InspectionIndex['programme'] }) {
  const unnamed = t('pdf.nameNotOnRecord')
  const bra = programme.businessRiskAssessment
  const policies = programme.policies
  const training = programme.training
  return (
    <div className="flex flex-col gap-6">
      {bra !== null ? (
        <div className="flex flex-col gap-2 md:flex-row md:items-start md:justify-between md:gap-6" data-programme="business_risk_assessment">
          <div className="flex min-w-0 flex-col gap-1">
            <p className="text-label text-ink">{t('programme.braTitle')}</p>
            <p className="text-caption font-normal text-ink-2">
              {bra.current === null
                ? t('programme.braNotSigned')
                : t('programme.braCurrent', {
                    version: String(bra.current.version),
                    officer: bra.current.signedBy ?? unnamed,
                    date: formatDate(bra.current.signedAt),
                    rating: bra.current.overall === null ? t('programme.braRatingNone') : t(`rating.${bra.current.overall}`).toLowerCase(),
                    review: formatDate(bra.current.reviewDue),
                  })}
              {bra.current === null ? null : ` ${bra.current.seniorManagement ? t('programme.braSenior') : t('programme.braNoSenior')}`}
              {bra.draftVersion !== null && bra.current !== null ? ` ${t('programme.braDraft', { version: String(bra.draftVersion) })}` : null}
            </p>
            <p className="text-caption font-normal text-ink-2">
              {t('programme.cite', { ids: bra.requirementIds.join(', ') })} {t('preview.fileAt')} <span className="font-mono break-all">{bra.path}</span>
            </p>
          </div>
          <StatusPill size="sm" status={REVIEW_STATUS[bra.review]} label={t(`programme.review.${bra.review}`)} className="self-start" />
        </div>
      ) : null}
      {policies !== null ? (
        <div className="flex flex-col gap-3" data-programme="policies">
          <div className="flex flex-col gap-1">
            <p className="text-label text-ink">{t('programme.policiesTitle')}</p>
            <p className="text-caption font-normal text-ink-2">
              {t('programme.policiesLine', { approved: formatNumber(policies.topics.filter((topic) => topic.approvedVersion !== null).length), topics: formatNumber(policies.topics.length) })}{' '}
              {t('programme.cite', { ids: policies.requirementIds.join(', ') })} {t('preview.fileAt')} <span className="font-mono break-all">{policies.path}</span>
            </p>
            {policies.documentsNotIncluded > 0 ? <p className="text-caption font-normal text-declined-700">{t('programme.policyDocumentsNotIncluded', { count: formatNumber(policies.documentsNotIncluded) })}</p> : null}
          </div>
          <ul className="flex flex-col gap-3">
            {policies.topics.map((topic) => {
              const status = POLICY_STATUS[topic.status]
              return (
                <li key={topic.topicId} className="flex flex-col gap-2 border-s-2 border-line ps-4 md:flex-row md:items-start md:justify-between md:gap-6" data-policy={topic.topicId}>
                  <div className="flex min-w-0 flex-col gap-1">
                    <p className="text-body text-ink">{p(`policies.topic.${topic.topicId as 'sanctions'}.title`)}</p>
                    <p className="text-caption font-normal text-ink-2">
                      {topic.approvedVersion === null
                        ? t('programme.policyNotApproved')
                        : t('programme.policyApproved', { version: String(topic.approvedVersion), officer: topic.approvedBy ?? unnamed, date: topic.approvedAt ? formatDate(topic.approvedAt) : t('pdf.notOnRecord') })}
                      {topic.reviewDue === null ? null : ` ${t('programme.policyReview', { date: formatDate(topic.reviewDue) })}`}
                    </p>
                  </div>
                  {status === null ? <Tag>{t(`programme.policyStatus.${topic.status}`)}</Tag> : <StatusPill size="sm" status={status} label={t(`programme.policyStatus.${topic.status}`)} className="self-start" />}
                </li>
              )
            })}
          </ul>
        </div>
      ) : null}
      {training !== null ? (
        <div className="flex flex-col gap-1" data-programme="training">
          <p className="text-label text-ink">{t('programme.trainingTitle')}</p>
          <p className="text-caption font-normal text-ink-2">
            {t('programme.trainingLine', { courses: formatNumber(training.courses), completions: formatNumber(training.completions) })} {t('programme.cite', { ids: training.requirementIds.join(', ') })} {t('preview.fileAt')}{' '}
            <span className="font-mono break-all">{training.path}</span>
          </p>
        </div>
      ) : null}
    </div>
  )
}

export function ContentsList({ t, entries }: { t: InspectionT; entries: ReadonlyArray<{ path: string; size: number; sha256: string }> }) {
  return (
    <ul className="flex flex-col gap-6" data-testid="inspection-contents">
      {entries.map((entry) => (
        <li key={entry.path} className="flex flex-col gap-1 rounded-evidence border border-line bg-canvas p-4 md:flex-row md:items-center md:justify-between md:gap-6">
          <div className="flex min-w-0 items-center gap-2">
            <FileText {...SMALL_ICON} className="shrink-0 text-ink-2" />
            <span className="font-mono text-caption break-all text-ink">{entry.path}</span>
          </div>
          <div className="flex shrink-0 items-center gap-3">
            <span className="text-caption font-normal text-ink-2">{t('detail.bytes', { size: formatNumber(entry.size) })}</span>
            <Hash hash={entry.sha256} expandLabel={t('detail.expandHash')} collapseLabel={t('detail.collapseHash')} />
          </div>
        </li>
      ))}
    </ul>
  )
}
