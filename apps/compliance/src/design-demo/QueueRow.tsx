import { DeadlineChip, Link, RowCard } from '@identlayer/ui'
import type { QueueItem } from './data'
import type { Messages } from './messages'

/** One queue item as a row card: what it is, why it is here, how long is left, and the next step. */
export function QueueRow({ t, item, selected }: { t: Messages; item: QueueItem; selected?: boolean }) {
  const copy = t.queue[item.key]
  return (
    <RowCard status={item.status} statusLabel={t.statusName[item.status]} interactive selected={selected}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
        <div className="flex min-w-0 flex-col">
          <span className="text-label text-ink">{copy.title}</span>
          <span className="text-label font-normal text-ink-2">{copy.note}</span>
        </div>
        <div className="flex shrink-0 items-center gap-4">
          <DeadlineChip businessDaysRemaining={item.days} label={copy.due} />
          <Link href="#record" className="text-label">
            {item.status === 'hold' || item.status === 'declined' ? t.action.review : t.action.open}
          </Link>
        </div>
      </div>
    </RowCard>
  )
}
