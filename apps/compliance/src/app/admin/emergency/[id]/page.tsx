import { ICON_SIZE, Link, PageHeader } from '@identlayer/ui'
import { ArrowLeft, Lock, TriangleAlert } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import NextLink from 'next/link'
import { notFound } from 'next/navigation'
import { Facts, Note, Section } from '@/components/account/parts'
import { formatDate, formatDateTime, plural } from '@/i18n/format'
import { getPageContext } from '@/server/context'
import { emergencyRecordForPlatform } from '@/server/usecases'
import { RecordSuspense } from '@/components/shell/RecordSuspense'
import { recordId, recordOrNull } from '@/components/shell/record'

export const dynamic = 'force-dynamic'

/**
 * One organisation's records, read under the person's own live emergency
 * access grant (brief, section 5). Read only: there is nothing to act on
 * here. Opening this page writes each read to the organisation's access log,
 * where its owner and compliance officers see it. A grant that has ended, or
 * is someone else's, is a 404 like any unknown id.
 */
export default async function EmergencyRecord({ params }: { params: Promise<{ id: string }> }) {
  const page = await getPageContext('admin')
  if (page === null) return null
  const { id } = await params
  const view = await recordOrNull(emergencyRecordForPlatform(page.ctx, { grantId: recordId(id) }))
  if (view === null) notFound()

  return (
    <RecordSuspense>
      {async () => {
        const t = await getTranslations('admin')
        return (
          <div className="flex flex-col gap-16" data-testid="emergency-record">
            <div className="flex flex-col gap-4">
              <Link asChild quiet>
                <NextLink href="/admin/emergency" className="inline-flex items-center gap-2">
                  <ArrowLeft aria-hidden size={ICON_SIZE.inline} strokeWidth={1.75} />
                  {t('emergencyAccess.record.back')}
                </NextLink>
              </Link>
              <PageHeader title={view.organisation.name} subtitle={t('emergencyAccess.record.subtitle', { until: formatDateTime(view.grant.expiresAt) })} />
            </div>
            <Note icon={<TriangleAlert size={20} strokeWidth={1.75} />} tone="hold">
              {t('emergencyAccess.body')}
            </Note>

            <Facts
              testId="emergency-record-facts"
              items={[
                [t('emergencyAccess.record.reason'), view.grant.reason],
                [t('emergencyAccess.record.window'), t('emergencyAccess.window', { from: formatDateTime(view.grant.grantedAt), until: formatDateTime(view.grant.expiresAt) })],
                [t('emergencyAccess.record.parties'), plural(view.counts.parties).n],
                [t('emergencyAccess.record.deals'), plural(view.counts.deals).n],
                [t('emergencyAccess.record.filings'), plural(view.filings).n],
              ]}
            />

            <Section id="reports" title={t('emergencyAccess.record.reports')}>
              {view.reports.length === 0 ? (
                <p className="text-body text-ink-2">{t('emergencyAccess.record.reportsEmpty')}</p>
              ) : (
                <ul className="flex flex-col divide-y divide-line rounded-index border border-line bg-canvas" data-testid="emergency-record-reports">
                  {view.reports.map((report) => (
                    <li key={report.id} className="flex flex-col gap-1 p-4 md:flex-row md:items-center md:justify-between md:gap-6" data-report={report.id}>
                      <span className="text-body text-ink">
                        {t('emergencyAccess.record.reportLine', { type: report.type, status: t(`emergencyAccess.record.reportStatus.${report.status}`), date: formatDate(report.createdAt) })}
                      </span>
                      <span className="text-caption text-ink-2 tabular-nums">
                        {report.dueAt === null ? t('emergencyAccess.record.noDue') : t('emergencyAccess.record.due', { date: formatDate(report.dueAt) })}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Section>

            <Section id="events" title={t('emergencyAccess.record.events')} description={t('emergencyAccess.record.eventsBody')}>
              {view.events.length === 0 ? (
                <p className="text-body text-ink-2">{t('emergencyAccess.record.eventsEmpty')}</p>
              ) : (
                <div className="flex flex-col gap-3">
                {view.eventsTotal > view.events.length ? (
                  <p className="text-caption text-ink-2" data-testid="emergency-record-events-shown">
                    {t('emergencyAccess.record.eventsShown', { shown: plural(view.events.length).n, total: plural(view.eventsTotal).n })}
                  </p>
                ) : null}
                <ol className="flex flex-col divide-y divide-line rounded-index border border-line bg-canvas" data-testid="emergency-record-events">
                  {view.events.map((event, index) => (
                    <li key={`${event.at}:${index}`} className="flex flex-col gap-1 p-4">
                      <span className="flex flex-wrap items-center gap-3">
                        <span className="text-body break-words text-ink">{event.summary}</span>
                        {event.officerOnly ? (
                          <span className="inline-flex items-center gap-1 text-caption text-ink-2">
                            <Lock aria-hidden size={ICON_SIZE.inline} strokeWidth={1.75} />
                            {t('emergencyAccess.record.officerOnly')}
                          </span>
                        ) : null}
                      </span>
                      <span className="text-caption text-ink-2 tabular-nums">
                        <time dateTime={event.at}>{formatDateTime(event.at)}</time> <span className="font-mono">{event.kind}</span>
                      </span>
                    </li>
                  ))}
                </ol>
                </div>
              )}
            </Section>
          </div>
        )
      }}
    </RecordSuspense>
  )
}
