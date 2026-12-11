import { Link } from '@identlayer/ui'
import NextLink from 'next/link'
import { formatDate } from '@/i18n/format'
import type { QueueItem } from '@/server/usecases'
import { ConsoleTable, type ConsoleColumn, type ConsoleRow } from './DenseMode'
import { deadlineSort, tableWords } from './dense'
import { DeadlineBadge, dealTitle, queueDetail, queueHref, queueWhat, type CommonT, type ConsoleT } from './parts'

/** The queue's dense table (brief 6.7): the same items in the same order as the row cards, one row each. Used by the console home and /console/queue. */
export function QueueTable({ t, c, items, caption, testId = 'queue-table', returnPath }: { t: ConsoleT; c: CommonT; items: readonly QueueItem[]; caption: string; testId?: string; returnPath?: string }) {
  const rows: ConsoleRow[] = items.map((item) => {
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
              <NextLink href={queueHref(item, '/console', returnPath)}>
                {item.kind === 'report' || item.kind === 'identity_failed' || item.kind === 'reassessment_needed' ? t('action.open') : t('action.review')}
                <span className="sr-only">{t('action.about', { what })}</span>
              </NextLink>
            </Link>
          ),
        },
      },
    }
  })
  const columns: ConsoleColumn[] = [
    { id: 'deal', header: t('dense.queue.deal') },
    { id: 'what', header: t('dense.queue.what') },
    { id: 'detail', header: t('dense.queue.detail'), sortable: false },
    { id: 'deadline', header: t('dense.queue.deadline') },
    { id: 'since', header: t('dense.queue.since'), mono: true },
    { id: 'open', header: t('dense.queue.open'), sortable: false },
  ]
  return <ConsoleTable testId={testId} words={tableWords(t, caption)} columns={columns} rows={rows} />
}
