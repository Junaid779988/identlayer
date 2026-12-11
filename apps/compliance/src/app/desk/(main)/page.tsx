import { EmptyState, IndexCard, Link, OverlapIllustration, PageHeader, SummaryCard } from '@identlayer/ui'
import { ArrowRight } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import NextLink from 'next/link'
import { ActionButton, RolePill, ServiceFacts } from '@/components/desk/parts'
import { deskClientCard } from '@/components/desk/client-card'
import { plural } from '@/i18n/format'
import { getPageContext } from '@/server/context'
import { clientsForDesk, deskServiceView, type DeskClientService } from '@/server/usecases'
import { openDeskClientAction } from '@/app/desk/actions'

export const dynamic = 'force-dynamic'

export default async function DeskHome() {
  const page = await getPageContext('desk')
  if (page === null) return null
  const t = await getTranslations('desk')
  /* The desk's owner and admin see their clients by name only: the service view is officer material. */
  const officer = page.user.role === 'officer' || page.user.role === 'deputy_officer'
  const rows: DeskClientService[] = officer
    ? await deskServiceView(page.ctx)
    : (await clientsForDesk(page.ctx)).map((client) => ({ orgId: client.orgId, name: client.name, namedAsOfficer: client.namedAsOfficer, packId: client.packId, open: null, overdue: null, urgent: null, notConfirmed: null, lastActivityAt: null, target: { state: 'not_set' } }))
  const named = rows.filter((row) => row.namedAsOfficer)
  const open = named.reduce((sum, row) => sum + (row.open ?? 0), 0)
  const overdue = named.reduce((sum, row) => sum + (row.overdue ?? 0), 0)

  return (
    <div className="flex flex-col gap-16">
      <PageHeader title={t('home.title')} subtitle={t('home.subtitle', plural(rows.length))} />
      {rows.length === 0 ? (
        <EmptyState illustration={<OverlapIllustration sector="lagoon" />} message={t('home.empty')} />
      ) : (
        <>
          {officer ? (
            /* 6 + 3 + 3 of twelve columns (brief 6.5). */
            <div className="grid gap-6 md:grid-cols-12" data-testid="desk-summary">
              <SummaryCard className="md:col-span-6" tone="lagoon" label={t('home.summaryOpen')} figure={plural(open).n} note={t('home.summaryOpenNote')} />
              <SummaryCard className="md:col-span-3" tone={overdue > 0 ? 'declined' : 'cleared'} label={t('home.summaryOverdue')} figure={plural(overdue).n} note={t('home.summaryOverdueNote')} />
              <SummaryCard className="md:col-span-3" tone="cobalt" label={t('home.summaryClients')} figure={plural(rows.length).n} note={t('home.summaryClientsNote', plural(named.length))} />
            </div>
          ) : null}
          <ul className="grid gap-6 lg:grid-cols-2" data-testid="clients">
            {rows.map((client) => {
              /* The client's own sector colour and name on its tab (sector pass, brief 6.3 and 6.6), from its pack; "Client" when it has none. */
              const { colour, tab } = deskClientCard(client.packId)
              return (
              <li key={client.orgId} className="min-w-0" data-client={client.name} data-named={client.namedAsOfficer ? 'yes' : 'no'} data-sector={colour}>
                <IndexCard tab={t(tab)} sector={colour} className="flex h-full flex-col gap-6">
                  <div className="flex flex-col gap-2">
                    <h2 className="text-card break-words text-ink">{client.name}</h2>
                    <RolePill t={t} named={client.namedAsOfficer} />
                  </div>
                  {officer ? <ServiceFacts t={t} service={client} /> : <p className="text-body text-ink-2">{t('home.queueClosed')}</p>}
                  <div className="mt-auto flex flex-wrap items-center gap-4">
                    {officer && client.namedAsOfficer ? (
                      <ActionButton
                        action={openDeskClientAction.bind(null, client.orgId, '/desk/console')}
                        label={t('home.openConsole')}
                        pendingLabel={t('home.openingConsole')}
                        icon={<ArrowRight aria-hidden size={20} strokeWidth={1.75} />}
                        ariaLabel={`${t('home.openConsole')}: ${client.name}`}
                        testId="open-console"
                      />
                    ) : null}
                    <Link asChild className="text-label">
                      <NextLink href={`/desk/clients/${encodeURIComponent(client.orgId)}`} aria-label={t('home.serviceFor', { name: client.name })}>
                        {t('home.service')}
                      </NextLink>
                    </Link>
                  </div>
                </IndexCard>
              </li>
              )
            })}
          </ul>
        </>
      )}
    </div>
  )
}
