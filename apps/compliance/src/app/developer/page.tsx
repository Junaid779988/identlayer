import { EmptyState, FilesIllustration, IndexCard, PageHeader, StatusPill, type Status } from '@identlayer/ui'
import { getTranslations } from 'next-intl/server'
import { formatDate, plural } from '@/i18n/format'
import { getPageContext } from '@/server/context'
import { sharedFilesForDeveloper } from '@/server/usecases'

const PILL: Record<'with_compliance' | 'cleared' | 'declined', Status> = { with_compliance: 'progress', cleared: 'cleared', declined: 'declined' }

export default async function DeveloperHome() {
  const page = await getPageContext('developer')
  if (page === null) return null
  const files = await sharedFilesForDeveloper(page.ctx)
  const t = await getTranslations('developer')
  const c = await getTranslations('common')
  return (
    <div className="flex flex-col gap-8">
      <PageHeader title={t('home.title')} subtitle={t('home.subtitle', plural(files.length))} />
      {files.length === 0 ? (
        <EmptyState illustration={<FilesIllustration />} message={t('home.empty')} />
      ) : (
        <ul className="grid gap-6 md:grid-cols-2" data-testid="buyer-files">
          {files.map((file) => (
            <li key={file.fileId}>
              <IndexCard tab={t('home.tab')} sector="lagoon" className="flex flex-col gap-3">
                {file.summary === null ? (
                  <>
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <h2 className="text-card text-ink">{t('home.refusedTitle')}</h2>
                      <StatusPill status="hold" label={c('status.on_hold')} size="sm" />
                    </div>
                    <p className="text-body text-ink-2">{t('home.refused')}</p>
                  </>
                ) : (
                  <>
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <h2 className="text-card text-ink">
                        {file.summary.community !== null && file.summary.unit !== null
                          ? c('deal.title', { community: file.summary.community, unit: file.summary.unit })
                          : c('deal.untitled')}
                      </h2>
                      <StatusPill status={PILL[file.summary.status]} label={c(`status.${file.summary.status}`)} size="sm" />
                    </div>
                    <p className="text-body text-ink-2">{file.summary.buyer}</p>
                    <p className="text-caption text-ink-2">
                      {t('home.from', { brokerage: file.summary.brokerage })}. {t('home.shared', { date: formatDate(file.sharedAt) })}. {t('home.intact')}.
                    </p>
                  </>
                )}
              </IndexCard>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
