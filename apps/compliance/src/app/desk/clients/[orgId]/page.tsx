import { PageHeader, RowCard } from '@identlayer/ui'
import { ArrowRight, CircleCheck, CircleSlash, Lock } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import { notFound } from 'next/navigation'
import { AccountForm } from '@/components/account/AccountForm'
import { Note, Section } from '@/components/account/parts'
import { ActionButton, ActivityList, DeskBackLink, deskConsoleHref, RolePill, ServiceFacts } from '@/components/desk/parts'
import { formatDateTime } from '@/i18n/format'
import { getPageContext } from '@/server/context'
import { deskClient, deskClientService, UseCaseError } from '@/server/usecases'
import { addHandoffNoteAction, openDeskClientAction } from '../../actions'
import { deskErrors, DeskQueueRow } from '../../parts'
import { RecordSuspense } from '@/components/shell/RecordSuspense'
import { recordId } from '@/components/shell/record'
import { sectorNouns } from '@/components/console/sectorNouns'
import { consoleSectorFor } from '@/config/console-sector'

export const dynamic = 'force-dynamic'

export default async function DeskClient({ params }: { params: Promise<{ orgId: string }> }) {
  const page = await getPageContext('desk')
  if (page === null) return null
  const { orgId } = await params
  let view: Awaited<ReturnType<typeof deskClient>>
  let service: Awaited<ReturnType<typeof deskClientService>>
  try {
    view = await deskClient(page.ctx, { orgId: recordId(orgId) })
    service = await deskClientService(page.ctx, { orgId: view.client.orgId })
  } catch (error) {
    if (error instanceof UseCaseError && (error.code === 'not_found' || error.code === 'not_permitted')) notFound()
    throw error
  }

  return (
    <RecordSuspense>
      {async () => {
        const t = await getTranslations('desk')
        /* Stale review: the queue names each record in this client's sector nouns (a sale, an engagement), never "{community}, unit {unit}". */
        const nouns = await sectorNouns({ sector: consoleSectorFor(view.client.packId, view.client.orgId), base: '/desk/console' })
        return (
          <div className="flex flex-col gap-16" data-testid="desk-client">
            <div className="flex flex-col gap-4">
              <DeskBackLink href="/desk">{t('client.back')}</DeskBackLink>
              <PageHeader title={view.client.name} subtitle={t('client.subtitle')} />
              <RolePill t={t} named={view.namedAsOfficer} />
              <Note icon={view.officerApproved ? <CircleCheck size={20} strokeWidth={1.75} /> : <CircleSlash size={20} strokeWidth={1.75} />} tone={view.officerApproved ? 'cleared' : 'hold'} testId="desk-approval">
                {view.officerApproved ? t('client.approvalOpen') : t('client.approvalClosed')}
              </Note>
            </div>

            <div className="grid gap-16 lg:grid-cols-12 lg:gap-6">
              <Section id="service" title={t('client.serviceTitle')} description={t('client.serviceBody')} className="lg:col-span-7">
                <ServiceFacts t={t} service={service.service} testId="client-service" />
                {view.namedAsOfficer ? (
                  <div className="mt-2 flex flex-col gap-4 rounded-index bg-cobalt-50 p-7" data-testid="console-entry">
                    <p className="max-w-reading text-body text-ink">{t('client.consoleBody')}</p>
                    <div>
                      <ActionButton action={openDeskClientAction.bind(null, view.client.orgId, '/desk/console')} label={t('client.openConsole')} pendingLabel={t('client.openingConsole')} icon={<ArrowRight aria-hidden size={20} strokeWidth={1.75} />} testId="open-console" />
                    </div>
                  </div>
                ) : (
                  <div className="mt-2">
                    <Note icon={<Lock size={20} strokeWidth={1.75} />} testId="console-entry-closed">
                      {t('client.consoleClosed')}
                    </Note>
                  </div>
                )}
              </Section>
              <Section id="activity" title={t('client.activityTitle')} description={t('client.activityBody')} className="lg:col-span-5">
                <ActivityList t={t} activity={service.activity} empty={t('client.activityEmpty')} />
              </Section>
            </div>

            <div className="grid gap-16 lg:grid-cols-12 lg:gap-6">
              <Section id="queue" title={t('client.queueTitle')} description={view.queue === null ? undefined : t('client.queueBody')} className="lg:col-span-7">
                {view.queue === null ? (
                  <p className="text-body text-ink-2" data-testid="desk-client-queue-closed">
                    {t('client.queueClosed')}
                  </p>
                ) : view.queue.length === 0 ? (
                  <p className="text-body text-ink-2">{t('client.queueEmpty')}</p>
                ) : (
                  <ul className="flex flex-col gap-6" data-testid="desk-client-queue">
                    {view.queue.map((item) => (
                      <li key={item.id}>
                        <RowCard>
                          <DeskQueueRow
                            item={item}
                            t={t}
                            record={nouns.title(item.dealId === null ? null : { dealId: item.dealId, community: item.community, unit: item.unit })}
                            action={<ActionButton action={openDeskClientAction.bind(null, view.client.orgId, deskConsoleHref(item))} label={t('queue.open')} pendingLabel={t('client.openingConsole')} variant="quiet" ariaLabel={t('queue.openAbout', { what: t(`kind.${item.kind}`), client: view.client.name })} />}
                          />
                        </RowCard>
                      </li>
                    ))}
                  </ul>
                )}
              </Section>

              <Section id="notes" title={t('client.notesTitle')} description={t('client.notesBody')} className="scroll-mt-24 lg:col-span-5">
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
                  <ol className="flex flex-col gap-6" data-testid="handoff-notes">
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
      }}
    </RecordSuspense>
  )
}
