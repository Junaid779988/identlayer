import { EmptyState, FilesIllustration } from '@identlayer/ui'
import { getTranslations } from 'next-intl/server'
import { FilterLinks, QueueList } from '@/components/console/parts'
import { QueueTable } from '@/components/console/queueTable'
import { DenseHeader, DenseModeProvider } from '@/components/console/DenseMode'
import { consoleViewFor, saveConsoleView, DenseSwitch } from '@/components/console/dense'
import { consoleScope } from '@/app/console/scope'
import { plural } from '@/i18n/format'
import { getPageContext } from '@/server/context'
import { queueForOfficer } from '@/server/usecases'
import { sectorPage } from '@/app/console/rail'

const KINDS = ['match_review', 'report', 'decision_needed', 'identity_failed', 'reassessment_needed'] as const
type Kind = (typeof KINDS)[number]

export default async function QueuePage({ searchParams }: { searchParams: Promise<{ kind?: string | string[] }> }) {
  await sectorPage('/console/queue')
  const page = await getPageContext('console')
  if (page === null) return null
  const queue = await queueForOfficer(page.ctx)
  const scope = await consoleScope(page.ctx)
  const t = await getTranslations('console')
  const c = await getTranslations('common')

  const asked = (await searchParams).kind
  const kind = KINDS.find((item) => item === asked) as Kind | undefined
  const shown = kind === undefined ? queue : queue.filter((item) => item.kind === kind)
  const count = (value: Kind) => queue.filter((item) => item.kind === value).length

  const listView = await consoleViewFor(scope)
  return (
    <DenseModeProvider initialView={listView} saveView={saveConsoleView(scope)}>
      <div className="flex flex-col gap-16">
        <DenseHeader title={t('queue.title')} subtitle={t('queue.subtitle', plural(queue.length))} toggleLabel={t('dense.toggle')} saveFailed={t('dense.notSaved')} />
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
          <DenseSwitch
            view={listView}
            cards={<QueueList t={t} c={c} returnPath="/console/queue" items={shown} />}
            table={<QueueTable t={t} c={c} returnPath="/console/queue" items={shown} caption={t('dense.queue.caption')} />}
          />
        )}
      </div>
    </DenseModeProvider>
  )
}
