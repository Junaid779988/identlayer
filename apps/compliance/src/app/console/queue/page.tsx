import { EmptyState, FilesIllustration, PageHeader } from '@identlayer/ui'
import { getTranslations } from 'next-intl/server'
import { FilterLinks, QueueList } from '@/components/console/parts'
import { plural } from '@/i18n/format'
import { getPageContext } from '@/server/context'
import { queueForOfficer } from '@/server/usecases'

const KINDS = ['match_review', 'report', 'decision_needed', 'identity_failed'] as const
type Kind = (typeof KINDS)[number]

export default async function QueuePage({ searchParams }: { searchParams: Promise<{ kind?: string | string[] }> }) {
  const page = await getPageContext('console')
  if (page === null) return null
  const queue = await queueForOfficer(page.ctx)
  const t = await getTranslations('console')
  const c = await getTranslations('common')

  const asked = (await searchParams).kind
  const kind = KINDS.find((item) => item === asked) as Kind | undefined
  const shown = kind === undefined ? queue : queue.filter((item) => item.kind === kind)
  const count = (value: Kind) => queue.filter((item) => item.kind === value).length

  return (
    <div className="flex flex-col gap-8">
      <PageHeader title={t('queue.title')} subtitle={t('queue.subtitle', plural(queue.length))} />
      <FilterLinks
        label={t('queue.filterLabel')}
        items={[
          { href: '/console/queue', label: t('queue.kind.all'), count: queue.length, current: kind === undefined },
          ...KINDS.map((value) => ({ href: `/console/queue?kind=${value}`, label: t(`queue.kind.${value}`), count: count(value), current: kind === value })),
        ]}
      />
      {shown.length === 0 ? (
        <EmptyState illustration={<FilesIllustration />} message={kind === undefined ? t('home.empty') : t('queue.emptyKind')} />
      ) : (
        <QueueList t={t} c={c} items={shown} />
      )}
    </div>
  )
}
