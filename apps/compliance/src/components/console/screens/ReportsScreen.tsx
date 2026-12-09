import { ArcsIllustration, EmptyState, Link, PageHeader, RowCard, StatusPill, SummaryCard } from '@identlayer/ui'
import { getTranslations } from 'next-intl/server'
import NextLink from 'next/link'
import { OfficerForm } from '@/components/console/OfficerForm'
import { DeadlineBadge, dealTitle, formErrors, Section, type CommonT, type ConsoleT } from '@/components/console/parts'
import { formatDate, plural } from '@/i18n/format'
import type { ConsoleScope } from '@/components/console/scope'
import { reportsForOfficer, reportSubjects, type ReportSummary } from '@/server/usecases'

const STATUS = { draft: 'progress', ready: 'hold', filed: 'cleared' } as const

function ReportRows({ t, c, base, reports, testId }: { t: ConsoleT; c: CommonT; base: string; reports: readonly ReportSummary[]; testId: string }) {
  return (
    <ul className="flex flex-col gap-3" data-testid={testId}>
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

  return (
    <div className="flex flex-col gap-12">
      <div className="flex flex-col gap-6">
        {scope.banner}
        <PageHeader title={t('reports.title')} subtitle={t('reports.subtitle', plural(drafts.length + ready.length))} />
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
          <ReportRows t={t} c={c} base={scope.base} reports={drafts} testId="report-drafts" />
        </Section>
      ) : null}
      {ready.length > 0 ? (
        <Section id="ready" title={t('reports.ready')} description={t('reports.readyBody')}>
          <ReportRows t={t} c={c} base={scope.base} reports={ready} testId="report-ready" />
        </Section>
      ) : null}
      {filed.length > 0 ? (
        <Section id="filed" title={t('reports.filed')} description={t('reports.filedBody')}>
          <ReportRows t={t} c={c} base={scope.base} reports={filed} testId="report-filed" />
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
  )
}
