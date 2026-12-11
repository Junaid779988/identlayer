import { IndexCard, PageHeader } from '@identlayer/ui'
import { Wrench } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import { ConfirmAction } from '@/components/account/ConfirmAction'
import { Note, Section, StatePill } from '@/components/account/parts'
import { formatDateTime, plural } from '@/i18n/format'
import { getPageContext } from '@/server/context'
import { operatorQueueForPlatform, type OperatorQueueItem } from '@/server/usecases'
import { markOperatorTaskDoneAction } from '@/app/admin/actions'
import { adminErrors } from '@/app/admin/errors'

export const dynamic = 'force-dynamic'

/**
 * The operator queue (open question 114): the clean-ups the app could not
 * finish after a failed step. Platform owners and admins only. "Record as
 * done" adds an event to the platform's record; the task's own event is
 * never changed.
 */
export default async function AdminOperatorQueue() {
  const page = await getPageContext('admin')
  if (page === null) return null
  const items = await operatorQueueForPlatform(page.ctx)
  const t = await getTranslations('admin')
  const errors = adminErrors(t)
  const waiting = items.filter((item) => item.done === null)
  const done = items.filter((item) => item.done !== null)

  const card = (item: OperatorQueueItem) => (
    <li key={item.id} data-task={item.id} data-kind={item.kind}>
      <IndexCard tab={item.done === null ? t('operator.waiting') : t('operator.doneState')} sector={item.done === null ? 'cobalt' : 'lagoon'} className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-card text-ink">{t(`operator.kind.${item.kind}`)}</h3>
          <StatePill status={item.done === null ? 'hold' : 'cleared'} label={item.done === null ? t('operator.waiting') : t('operator.doneState')} />
        </div>
        <p className="text-body text-ink">{t(`operator.what.${item.kind}`)}</p>
        <div className="flex flex-col gap-1">
          <p className="text-body text-ink" data-testid="task-person">
            {item.name !== null ? t('operator.person', { name: item.name }) : t('operator.personUnknown')}
          </p>
          <p className="flex flex-wrap gap-x-2 text-caption text-ink-2">
            <span>{t('operator.personId')}</span>
            <span className="font-mono break-all">{item.userId}</span>
          </p>
        </div>
        <p className="flex flex-wrap gap-x-6 gap-y-1 text-caption text-ink-2 tabular-nums">
          <span>{t('operator.recorded', { date: formatDateTime(item.at) })}</span>
          <span data-testid="task-tries">{item.tries === null ? t('operator.triesUnknown') : t('operator.tries', plural(item.tries))}</span>
        </p>
        <p className="text-body text-ink-2" data-testid="task-organisations">
          {item.organisations === null
            ? t('operator.belongsUnknown')
            : item.organisations.length === 0
              ? t('operator.belongsNone')
              : t('operator.belongs', { names: item.organisations.join(', ') })}
        </p>
        {item.kind === 'remove_membership' && item.done === null ? (
          <p className="text-body text-ink" data-testid="task-take-out-of">
            {item.withoutApproval === null
              ? t('operator.takeOutOfUnknown')
              : item.withoutApproval.length === 0
                ? t('operator.takeOutOfNone')
                : t('operator.takeOutOf', { names: item.withoutApproval.join(', ') })}
          </p>
        ) : null}
        {item.done !== null ? (
          <p className="text-body text-ink" data-testid="task-done">
            {t('operator.doneBy', { date: formatDateTime(item.done.at), name: item.done.actorName ?? t('operator.someone') })}
          </p>
        ) : (
          <div className="flex flex-wrap gap-3 border-t border-line pt-4">
            <ConfirmAction
              trigger={t('operator.markDone')}
              title={t('operator.markDoneTitle')}
              description={t('operator.markDoneBody')}
              confirm={t('operator.markDone')}
              working={t('operator.marking')}
              done={t('operator.marked')}
              cancel={t('common.cancel')}
              closeLabel={t('common.close')}
              errors={errors}
              action={markOperatorTaskDoneAction.bind(null, item.id)}
              testId="mark-task-done"
            />
          </div>
        )}
      </IndexCard>
    </li>
  )

  return (
    <div className="flex flex-col gap-16">
      <PageHeader title={t('operator.title')} subtitle={t('operator.subtitle', plural(waiting.length))} />
      <Note icon={<Wrench size={20} strokeWidth={1.75} />}>{t('operator.body')}</Note>
      {items.length === 0 ? (
        <p className="rounded-index border border-dashed border-line p-7 text-body text-ink-2" data-testid="operator-empty">
          {t('operator.empty')}
        </p>
      ) : (
        <>
          {waiting.length > 0 ? (
            <Section id="operator-waiting" title={t('operator.waitingTitle')}>
              <ul className="flex flex-col gap-6" data-testid="operator-waiting">
                {waiting.map(card)}
              </ul>
            </Section>
          ) : null}
          {done.length > 0 ? (
            <Section id="operator-done" title={t('operator.doneTitle')}>
              <ul className="flex flex-col gap-6" data-testid="operator-done">
                {done.map(card)}
              </ul>
            </Section>
          ) : null}
        </>
      )}
    </div>
  )
}
