import { DeadlineChip } from '@identlayer/ui'
import type { getTranslations } from 'next-intl/server'
import type { AccountErrorWords } from '@/components/account/AccountForm'
import { formatDate } from '@/i18n/format'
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

/** One queue item without party names: what kind of work, which deal, and its deadline from the pack. */
export function DeskQueueRow({ item, t, client }: { item: QueueItem; t: T; client?: string }) {
  const deadline = item.deadline
  return (
    <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
      <div className="flex min-w-0 flex-col gap-1">
        <span className="text-label text-ink">{t(`kind.${item.kind}`)}</span>
        <span className="text-caption text-ink-2">
          {client !== undefined ? `${client}. ` : ''}
          {item.community !== null && item.unit !== null ? t('client.deal', { community: item.community, unit: item.unit }) : t('client.noDeal')}
        </span>
      </div>
      {deadline.kind === 'due' ? (
        <DeadlineChip businessDaysRemaining={deadline.businessDaysRemaining} label={deadline.businessDaysRemaining < 0 ? t('deadline.overdue', { date: formatDate(deadline.dueOn) }) : t('deadline.due', { date: formatDate(deadline.dueOn) })} />
      ) : (
        <span className="text-caption text-ink-2">{t(`deadline.${deadline.kind}`)}</span>
      )}
    </div>
  )
}
