import { Button, PageHeader, StatusPill, SummaryCard } from '@identlayer/ui'
import { Download, FileText, ShieldAlert, ShieldCheck } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import { Section } from '@/components/console/parts'
import { ContentsList, IndexPreview, periodText, RefusalCard } from '@/components/inspection/parts'
import { formatDate, formatDateTime, formatNumber } from '@/i18n/format'
import { inspectionPackForOfficer, UseCaseError, type InspectionPackView } from '@/server/usecases'
import type { ConsoleScope } from '@/components/console/scope'
import { ScreenTop } from './frame'
import { recordId } from '@/components/shell/record'

export async function InspectionPackScreen({ scope, params }: { scope: ConsoleScope; params: { id: string } }) {
  const t = await getTranslations('inspection')
  const c = await getTranslations('common')
  const p = await getTranslations('programme')
  let view: InspectionPackView
  try {
    view = await inspectionPackForOfficer(scope.ctx, { packId: recordId(params.id) })
  } catch (error) {
    if (error instanceof UseCaseError && (error.code === 'not_found' || error.code === 'invalid_input')) return null
    if (error instanceof UseCaseError && error.code === 'not_permitted') {
      return async () => (
        <div className="flex flex-col gap-16">
          <div className="flex flex-col gap-4">
            <ScreenTop scope={scope} list="inspection" label={t('detail.back')} />
            <PageHeader title={t('title')} subtitle={t('subtitle')} />
          </div>
          <RefusalCard t={t} reason="not_named_officer" />
        </div>
      )
    }
    throw error
  }
  /* The record is read, and the page has answered 404 if it is not there. The rest renders under the page's skeleton. */
  return async () => {
    const base = `${scope.base}/inspection/${encodeURIComponent(view.packId)}`
    const index = view.index

    return (
      <div className="flex flex-col gap-16">
        <div className="flex flex-col gap-4">
          <ScreenTop scope={scope} list="inspection" label={t('detail.back')} />
          <PageHeader
            title={index ? t('detail.title', { period: periodText(t, index.period) }) : t('title')}
            subtitle={index ? t('detail.subtitle', { name: index.exportedBy.name ?? t('detail.accessUnknown'), date: formatDate(view.exportedAt) }) : formatDate(view.exportedAt)}
          />
          {view.intact ? (
            <div className="flex flex-wrap gap-3">
              <Button asChild variant="primary" icon={<Download aria-hidden size={20} strokeWidth={1.75} />}>
                <a href={`${base}/zip`} download data-testid="inspection-download-zip">
                  {t('detail.downloadZip')}
                </a>
              </Button>
              <Button asChild variant="secondary" icon={<FileText aria-hidden size={20} strokeWidth={1.75} />}>
                <a href={`${base}/pdf`} download data-testid="inspection-download-pdf">
                  {t('detail.downloadIndex')}
                </a>
              </Button>
            </div>
          ) : (
            <div role="alert" className="flex max-w-reading flex-col gap-2 rounded-index border border-line bg-surface p-7" data-testid="inspection-changed">
              <StatusPill status="declined" label={t('detail.changedTitle')} />
              <p className="text-body text-ink-2">{t('detail.changedBody')}</p>
            </div>
          )}
        </div>

        {/* 6 + 3 + 3 of twelve columns (brief 6.5). */}
        <div className="grid gap-6 md:grid-cols-12">
          <SummaryCard className="md:col-span-6" tone={view.intact ? 'cleared' : 'declined'} label={t('detail.integrity')} data-testid="inspection-integrity">
            <div className="flex min-w-0 flex-col gap-4">
              {view.intact ? (
                <p className="flex items-start gap-2 text-label">
                  <ShieldCheck aria-hidden size={20} strokeWidth={1.75} className="shrink-0" />
                  {t('detail.integrityOk')}
                </p>
              ) : (
                <p className="flex items-start gap-2 text-label">
                  <ShieldAlert aria-hidden size={20} strokeWidth={1.75} className="shrink-0" />
                  {t('detail.changedTitle')}
                </p>
              )}
              <dl className="flex flex-col gap-3">
                <div className="flex flex-col gap-1">
                  <dt className="text-caption">{t('detail.rootHash')}</dt>
                  <dd className="font-mono text-caption font-normal break-all" data-testid="inspection-root-hash">
                    {view.rootHash}
                  </dd>
                </div>
                {view.zip ? (
                  <div className="flex flex-col gap-1">
                    <dt className="text-caption">{t('detail.zipHash')}</dt>
                    <dd className="font-mono text-caption font-normal break-all" data-testid="inspection-zip-hash">
                      {view.zip.sha256}
                    </dd>
                  </div>
                ) : null}
              </dl>
            </div>
          </SummaryCard>
          <SummaryCard className="md:col-span-3" tone="cobalt" label={t('detail.deals')} figure={index ? formatNumber(index.deals.length) : '0'} />
          <SummaryCard className="md:col-span-3" tone="lagoon" label={t('detail.reports')} figure={index ? formatNumber(index.reports.length) : '0'} />
        </div>

        {index ? (
          <Section id="preview" title={t('detail.preview')} description={t('detail.previewBody')}>
            <IndexPreview t={t} c={c} p={p} index={index} />
          </Section>
        ) : null}

        <Section id="contents" title={t('detail.contents')} description={t('detail.contentsBody')}>
          <ContentsList t={t} entries={view.entries} />
        </Section>

        <Section id="access" title={t('detail.access')} description={t('detail.accessBody')}>
          <ul className="flex flex-col gap-2" data-testid="inspection-access">
            {view.access.map((row, i) => (
              <li key={`${row.at}-${i}`} className="text-body text-ink-2">
                {t('detail.accessRow', { name: row.viewer ?? t('detail.accessUnknown'), date: formatDateTime(row.at) })}
              </li>
            ))}
          </ul>
        </Section>
      </div>
    )
  }
}
