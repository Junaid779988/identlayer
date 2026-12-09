import { Link, PageHeader, StatusPill } from '@identlayer/ui'
import { getTranslations } from 'next-intl/server'
import NextLink from 'next/link'
import { notFound } from 'next/navigation'
import { OfficerForm } from '@/components/console/OfficerForm'
import { actorName, BackLink, countryName, DeadlineBadge, dealTitle, Facts, formErrors, RecordSpine, Section, SourceCite, Tag } from '@/components/console/parts'
import { formatAmount, formatDate, formatDateTime } from '@/i18n/format'
import { getPageContext } from '@/server/context'
import { deskClientInSession } from '@/server/desk-session'
import { reportForOfficer, UseCaseError, type ReportView } from '@/server/usecases'
import { deskMarkReportFiledAction, deskMarkReportReadyAction } from '../../actions'
import { Banner, ConsoleUnavailable, consoleGate } from '../../parts'

const STATUS = { draft: 'progress', ready: 'hold', filed: 'cleared' } as const
const METHODS = ['cash', 'bank_transfer', 'cheque', 'managers_cheque', 'card', 'virtual_asset', 'other'] as const

export const dynamic = 'force-dynamic'

/** A report in the client console, scoped to the client in the session. Marking it ready and recording its filing go through the desk under the officer's name. */
export default async function DeskReportPage({ params }: { params: Promise<{ id: string }> }) {
  const page = await getPageContext('desk', await deskClientInSession())
  if (page === null) return null
  const d = await getTranslations('desk')
  const gate = await consoleGate(page.ctx)
  if (gate.state !== 'open') return <ConsoleUnavailable t={d} state={gate.state} />
  let view: ReportView
  try {
    view = await reportForOfficer(page.ctx, { reportId: decodeURIComponent((await params).id) })
  } catch (error) {
    if (error instanceof UseCaseError && (error.code === 'not_found' || error.code === 'invalid_input')) notFound()
    throw error
  }
  const t = await getTranslations('console')
  const c = await getTranslations('common')
  const money = (value: number | null): string => {
    const amount = formatAmount(value)
    return amount === null ? c('money.notSet') : c('money.aed', { amount })
  }
  const method = (value: string): string => ((METHODS as readonly string[]).includes(value) ? t(`report.method.${value as (typeof METHODS)[number]}`) : t('report.method.other'))
  const today = page.ctx.now.toISOString().slice(0, 10)

  return (
    <div className="flex flex-col gap-12" data-testid="desk-report">
      <div className="flex flex-col gap-4">
        <Banner t={d} client={gate.client} />
        <BackLink href="/desk/console">{d('console.home')}</BackLink>
        <PageHeader title={view.typeName} subtitle={`${dealTitle(t, c, view.deal)}${view.partyName ? `. ${view.partyName}` : ''}`} />
        <div className="flex flex-wrap items-start gap-3" data-testid="report-status" data-status={view.status}>
          <StatusPill status={STATUS[view.status]} label={t(`reports.status.${view.status}`)} />
          <DeadlineBadge t={t} deadline={view.deadline} align="start" />
        </div>
        {view.description ? <p className="max-w-reading text-body text-ink-2">{view.description}</p> : null}
        {view.deal ? (
          <Link asChild className="self-start text-label">
            <NextLink href={`/desk/console/decisions/${encodeURIComponent(view.deal.dealId)}`}>{d('console.openDeal')}</NextLink>
          </Link>
        ) : null}
      </div>

      <div className="grid gap-12 lg:grid-cols-12 lg:gap-6">
        <div className="flex min-w-0 flex-col gap-12 lg:col-span-8">
          <Section id="why" title={t('report.why')} description={view.raisedBy === 'officer_decision' ? t('report.whyOfficer') : t('report.whyEngine')}>
            {view.triggers.length === 0 ? (
              <p className="text-body text-ink-2">{t('report.noTriggers')}</p>
            ) : (
              <ul className="flex flex-col gap-3" data-testid="report-triggers">
                {view.triggers.map((trigger) => (
                  <li key={trigger.triggerId} className="flex flex-col gap-2 rounded-row border border-line bg-canvas p-4" data-trigger={trigger.triggerId}>
                    <p className="text-body text-ink">{trigger.explanation}</p>
                    <SourceCite t={t} source={trigger.source} />
                  </li>
                ))}
              </ul>
            )}
            {view.grounds ? (
              <div className="flex flex-col gap-1">
                <p className="text-label text-ink">{t('report.grounds')}</p>
                <p className="max-w-reading text-body break-words text-ink-2">{view.grounds}</p>
              </div>
            ) : null}
          </Section>

          <Section id="deadline" title={t('report.deadline')}>
            <div className="flex flex-col gap-2" data-testid="report-deadline">
              {view.deadline.kind === 'none' ? (
                <p className="text-body text-ink-2">{view.status === 'filed' ? t('report.deadlineFiled') : t('report.deadlineNone')}</p>
              ) : view.deadline.kind === 'not_confirmed' ? (
                <p className="max-w-reading text-body text-ink-2">{t('report.deadlineNotConfirmed')}</p>
              ) : view.deadline.kind === 'without_delay' ? (
                <p className="max-w-reading text-body text-ink-2">{t('report.deadlineWithoutDelay')}</p>
              ) : (
                <p className="max-w-reading text-body text-ink-2">{t('report.deadlineDue', { date: formatDate(view.deadline.dueOn) })}</p>
              )}
              <SourceCite t={t} source={view.deadlineSource} />
            </div>
            {view.otherDeadlines.length > 0 ? (
              <ul className="flex flex-col gap-3">
                {view.otherDeadlines.map((item) => (
                  <li key={item.text} className="flex flex-col gap-2 rounded-row border border-line bg-canvas p-4">
                    <p className="text-body text-ink">{item.text}</p>
                    <SourceCite t={t} source={item.source} />
                  </li>
                ))}
              </ul>
            ) : null}
          </Section>

          {view.gapList.length > 0 ? (
            <Section id="gaps" title={t('report.gaps')} description={t('report.gapsBody')}>
              <ul className="flex flex-col gap-3" data-testid="report-gaps">
                {view.gapList.map((gap) => (
                  <li key={gap.code} className="flex flex-col gap-2 rounded-row border border-line bg-canvas p-4">
                    <p className="text-body text-ink">{gap.text}</p>
                    {gap.openQuestion === null ? null : <SourceCite t={t} source={{ kind: 'not_confirmed', openQuestion: gap.openQuestion, note: '' }} />}
                  </li>
                ))}
              </ul>
            </Section>
          ) : null}

          {view.sanctionsActions.length > 0 ? (
            <Section id="actions" title={t('report.sanctionsActions')}>
              <ul className="flex flex-col gap-3">
                {view.sanctionsActions.map((item) => (
                  <li key={item.text} className="flex flex-col gap-2 rounded-row border border-line bg-canvas p-4">
                    <p className="text-body text-ink">{item.text}</p>
                    <SourceCite t={t} source={item.source} />
                  </li>
                ))}
              </ul>
            </Section>
          ) : null}

          <Section id="record" title={t('report.record')} description={t('report.recordBody')}>
            {view.record.deal ? (
              <Facts
                items={[
                  [t('report.fact.property'), dealTitle(t, c, view.deal)],
                  [t('report.fact.emirate'), view.record.deal.emirate ?? t('report.notOnRecord')],
                  [t('report.fact.reference'), view.record.deal.reference ?? t('report.notOnRecord')],
                  [t('report.fact.dealType'), t(`decision.dealType.${view.record.deal.type}`)],
                  [t('report.fact.tenure'), view.record.deal.tenure === 'freehold' ? t('report.tenure.freehold') : t('report.tenure.other')],
                  [t('report.fact.price'), money(view.record.deal.priceAed)],
                ]}
              />
            ) : null}
            {view.record.parties.length > 0 ? (
              <ul className="flex flex-col gap-3" data-testid="report-parties">
                {view.record.parties.map((party) => (
                  <li key={party.partyId} className="flex flex-col gap-1 rounded-row border border-line bg-canvas p-4">
                    <p className="text-label text-ink">{party.name}</p>
                    <p className="text-caption font-normal text-ink-2">
                      {party.side ? c(`side.${party.side}`) : t('parties.noSide')}
                      {party.residenceCountry ? `. ${t('report.residence', { country: `${countryName(party.residenceCountry)} (${party.residenceCountry})` })}` : ''}
                      {party.nationalityCountry ? `. ${t('report.nationality', { country: `${countryName(party.nationalityCountry)} (${party.nationalityCountry})` })}` : ''}
                    </p>
                  </li>
                ))}
              </ul>
            ) : null}
            {view.record.payments.length > 0 ? (
              <ul className="flex flex-col gap-3" data-testid="report-payments">
                {view.record.payments.map((payment) => (
                  <li key={payment.id} className="flex flex-col gap-2 rounded-row border border-line bg-canvas p-4 md:flex-row md:items-start md:justify-between md:gap-6" data-in-trigger={payment.inTrigger ? 'yes' : 'no'}>
                    <div className="flex min-w-0 flex-col gap-1">
                      <p className="text-label text-ink">
                        {method(payment.method)}, <span className="font-mono">{money(payment.amountAed)}</span>
                      </p>
                      <p className="text-caption font-normal text-ink-2">
                        {payment.paidOn ? t('report.paidOn', { date: formatDate(payment.paidOn) }) : t('report.paidOnMissing')}
                        {payment.payer ? `. ${t('report.payer', { name: payment.payer })}` : ''}
                        {payment.thirdPartyPayer ? `. ${t('report.thirdParty')}` : ''}
                      </p>
                    </div>
                    {payment.inTrigger ? <Tag tone="hold">{t('report.inTrigger')}</Tag> : null}
                  </li>
                ))}
              </ul>
            ) : null}
            {view.documents.length > 0 ? (
              <div className="flex flex-col gap-3">
                <p className="text-label text-ink">{t('report.documents')}</p>
                <ul className="flex flex-col gap-3">
                  {view.documents.map((item) => (
                    <li key={`${item.appliesTo}:${item.text}`} className="flex flex-col gap-2 rounded-row border border-line bg-canvas p-4">
                      <p className="text-body text-ink">{item.text}</p>
                      <SourceCite t={t} source={item.source} />
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </Section>

          <Section id="filing" title={t('report.filing')} description={t('report.filingBody')}>
            {view.platform ? (
              <div className="flex flex-col gap-2">
                <p className="text-body text-ink">{view.platform.text}</p>
                <SourceCite t={t} source={view.platform.source} />
              </div>
            ) : (
              <p className="text-body text-ink-2">{t('report.platformNotConfirmed')}</p>
            )}
            {view.hold ? (
              <div className="flex flex-col gap-2">
                <p className="text-body text-ink">{view.hold.text}</p>
                <SourceCite t={t} source={view.hold.source} />
              </div>
            ) : null}
            {view.filing ? (
              <div data-testid="filing-record">
                <Facts
                  items={[
                    [t('report.fact.goaml'), <span key="ref" className="font-mono break-all">{view.filing.goamlReference ?? t('report.notOnRecord')}</span>],
                    [t('report.fact.filedAt'), formatDateTime(view.filing.filedAt)],
                    [t('report.fact.filedBy'), actorName(t, view.filing.filedBy)],
                  ]}
                />
              </div>
            ) : null}
            {!view.canDecide ? (
              <p className="max-w-reading text-body text-ink-2">{t('readOnly')}</p>
            ) : view.status === 'draft' ? (
              <OfficerForm
                key="mark-ready-form"
                testId="mark-ready-form"
                action={deskMarkReportReadyAction.bind(null, view.id)}
                card={{ title: t('report.ready.title'), description: t('report.ready.body') }}
                submit={t('report.ready.submit')}
                submitting={t('report.ready.submitting')}
                done={t('report.ready.done')}
                errors={formErrors(t)}
                fields={[]}
              />
            ) : view.status === 'ready' ? (
              <OfficerForm
                key="mark-filed-form"
                testId="mark-filed-form"
                action={deskMarkReportFiledAction.bind(null, view.id)}
                card={{ title: t('report.filed.title'), description: t('report.filed.body') }}
                submit={t('report.filed.submit')}
                submitting={t('report.filed.submitting')}
                done={t('report.filed.done')}
                errors={formErrors(t)}
                fields={[
                  { kind: 'text', name: 'goamlReference', label: t('report.filed.reference'), hint: t('report.filed.referenceHint'), required: t('report.filed.referenceRequired'), mono: true, maxLength: 120 },
                  { kind: 'date', name: 'filedOn', label: t('report.filed.date'), required: t('report.filed.dateRequired'), defaultValue: today, max: today },
                ]}
              />
            ) : null}
          </Section>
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
