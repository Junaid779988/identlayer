import { ArcsIllustration, EmptyState, Link, RowCard, StatusPill, SummaryCard } from '@identlayer/ui'
import type { DealView } from '@identlayer/core'
import { getTranslations } from 'next-intl/server'
import NextLink from 'next/link'
import { OfficerForm } from '@/components/console/OfficerForm'
import { DeadlineBadge, dealTitle, formErrors, Section, type CommonT, type ConsoleT } from '@/components/console/parts'
import { formatDate, plural } from '@/i18n/format'
import type { ConsoleScope } from '@/components/console/scope'
import { reportsForOfficer, reportSubjects, type ReportSummary } from '@/server/usecases'
import { ConsoleTable, DenseHeader, DenseModeProvider, type ConsoleColumn, type ConsoleRow } from '@/components/console/DenseMode'
import { consoleViewFor, deadlineSort, saveConsoleView, tableWords, DenseSwitch } from '@/components/console/dense'

const STATUS = { draft: 'progress', ready: 'hold', filed: 'cleared' } as const

function ReportRows({ t, c, base, reports, testId }: { t: ConsoleT; c: CommonT; base: string; reports: readonly ReportSummary[]; testId: string }) {
  return (
    <ul className="flex flex-col gap-6" data-testid={testId}>
      {reports.map((report) => (
        <li key={report.id} data-report-type={report.type}>
          <RowCard interactive className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between md:gap-6">
            <div className="flex min-w-0 flex-col gap-1">
              <p className="text-label text-ink">{report.typeName}</p>
              <p className="text-body text-ink-2">
                {dealTitle(t, c, report.deal)}
                {report.partyName ? `. ${report.partyName}` : ''}
              </p>
              <p className="text-caption font-normal text-ink-2">
                {report.raisedBy === 'officer_decision' ? t('reports.raisedByOfficer') : t('reports.raisedByEngine')}
                {report.status !== 'filed' && report.gaps > 0 ? ` ${t('item.report_gaps', plural(report.gaps))}` : ''}
                {report.filedAt ? ` ${t('reports.filedOn', { date: formatDate(report.filedAt) })}` : ''}
              </p>
            </div>
            <div className="flex shrink-0 flex-col items-start gap-3 md:items-end">
              <StatusPill size="sm" status={STATUS[report.status]} label={t(`reports.status.${report.status}`)} />
              <DeadlineBadge t={t} deadline={report.deadline} />
              <Link asChild className="text-label">
                <NextLink href={`${base}/reports/${encodeURIComponent(report.id)}`}>
                  {t('action.open')}
                  <span className="sr-only">{t('action.about', { what: `${report.typeName}, ${dealTitle(t, c, report.deal)}` })}</span>
                </NextLink>
              </Link>
            </div>
          </RowCard>
        </li>
      ))}
    </ul>
  )
}

/** The dense table of one group of reports: the same facts as the row cards (brief 6.7). */
function ReportTable({ t, c, base, reports, testId, caption, filed }: { t: ConsoleT; c: CommonT; base: string; reports: readonly ReportSummary[]; testId: string; caption: string; filed: boolean }) {
  const none = <span className="text-ink-2">{t('dense.none')}</span>
  const rows: ConsoleRow[] = reports.map((report) => {
    const deal = dealTitle(t, c, report.deal)
    const raisedBy = report.raisedBy === 'officer_decision' ? t('dense.reports.officer') : t('dense.reports.engine')
    return {
      id: report.id,
      cells: {
        type: { node: <span className="font-medium">{report.typeName}</span>, sort: report.typeName },
        deal: { node: deal, sort: deal },
        party: { node: report.partyName ?? none, sort: report.partyName ?? '' },
        raisedBy: { node: raisedBy, sort: raisedBy },
        gaps: { node: plural(report.gaps).n, sort: report.gaps },
        status: { node: <StatusPill size="sm" status={STATUS[report.status]} label={t(`reports.status.${report.status}`)} />, sort: report.status },
        deadline: { node: <DeadlineBadge t={t} deadline={report.deadline} align="start" />, sort: deadlineSort(report.deadline) },
        filed: { node: report.filedAt ? formatDate(report.filedAt) : none, sort: report.filedAt ?? '' },
        open: {
          node: (
            <Link asChild className="text-label">
              <NextLink href={`${base}/reports/${encodeURIComponent(report.id)}`}>
                {t('action.open')}
                <span className="sr-only">{t('action.about', { what: `${report.typeName}, ${deal}` })}</span>
              </NextLink>
            </Link>
          ),
        },
      },
    }
  })
  const column = (id: 'type' | 'deal' | 'party' | 'raisedBy' | 'gaps' | 'status' | 'deadline' | 'filed' | 'open'): ConsoleColumn => ({
    id,
    header: t(`dense.reports.${id}`),
    sortable: id !== 'open',
    ...(id === 'gaps' ? { mono: true, align: 'end' as const } : id === 'filed' ? { mono: true } : {}),
  })
  const ids = filed ? (['type', 'deal', 'party', 'raisedBy', 'filed', 'open'] as const) : (['type', 'deal', 'party', 'raisedBy', 'gaps', 'status', 'deadline', 'open'] as const)
  return <ConsoleTable testId={`${testId}-table`} words={tableWords(t, caption)} columns={ids.map(column)} rows={rows} />
}

