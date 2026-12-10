import { EmptyState, FilesIllustration, Link } from '@identlayer/ui'
import { getTranslations } from 'next-intl/server'
import NextLink from 'next/link'
import { DeadlineBadge, dealTitle, FilterLinks, QueueList, queueDetail, queueHref, queueWhat } from '@/components/console/parts'
import { ConsoleTable, DenseHeader, DenseModeProvider, DenseSwitch, type ConsoleRow } from '@/components/console/DenseMode'
import { consoleViewFor, deadlineSort, saveConsoleView, tableWords } from '@/components/console/dense'
import { consoleScope } from '@/app/console/scope'
import { formatDate, plural } from '@/i18n/format'
import { getPageContext } from '@/server/context'
import { queueForOfficer } from '@/server/usecases'

const KINDS = ['match_review', 'report', 'decision_needed', 'identity_failed'] as const
type Kind = (typeof KINDS)[number]

export default async function QueuePage({ searchParams }: { searchParams: Promise<{ kind?: string | string[] }> }) {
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

  /* The dense table: the same items in the same order, one row each (brief 6.7). */
  const rows: ConsoleRow[] = shown.map((item) => {
    const deal = dealTitle(t, c, item.dealId === null ? null : { dealId: item.dealId, community: item.community, unit: item.unit })
    const what = queueWhat(t, item)
    const detail = queueDetail(t, item)
    return {
      id: item.id,
      cells: {
        deal: { node: <span className="font-medium">{deal}</span>, sort: deal },
        what: { node: what, sort: what },
        detail: { node: detail ?? <span className="text-ink-2">{t('dense.none')}</span>, sort: detail ?? '' },
        deadline: { node: <DeadlineBadge t={t} deadline={item.deadline} align="start" />, sort: deadlineSort(item.deadline) },
        since: { node: formatDate(item.since), sort: item.since },
        open: {
          node: (
            <Link asChild className="text-label">
              <NextLink href={queueHref(item)}>
                {item.kind === 'report' || item.kind === 'identity_failed' ? t('action.open') : t('action.review')}
                <span className="sr-only">{t('action.about', { what })}</span>
              </NextLink>
            </Link>
          ),
        },
      },
    }
  })

  return (
    <DenseModeProvider initialView={await consoleViewFor(scope)} saveView={saveConsoleView(scope)}>
      <div className="flex flex-col gap-8">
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
            cards={<QueueList t={t} c={c} items={shown} />}
            table={
              <ConsoleTable
                testId="queue-table"
                words={tableWords(t, t('dense.queue.caption'))}
                columns={[
                  { id: 'deal', header: t('dense.queue.deal') },
                  { id: 'what', header: t('dense.queue.what') },
                  { id: 'detail', header: t('dense.queue.detail'), sortable: false },
                  { id: 'deadline', header: t('dense.queue.deadline') },
                  { id: 'since', header: t('dense.queue.since'), mono: true },
                  { id: 'open', header: t('dense.queue.open'), sortable: false },
                ]}
                rows={rows}
              />
            }
          />
        )}
      </div>
    </DenseModeProvider>
  )
}
