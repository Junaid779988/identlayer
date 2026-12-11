import { PageHeader } from '@identlayer/ui'
import { getTranslations } from 'next-intl/server'
import { SimpleTable } from '@/components/account/parts'
import { formatDate, plural } from '@/i18n/format'
import { getPageContext } from '@/server/context'
import { unmatchedBillingEventsForPlatform } from '@/server/usecases'

export const dynamic = 'force-dynamic'

/**
 * Verified Stripe events that named no organisation here (docs/OPEN_QUESTIONS.md
 * 153). Only the event id, type and mode are kept, never the event body.
 */
export default async function AdminBillingEvents() {
  const page = await getPageContext('admin')
  if (page === null) return null
  const events = await unmatchedBillingEventsForPlatform(page.ctx)
  const t = await getTranslations('admin')
  return (
    <div className="flex flex-col gap-16">
      <PageHeader title={t('billingEvents.title')} subtitle={t('billingEvents.subtitle', plural(events.length))} />
      <p className="max-w-reading text-body text-ink-2">{t('billingEvents.body')}</p>
      {events.length === 0 ? (
        <p className="rounded-index border border-dashed border-line p-7 text-body text-ink-2" data-testid="billing-events-none">
          {t('billingEvents.none')}
        </p>
      ) : (
        <SimpleTable
          testId="billing-events"
          caption={t('billingEvents.caption')}
          head={[t('billingEvents.head.received'), t('billingEvents.head.event'), t('billingEvents.head.type'), t('billingEvents.head.mode'), t('billingEvents.head.reason')]}
          rows={events.map((event) => ({
            id: event.eventId,
            cells: [
              formatDate(event.recordedAt),
              <span key="id" className="font-mono">{event.eventId}</span>,
              <span key="type" className="font-mono">{event.eventType}</span>,
              event.livemode ? t('billingEvents.mode.live') : t('billingEvents.mode.test'),
              t(`billingEvents.reason.${event.reason}`),
            ],
          }))}
        />
      )}
    </div>
  )
}
