import type { getTranslations } from 'next-intl/server'
import type { ReactNode } from 'react'
import type { AccountErrorWords } from '@/components/account/AccountForm'
import { DeskDeadline } from '@/components/desk/parts'
import type { QueueItem } from '@/server/usecases'

type T = Awaited<ReturnType<typeof getTranslations<'desk'>>>

export function deskErrors(t: T): AccountErrorWords {
  return {
    invalid_input: t('errors.invalid_input'),
    not_permitted: t('errors.not_permitted'),
    not_found: t('errors.not_found'),
    blocked: t('errors.blocked'),
    conflict: t('errors.conflict'),
    not_configured: t('errors.not_configured'),
    error: t('errors.error'),
  }
}

/**
 * One queue item without party names: what kind of work, which record, its
 * deadline from the pack, and the way in. `record` is the item's record named
 * by the page in the client's sector nouns (sectorNouns `title`; stale review,
 * 11 December 2026): a deal, a sale or an engagement.
 */
export function DeskQueueRow({ item, t, record, client, action }: { item: QueueItem; t: T; record: string; client?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between md:gap-6" data-deadline-kind={item.deadline.kind}>
      <div className="flex min-w-0 flex-col gap-1">
        <span className="text-label text-ink">{t(`kind.${item.kind}`)}</span>
        <span className="text-caption text-ink-2">
          {client !== undefined ? `${client}. ` : ''}
          {record}
        </span>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-4 md:justify-end">
        <DeskDeadline t={t} deadline={item.deadline} />
        {action}
      </div>
    </div>
  )
}
