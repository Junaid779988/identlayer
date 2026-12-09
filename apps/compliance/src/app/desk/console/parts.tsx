import { Button, EmptyState, OverlapIllustration } from '@identlayer/ui'
import NextLink from 'next/link'
import { ClientBanner, type DeskT } from '@/components/desk/parts'
import { deskConsoleClient, UseCaseError, type Ctx, type DeskConsoleClient } from '@/server/usecases'
import { closeDeskClientAction } from './actions'

export type ConsoleGate = { state: 'open'; client: DeskConsoleClient } | { state: 'none' | 'closed' }

/**
 * The client in hand, when this officer may work in its console. `none` when
 * no client is open, `closed` when the officer is not its named officer or
 * approved deputy. Nothing about the client is read in either case.
 */
export async function consoleGate(ctx: Ctx): Promise<ConsoleGate> {
  try {
    return { state: 'open', client: await deskConsoleClient(ctx) }
  } catch (error) {
    if (error instanceof UseCaseError && error.code === 'not_found') return { state: 'none' }
    if (error instanceof UseCaseError && error.code === 'not_permitted') return { state: 'closed' }
    throw error
  }
}

/** What a console page shows when no client is open, or the open one is closed to this officer. */
export function ConsoleUnavailable({ t, state }: { t: DeskT; state: 'none' | 'closed' }) {
  return (
    <div className="flex flex-col gap-8" data-testid={state === 'none' ? 'console-none' : 'console-closed'}>
      <h1 className="text-section text-ink md:text-page">{state === 'none' ? t('console.noClientTitle') : t('console.closedTitle')}</h1>
      <EmptyState
        illustration={<OverlapIllustration sector="lagoon" />}
        message={state === 'none' ? t('console.noClient') : t('console.closed')}
        action={
          <Button asChild variant="secondary">
            <NextLink href={state === 'none' ? '/desk/queue' : '/desk'}>{state === 'none' ? t('console.toQueue') : t('console.toClients')}</NextLink>
          </Button>
        }
      />
    </div>
  )
}

export function Banner({ t, client }: { t: DeskT; client: DeskConsoleClient }) {
  return <ClientBanner t={t} client={client} backAction={closeDeskClientAction} />
}
