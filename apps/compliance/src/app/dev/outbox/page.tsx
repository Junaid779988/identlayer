import { EmptyState, EvidenceCard, PageHeader, TabsIllustration } from '@identlayer/ui'
import { getTranslations } from 'next-intl/server'
import { notFound } from 'next/navigation'
import { formatDateTime } from '@/i18n/format'
import { listOutbox } from '@/server/context'

export const dynamic = 'force-dynamic'

/** Local mode only: the emails the app would have sent. In any other mode this page does not exist. */
export default async function OutboxPage() {
  const emails = await listOutbox()
  if (emails === null) notFound()
  const t = await getTranslations('system')
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[720px] flex-col gap-8 bg-canvas px-6 py-12 text-ink">
      <PageHeader title={t('outbox.title')} subtitle={t('outbox.subtitle')} />
      {emails.length === 0 ? (
        <EmptyState illustration={<TabsIllustration />} message={t('outbox.empty')} />
      ) : (
        <ul className="flex flex-col gap-3" data-testid="outbox">
          {emails.map((email) => (
            <li key={email.id}>
              <EvidenceCard className="flex flex-col gap-2">
                <p className="text-label text-ink">{email.subject}</p>
                <p className="text-caption text-ink-2">
                  {t('outbox.to', { address: email.to })}. {t('outbox.sentAt', { date: formatDateTime(email.sentAt) })}.
                </p>
                <pre className="font-mono text-caption whitespace-pre-wrap text-ink-2">{email.text}</pre>
              </EvidenceCard>
            </li>
          ))}
        </ul>
      )}
    </main>
  )
}
