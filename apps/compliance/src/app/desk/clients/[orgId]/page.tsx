import { Link, PageHeader, RowCard } from '@identlayer/ui'
import { ArrowLeft, CircleCheck, CircleSlash } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import NextLink from 'next/link'
import { notFound } from 'next/navigation'
import { AccountForm } from '@/components/account/AccountForm'
import { Note, Section } from '@/components/account/parts'
import { formatDateTime } from '@/i18n/format'
import { getPageContext } from '@/server/context'
import { deskClient, UseCaseError } from '@/server/usecases'
import { addHandoffNoteAction } from '../../actions'
import { deskErrors, DeskQueueRow } from '../../parts'

export const dynamic = 'force-dynamic'

export default async function DeskClient({ params }: { params: Promise<{ orgId: string }> }) {
  const page = await getPageContext('desk')
  if (page === null) return null
  const { orgId } = await params
  let view: Awaited<ReturnType<typeof deskClient>>
  try {
    view = await deskClient(page.ctx, { orgId: decodeURIComponent(orgId) })
  } catch (error) {
    if (error instanceof UseCaseError && (error.code === 'not_found' || error.code === 'not_permitted')) notFound()
    throw error
  }
  const t = await getTranslations('desk')
  return (
    <div className="flex flex-col gap-12" data-testid="desk-client">
      <div className="flex flex-col gap-4">
        <Link asChild quiet>
          <NextLink href="/desk" className="inline-flex items-center gap-2">
            <ArrowLeft aria-hidden size={16} strokeWidth={1.75} />
            {t('client.back')}
          </NextLink>
        </Link>
        <PageHeader title={view.client.name} subtitle={t('client.subtitle')} />
        <p className="text-body text-ink-2">{view.namedAsOfficer ? t('client.named') : t('client.notNamed')}</p>
        <Note icon={view.officerApproved ? <CircleCheck size={20} strokeWidth={1.75} /> : <CircleSlash size={20} strokeWidth={1.75} />} tone={view.officerApproved ? 'cleared' : 'hold'} testId="desk-approval">
          {view.officerApproved ? t('client.approvalOpen') : t('client.approvalClosed')}
        </Note>
      </div>

      <div className="grid gap-12 lg:grid-cols-12">
        <Section id="queue" title={t('client.queueTitle')} description={view.queue === null ? undefined : t('client.queueBody')} className="lg:col-span-7">
          {view.queue === null ? (
            <p className="text-body text-ink-2" data-testid="desk-client-queue-closed">
              {t('client.queueClosed')}
            </p>
          ) : view.queue.length === 0 ? (
            <p className="text-body text-ink-2">{t('client.queueEmpty')}</p>
          ) : (
            <ul className="flex flex-col gap-3" data-testid="desk-client-queue">
              {view.queue.map((item) => (
                <li key={item.id}>
                  <RowCard>
                    <DeskQueueRow item={item} t={t} />
                  </RowCard>
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section id="notes" title={t('client.notesTitle')} description={t('client.notesBody')} className="lg:col-span-5">
          <AccountForm
            testId="handoff-form"
            action={addHandoffNoteAction.bind(null, view.client.orgId)}
            resetOnDone
            submit={t('client.add')}
            submitting={t('client.adding')}
            done={t('client.added')}
            errors={deskErrors(t)}
            fields={[{ kind: 'textarea', name: 'note', label: t('client.note'), hint: t('client.noteHint'), required: t('client.noteRequired'), maxLength: 1000 }]}
          />
          {view.notes.length === 0 ? (
            <p className="text-body text-ink-2">{t('client.notesEmpty')}</p>
          ) : (
            <ol className="flex flex-col gap-3" data-testid="handoff-notes">
              {view.notes.map((note) => (
                <li key={note.id} className="flex flex-col gap-1 rounded-evidence bg-mist p-4">
                  <p className="text-body whitespace-pre-line text-ink">{note.note}</p>
                  <p className="text-caption text-ink-2 tabular-nums">{t('client.by', { name: note.isYou ? t('client.you') : (note.authorName ?? t('client.someone')), when: formatDateTime(note.at) })}</p>
                </li>
              ))}
            </ol>
          )}
        </Section>
      </div>
    </div>
  )
}
