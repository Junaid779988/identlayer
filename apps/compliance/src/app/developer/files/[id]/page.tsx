import { Button, FileSpine, IndexCard, Link, PageHeader } from '@identlayer/ui'
import { CircleAlert, Download, ShieldAlert } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import NextLink from 'next/link'
import { notFound } from 'next/navigation'
import { BackLink, CheckList, FileFacts, FileSection, FileStatus, Hash, IntactTag, Notice } from '@/components/files/parts'
import { formatDate, formatDateTime, formatNumber } from '@/i18n/format'
import { getPageContext } from '@/server/context'
import { sharedFileForDeveloper } from '@/server/usecases'
import { recordId, recordOrNull } from '@/components/shell/record'
import { RecordSuspense } from '@/components/shell/RecordSuspense'
import { BUYER_FILE_STEPS, buyerFileCheckLabel } from '@/components/files/check-label'

const STEPS = BUYER_FILE_STEPS

export default async function DeveloperFilePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ download?: string }> }) {
  const page = await getPageContext('developer')
  if (page === null) return null
  const id = recordId((await params).id)
  const downloadRefused = (await searchParams).download === 'refused'
  /* A file not shared with this developer, revoked, or unknown: the same 404. */
  const file = await recordOrNull(sharedFileForDeveloper(page.ctx, { fileId: id }))
  if (file === null) notFound()

  return (
    <RecordSuspense>
      {async () => {
        const t = await getTranslations('developer')
        const f = await getTranslations('files')
        const c = await getTranslations('common')
        const subtitle = t('file.subtitle', { brokerage: file.brokerage, date: formatDate(file.sharedAt) })
        if (file.summary === null || file.checks === null) {
          return (
            <div className="flex flex-col gap-16">
              <BackLink href="/developer">{t('file.back')}</BackLink>
              <PageHeader title={t('file.title', { fileNumber: file.fileNumber })} subtitle={subtitle} />
              <Notice tone="declined" icon={<ShieldAlert aria-hidden size={20} strokeWidth={1.75} />} title={t('file.refusedTitle')} testId="file-refused">
                {t('file.refused', { brokerage: file.brokerage })}
              </Notice>
            </div>
          )
        }

        const summary = file.summary
        const checks = file.checks
        const property = summary.community !== null && summary.unit !== null ? f('pdf.property', { community: summary.community, unit: summary.unit }) : (summary.community ?? f('pdf.propertyNotSet'))

        return (
          <div className="flex flex-col gap-16" data-testid="developer-file">
            <div className="flex flex-col gap-4">
              <BackLink href="/developer">{t('file.back')}</BackLink>
              {file.brokerageLogo !== null ? (
                // eslint-disable-next-line @next/next/no-img-element -- a data: address checked on the server.
                <img src={file.brokerageLogo} alt={file.brokerage} className="h-10 w-auto max-w-[200px] self-start object-contain" data-testid="file-brokerage-logo" />
              ) : null}
              <PageHeader
                title={summary.buyer}
                subtitle={subtitle}
                action={
                  file.hasPdf ? (
                    <Button asChild icon={<Download aria-hidden size={20} strokeWidth={1.75} />}>
                      <a href={`/developer/files/${encodeURIComponent(file.fileId)}/pdf`} download={`${file.fileNumber}.pdf`} data-testid="download-pdf">
                        {t('file.download')}
                      </a>
                    </Button>
                  ) : undefined
                }
              />
              <div className="flex flex-wrap items-center gap-3">
                <FileStatus status={summary.status} label={c(`status.${summary.status}`)} />
                <IntactTag>{t('file.verified')}</IntactTag>
              </div>
            </div>

            {downloadRefused ? (
              <Notice tone="declined" icon={<CircleAlert aria-hidden size={20} strokeWidth={1.75} />} title={t('file.refusedTitle')} testId="download-refused">
                {t('file.refused', { brokerage: file.brokerage })}
              </Notice>
            ) : null}

            <div className="grid gap-16 lg:grid-cols-12 lg:gap-6">
              <div className="flex min-w-0 flex-col gap-16 lg:col-span-8">
                <FileSection id="facts" title={t('file.facts')}>
                  <IndexCard tab={t('file.tab')} sector="lagoon">
                    <FileFacts
                      items={[
                        [t('file.fileNumber'), <span key="number" className="font-mono">{file.fileNumber}</span>],
                        [t('file.issued'), formatDate(summary.issuedAt)],
                        [t('file.brokerage'), summary.brokerage],
                        [t('file.property'), property],
                        [t('file.buyerKind'), f(`pdf.kind.${summary.buyerKind ?? 'individual'}`)],
                        [t('file.issuedBy'), summary.issuedBy ?? t('file.nameNotOnRecord')],
                        [t('file.clearedOn'), summary.clearedAt ? formatDate(summary.clearedAt) : formatDate(summary.issuedAt)],
                        [t('file.access'), t('file.accessValue')],
                      ]}
                    />
                  </IndexCard>
                </FileSection>

                <FileSection id="checks" title={t('file.checksTitle')} description={t('file.checksBody')}>
                  <CheckList items={STEPS.map((step) => ({ id: step, label: buyerFileCheckLabel(step, summary.buyerKind ?? null), state: f(`pdf.state.${checks[step]}`), done: checks[step] === 'done' }))} />
                </FileSection>

                {/* The file spine (brief 6.7), kept in the file at issue: checks done and the clearing decision only (core developerSpineEntries). */}
                <FileSection id="spine" title={t('file.spineTitle')} description={t('file.spineBody')}>
                  <div data-testid="developer-spine">
                    <FileSpine
                      entries={(file.spine ?? []).map((entry) => ({
                        id: entry.hash,
                        at: entry.at,
                        timeLabel: formatDateTime(entry.at),
                        actor: entry.officer ?? (entry.kind === 'buyer_cleared' ? t('file.nameNotOnRecord') : t('file.spineChecks')),
                        summary: t(`file.spineEntry.${entry.kind}`),
                        hash: entry.hash,
                      }))}
                      label={t('file.spineTitle')}
                      expandHashLabel={t('file.expandHash')}
                      collapseHashLabel={t('file.collapseHash')}
                      empty={t('file.spineEmpty')}
                    />
                  </div>
                </FileSection>
              </div>

              <aside className="flex min-w-0 flex-col gap-6 lg:col-span-4" aria-labelledby="integrity-title">
                <div className="flex flex-col gap-6 rounded-index border border-line bg-canvas p-7">
                  <div className="flex flex-col gap-2">
                    <h2 id="integrity-title" className="text-card text-ink">
                      {t('file.integrityTitle')}
                    </h2>
                    <p className="text-body text-ink-2">{t('file.integrityBody')}</p>
                  </div>
                  <div className="flex flex-col gap-2">
                    <p className="text-label font-normal text-ink-2">{t('file.rootHash')}</p>
                    <Hash value={file.rootHash} testId="root-hash" />
                  </div>
                  <div className="flex flex-col gap-2">
                    <p className="text-label font-normal text-ink-2">{t('file.contents')}</p>
                    <ul className="flex flex-col gap-3">
                      {file.entries.map((entry) => (
                        <li key={entry.path} className="flex flex-col gap-1">
                          <span className="font-mono text-label text-ink">{entry.path}</span>
                          <span className="text-caption text-ink-2">{t('file.entry', { size: formatNumber(entry.size) })}</span>
                          <Hash value={entry.sha256} small />
                        </li>
                      ))}
                    </ul>
                  </div>
                  <Link asChild className="text-label">
                    <NextLink href={`/f/${file.fileNumber}`}>{t('file.publicCheck')}</NextLink>
                  </Link>
                </div>
              </aside>
            </div>
          </div>
        )
      }}
    </RecordSuspense>
  )
}
