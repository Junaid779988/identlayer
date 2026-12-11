import { dubaiDate } from '@identlayer/core'
import { Link, PageHeader, StatusPill } from '@identlayer/ui'
import { getTranslations } from 'next-intl/server'
import NextLink from 'next/link'
import { OfficerForm } from '@/components/console/OfficerForm'
import { actorName, countryName, DeadlineBadge, Facts, formErrors, RecordSpine, Section, SourceCite, Tag } from '@/components/console/parts'
import { formatAmount, formatDate, formatDateTime } from '@/i18n/format'
import { reportForOfficer, UseCaseError, type ReportView } from '@/server/usecases'
import type { ConsoleScope } from '@/components/console/scope'
import { ScreenTop } from './frame'
import { recordId } from '@/components/shell/record'
import { CopyField } from '@/components/console/CopyField'
import { sectorNouns } from '@/components/console/sectorNouns'

const STATUS = { draft: 'progress', ready: 'hold', filed: 'cleared' } as const
const PARTY_KINDS = ['individual', 'company', 'legal_arrangement'] as const
const METHODS = ['cash', 'bank_transfer', 'cheque', 'managers_cheque', 'card', 'virtual_asset', 'other'] as const

export async function ReportScreen({ scope, params }: { scope: ConsoleScope; params: { id: string } }) {
  let view: ReportView
  try {
    view = await reportForOfficer(scope.ctx, { reportId: recordId(params.id) })
  } catch (error) {
    if (error instanceof UseCaseError && (error.code === 'not_found' || error.code === 'invalid_input')) return null
    throw error
  }
  /* The record is read, and the page has answered 404 if it is not there. The rest renders under the page's skeleton. */
  return async () => {
    const t = await getTranslations('console')
    const c = await getTranslations('common')
    /* Sector pass: a dealer's sale and a provider's engagement are deal rows; their reports read in the sector's nouns, with no emirate, tenure or property type, and no buyer or seller side. */
    const nouns = await sectorNouns(scope)
    const brokerage = nouns.kind === 'brokerage'
    const kindOf = (kind: string): string | null => ((PARTY_KINDS as readonly string[]).includes(kind) ? t(`partyKind.${kind as (typeof PARTY_KINDS)[number]}`) : null)
    const money = (value: number | null): string => {
      const amount = formatAmount(value)
      return amount === null ? c('money.notSet') : c('money.aed', { amount })
    }
    const method = (value: string): string => ((METHODS as readonly string[]).includes(value) ? t(`report.method.${value as (typeof METHODS)[number]}`) : t('report.method.other'))
    const today = dubaiDate(scope.ctx.now)
    const country = (code: string | null): string | null => (code ? `${countryName(code)} (${code})` : null)
    const copyWords = { button: t('copy.button'), buttonLabel: t('copy.buttonLabel', { field: '{field}' }), copied: t('copy.copied'), failed: t('copy.failed') }
    type CopyRow = { label: string; value: string | null; mono?: boolean }
    const copyGroups: { id: string; title: string; fields: CopyRow[] }[] = [
      {
        id: 'report',
        title: t('copy.group.report'),
        fields: [{ label: t('copy.field.reportType'), value: view.typeName }, ...(view.grounds ? [{ label: t('copy.field.grounds'), value: view.grounds }] : [])],
      },
      ...(view.record.deal && !brokerage
        ? [
            {
              id: 'deal',
              title: nouns.group,
              fields: [
                { label: nouns.titleLabel, value: nouns.title(view.deal) },
                { label: nouns.referenceLabel, value: view.record.deal.reference, mono: true },
                ...(nouns.amountLabel === null ? [] : [{ label: nouns.amountLabel, value: view.record.deal.priceAed === null ? null : money(view.record.deal.priceAed), mono: true }]),
              ],
            },
          ]
        : []),
      ...(view.record.deal && brokerage
        ? [
            {
              id: 'deal',
              title: t('copy.group.deal'),
              fields: [
                { label: t('copy.field.community'), value: view.record.deal.community },
                { label: t('copy.field.unit'), value: view.record.deal.unit },
                { label: t('copy.field.emirate'), value: view.record.deal.emirate },
                { label: t('copy.field.reference'), value: view.record.deal.reference, mono: true },
                { label: t('copy.field.dealType'), value: t(`decision.dealType.${view.record.deal.type}`) },
                { label: t('copy.field.tenure'), value: view.record.deal.tenure === 'freehold' ? t('report.tenure.freehold') : t('report.tenure.other') },
                { label: t('copy.field.price'), value: view.record.deal.priceAed === null ? null : money(view.record.deal.priceAed), mono: true },
              ],
            },
          ]
        : []),
      ...view.record.parties.map((party, index) => ({
        id: `party-${party.partyId}`,
        title: t('copy.group.party', { n: String(index + 1) }),
        fields: [
          { label: t('copy.field.name'), value: party.name },
          { label: t('copy.field.kind'), value: (PARTY_KINDS as readonly string[]).includes(party.kind) ? t(`partyKind.${party.kind as (typeof PARTY_KINDS)[number]}`) : null },
          ...(brokerage ? [{ label: t('copy.field.side'), value: party.side ? c(`side.${party.side}`) : null }] : []),
          { label: t('copy.field.residence'), value: country(party.residenceCountry) },
          { label: t('copy.field.nationality'), value: country(party.nationalityCountry) },
        ],
      })),
      ...view.record.payments.map((payment, index) => ({
        id: `payment-${payment.id}`,
        title: t('copy.group.payment', { n: String(index + 1) }),
        fields: [
          { label: t('copy.field.method'), value: method(payment.method) },
          { label: t('copy.field.amount'), value: money(payment.amountAed), mono: true },
          { label: t('copy.field.paidOn'), value: payment.paidOn ? formatDate(payment.paidOn) : null },
          { label: t('copy.field.payer'), value: payment.payer },
          { label: t('copy.field.thirdParty'), value: payment.thirdPartyPayer ? t('copy.yes') : t('copy.no') },
        ],
      })),
    ]

    return (
      <div className="flex flex-col gap-16">
        <div className="flex flex-col gap-4">
          <ScreenTop scope={scope} list="reports" label={t('reports.back')} />
          <PageHeader title={view.typeName} subtitle={`${nouns.title(view.deal)}${view.partyName ? `. ${view.partyName}` : ''}`} />
          <div className="flex flex-wrap items-start gap-3" data-testid="report-status" data-status={view.status}>
            <StatusPill status={STATUS[view.status]} label={t(`reports.status.${view.status}`)} />
            <DeadlineBadge t={t} deadline={view.deadline} align="start" />
          </div>
          {view.description ? <p className="max-w-reading text-body text-ink-2">{view.description}</p> : null}
          {view.deal ? (
            <Link asChild className="self-start text-label">
              <NextLink href={nouns.href(scope.base, view.deal.dealId)}>{nouns.openRecord}</NextLink>
            </Link>
          ) : null}
        </div>

        <div className="grid gap-16 lg:grid-cols-12 lg:gap-6">
          <div className="flex min-w-0 flex-col gap-16 lg:col-span-8">
            <Section id="why" title={t('report.why')} description={view.raisedBy === 'officer_decision' ? t('report.whyOfficer') : t('report.whyEngine')}>
              {view.triggers.length === 0 ? (
                <p className="text-body text-ink-2">{t('report.noTriggers')}</p>
              ) : (
                <ul className="flex flex-col gap-6" data-testid="report-triggers">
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
                <ul className="flex flex-col gap-6">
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
                <ul className="flex flex-col gap-6" data-testid="report-gaps">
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
                <ul className="flex flex-col gap-6">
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
              {view.record.deal && !brokerage ? (
                <Facts
                  items={[
                    [nouns.titleLabel, nouns.title(view.deal)],
                    [nouns.referenceLabel, view.record.deal.reference ?? t('report.notOnRecord')],
                    ...(nouns.amountLabel === null ? [] : [[nouns.amountLabel, money(view.record.deal.priceAed)] as const]),
                  ]}
                />
              ) : null}
              {view.record.deal && brokerage ? (
                <Facts
                  items={[
                    [t('report.fact.property'), nouns.title(view.deal)],
                    [t('report.fact.emirate'), view.record.deal.emirate ?? t('report.notOnRecord')],
                    [t('report.fact.reference'), view.record.deal.reference ?? t('report.notOnRecord')],
                    [t('report.fact.dealType'), t(`decision.dealType.${view.record.deal.type}`)],
                    [t('report.fact.tenure'), view.record.deal.tenure === 'freehold' ? t('report.tenure.freehold') : t('report.tenure.other')],
                    [t('report.fact.price'), money(view.record.deal.priceAed)],
                  ]}
                />
              ) : null}
              {view.record.parties.length > 0 ? (
                <ul className="flex flex-col gap-6" data-testid="report-parties">
                  {view.record.parties.map((party) => (
                    <li key={party.partyId} className="flex flex-col gap-1 rounded-row border border-line bg-canvas p-4">
                      <p className="text-label text-ink">{party.name}</p>
                      <p className="text-caption font-normal text-ink-2">
                        {brokerage ? (party.side ? c(`side.${party.side}`) : t('parties.noSide')) : (kindOf(party.kind) ?? t('parties.noSide'))}
                        {party.residenceCountry ? `. ${t('report.residence', { country: `${countryName(party.residenceCountry)} (${party.residenceCountry})` })}` : ''}
                        {party.nationalityCountry ? `. ${t('report.nationality', { country: `${countryName(party.nationalityCountry)} (${party.nationalityCountry})` })}` : ''}
                      </p>
                    </li>
                  ))}
                </ul>
              ) : null}
              {view.record.payments.length > 0 ? (
                <ul className="flex flex-col gap-6" data-testid="report-payments">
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
                  <ul className="flex flex-col gap-6">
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

            {view.status !== 'filed' ? (
              /*
               * Field-by-field copy view (brief 14). Only the facts we hold on
               * the record, under our own names: no goAML field is named or
               * guessed, because neither a schema nor the forms' field lists
               * are confirmed (open questions 9 and 10).
               */
              <Section id="copy" title={t('copy.title')} description={t('copy.body')}>
                <div className="flex flex-col gap-6" data-testid="copy-view">
                  {copyGroups.map((group) => (
                    <div key={group.id} className="flex flex-col gap-1 rounded-row border border-line bg-canvas px-4 py-1" data-copy-group={group.id}>
                      <h3 className="pt-3 text-label text-ink">{group.title}</h3>
                      {group.fields.map((field) =>
                        field.value === null ? (
                          <div key={field.label} className="flex flex-col gap-1 border-b border-line py-3 last:border-b-0">
                            <p className="text-caption text-ink-2">{field.label}</p>
                            <p className="text-body text-ink-2">{t('copy.notOnRecord')}</p>
                          </div>
                        ) : (
                          <CopyField key={field.label} label={field.label} value={field.value} mono={field.mono === true} words={copyWords} />
                        ),
                      )}
                    </div>
                  ))}
                </div>
              </Section>
            ) : null}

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
                      ...(view.filing.goamlFiledOn !== null ? [[t('report.fact.goamlFiledOn'), formatDate(view.filing.goamlFiledOn)] as [string, string]] : []),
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
                  action={scope.actions.markReportReady.bind(null, view.id)}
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
                  action={scope.actions.markReportFiled.bind(null, view.id)}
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
}