/** Row cards or the dense table, as the person chose. */
function ReportList(props: { t: ConsoleT; c: CommonT; base: string; reports: readonly ReportSummary[]; testId: string; caption: string; filed: boolean; listView: DealView }) {
  return <DenseSwitch view={props.listView} cards={<ReportRows {...props} />} table={<ReportTable {...props} />} />
}

/**
 * The reports list (drafts, ready, filed) and "Raise a report". The form
 * posts to the scope's raiseReport: flagSuspicion on the console,
 * deskFlagSuspicion on the desk. Both refuse anyone but the named officer.
 */
export async function ReportsScreen({ scope }: { scope: ConsoleScope }) {
  const { drafts, ready, filed } = await reportsForOfficer(scope.ctx)
  const subjects = await reportSubjects(scope.ctx)
  const t = await getTranslations('console')
  const c = await getTranslations('common')
  const none = drafts.length + ready.length + filed.length === 0

  const listView = await consoleViewFor(scope)
  return (
    <DenseModeProvider initialView={listView} saveView={saveConsoleView(scope)}>
    <div className="flex flex-col gap-16">
      <div className="flex flex-col gap-6">
        {scope.banner}
        <DenseHeader title={t('reports.title')} subtitle={t('reports.subtitle', plural(drafts.length + ready.length))} toggleLabel={t('dense.toggle')} saveFailed={t('dense.notSaved')} />
      </div>
      <p className="max-w-reading text-body text-ink-2">{t('reports.notFiledHere')}</p>

      {/* 6 + 3 + 3 of twelve columns (brief 6.5). */}
      <div className="grid gap-6 md:grid-cols-12">
        <SummaryCard className="md:col-span-6" tone="lagoon" label={t('reports.summary.drafts')} figure={plural(drafts.length).n} data-testid="count-drafts" />
        <SummaryCard className="md:col-span-3" tone="hold" label={t('reports.summary.ready')} figure={plural(ready.length).n} />
        <SummaryCard className="md:col-span-3" tone="cleared" label={t('reports.summary.filed')} figure={plural(filed.length).n} />
      </div>

      {none ? <EmptyState illustration={<ArcsIllustration />} message={t('reports.empty')} /> : null}

      {drafts.length > 0 ? (
        <Section id="drafts" title={t('reports.drafts')} description={t('reports.draftsBody')}>
          <ReportList t={t} c={c} base={scope.base} reports={drafts} testId="report-drafts" caption={t('dense.reports.captionDrafts')} filed={false} listView={listView} />
        </Section>
      ) : null}
      {ready.length > 0 ? (
        <Section id="ready" title={t('reports.ready')} description={t('reports.readyBody')}>
          <ReportList t={t} c={c} base={scope.base} reports={ready} testId="report-ready" caption={t('dense.reports.captionReady')} filed={false} listView={listView} />
        </Section>
      ) : null}
      {filed.length > 0 ? (
        <Section id="filed" title={t('reports.filed')} description={t('reports.filedBody')}>
          <ReportList t={t} c={c} base={scope.base} reports={filed} testId="report-filed" caption={t('dense.reports.captionFiled')} filed listView={listView} />
        </Section>
      ) : null}

      {subjects.canDecide && subjects.types.length > 0 ? (
        <Section id="raise" title={t('raise.title')} description={t('raise.body')}>
          <OfficerForm
            testId="raise-report-form"
            action={scope.actions.raiseReport}
            submit={t('raise.submit')}
            submitting={t('raise.submitting')}
            done={t('raise.done')}
            errors={formErrors(t)}
            buttonVariant="secondary"
            fields={[
              {
                kind: 'radio',
                name: 'reportType',
                label: t('raise.type'),
                required: t('raise.typeRequired'),
                options: subjects.types.map((type) => ({ value: type.code, label: type.name, ...(type.description ? { hint: type.description } : {}) })),
              },
              {
                kind: 'select',
                name: 'subject',
                label: t('raise.subject'),
                hint: t('raise.subjectHint'),
                required: t('raise.subjectRequired'),
                placeholder: t('raise.subjectPlaceholder'),
                options: [
                  ...subjects.deals.map((deal) => ({ value: `deal:${deal.dealId}`, label: t('raise.dealOption', { deal: dealTitle(t, c, deal) }) })),
                  ...subjects.parties.map((party) => ({ value: `party:${party.partyId}`, label: t('raise.partyOption', { party: party.name }) })),
                ],
              },
              { kind: 'textarea', name: 'reason', label: t('raise.reason'), hint: t('raise.reasonHint'), required: t('raise.reasonRequired'), maxLength: 8000 },
            ]}
          />
        </Section>
      ) : null}
    </div>
    </DenseModeProvider>
  )
}
