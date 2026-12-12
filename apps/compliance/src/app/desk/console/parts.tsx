import { Button, EmptyState, OverlapIllustration } from '@identlayer/ui'
import NextLink from 'next/link'
import { getTranslations } from 'next-intl/server'
import type { ReactNode } from 'react'
import { redirect } from 'next/navigation'
import { deskConsoleListsFor, deskSectorRouteFor, type DeskConsoleRoute } from '@/config/desk-console-sector'
import type { ConsoleScope } from '@/components/console/scope'
import { sectorOf } from '@/components/console/sectorNouns'
import { ClientBanner, type DeskT } from '@/components/desk/parts'
import { formErrors } from '@/components/workspace/parts'
import { deskConsoleClient, UseCaseError, type Ctx, type DeskConsoleClient } from '@/server/usecases'
import {
  closeDeskClientAction,
  deskApprovePolicyAction,
  deskAssessPartyRiskAction,
  deskAssessReusedPartyAction,
  deskExportInspectionPackAction,
  deskIssueBuyerFileAction,
  deskMarkReportFiledAction,
  deskMarkReportReadyAction,
  deskPlaceLegalHoldAction,
  deskRaiseReportAboutAction,
  deskRaiseReportAction,
  deskRecordDecisionAction,
  deskRecordBeneficiaryClassAction,
  deskRecordPartyCountryAction,
  deskRecordEnhancedCheckAction,
  deskReleaseLegalHoldAction,
  deskCopyProviderDocumentsAction,
  deskRetryOwnerLinksAction,
  deskRecordMatchDecisionAction,
  deskRecordSourceOfWealthAction,
  deskRecordTrainingAction,
  deskRescreenAction,
  deskSaveBraDraftAction,
  deskSaveCourseAction,
  deskScreenReusedPartyAction,
  deskShareBuyerFileAction,
  deskSignOffBraAction,
  deskVerifySourceOfFundsAction,
  deskWithdrawShareAction,
  deskSendLinkAction,
} from './actions'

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
    <div className="flex flex-col gap-16" data-testid={state === 'none' ? 'console-none' : 'console-closed'}>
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

/**
 * The open client's sector, and its route decision acted on: call only after
 * consoleGate has opened (the client's organisation is read here). Redirects
 * when DESK_CONSOLE_ROUTES sends a dealer or provider client's page home.
 */
export async function deskConsoleSector(ctx: Ctx, route: DeskConsoleRoute) {
  const sector = await sectorOf(ctx)
  const target = deskSectorRouteFor(route, sector.kind)
  if (target !== null) redirect(target)
  return sector
}

export function Banner({ t, client }: { t: DeskT; client: DeskConsoleClient }) {
  return <ClientBanner t={t} client={client} backAction={closeDeskClientAction} />
}

/**
 * The client console's way into the shared console screens: the client in
 * the session, the desk's base path, the client banner on top, and the
 * desk's actions, each of which runs in the client in the session and goes
 * through the desk's use-cases. When no client is open, or the open one is
 * closed to this officer, the page shows `unavailable` and reads nothing.
 */
export async function openDeskConsole(ctx: Ctx, route: DeskConsoleRoute): Promise<{ scope: ConsoleScope; client: DeskConsoleClient } | { scope: null; unavailable: ReactNode }> {
  const t = await getTranslations('desk')
  const gate = await consoleGate(ctx)
  if (gate.state !== 'open') return { scope: null, unavailable: <ConsoleUnavailable t={t} state={gate.state} /> }
  /* The client's sector (sector pass), read only once the gate is open. A page the desk does not keep for a dealer or provider client sends the officer to the client console's home (config/desk-console-sector.ts, desk pass). */
  const sector = await deskConsoleSector(ctx, route)
  const w = await getTranslations('workspace')
  return {
    client: gate.client,
    scope: {
      ctx,
      surface: 'desk',
      /* The client's nouns, and its colour on the match review and the record pages. */
      sector,
      base: '/desk/console',
      banner: <Banner t={t} client={gate.client} />,
      lists: deskConsoleListsFor(sector.kind, ['matches', 'parties', 'decisions', 'reports', 'monitoring', 'inspection', 'risk', 'policies', 'training', 'audit', 'reused'] as const),
      home: { href: '/desk/console', label: t('console.home') },
      /* The workspace's link words, sent in the client's name. */
      linkWords: {
        words: {
          email: w('link.email'),
          emailHint: t('console.linksEmailHint'),
          emailRequired: w('link.emailRequired'),
          emailInvalid: w('link.emailInvalid'),
          send: w('link.send'),
          sending: w('link.sending'),
          sent: w('link.sent'),
          create: w('link.create'),
          creating: w('link.creating'),
          created: w('link.created'),
          copy: w('link.copy'),
          copied: w('link.copied'),
          copyFailed: w('link.copyFailed'),
          ready: w('link.ready'),
          readyHint: w('link.readyHint'),
          readyUntil: w.raw('link.readyUntil') as string,
          errors: formErrors(w),
        },
        title: t('console.linksTitle'),
        resendTitle: t('console.resendTitle'),
        description: t('console.linksDescription'),
      },
      actions: {
        sendLink: deskSendLinkAction,
        recordDecision: deskRecordDecisionAction,
        recordMatchDecision: deskRecordMatchDecisionAction,
        raiseReport: deskRaiseReportAction,
        raiseReportAbout: deskRaiseReportAboutAction,
        markReportReady: deskMarkReportReadyAction,
        markReportFiled: deskMarkReportFiledAction,
        verifySourceOfFunds: deskVerifySourceOfFundsAction,
        placeLegalHold: deskPlaceLegalHoldAction,
        releaseLegalHold: deskReleaseLegalHoldAction,
        copyProviderDocuments: deskCopyProviderDocumentsAction,
        retryOwnerLinks: deskRetryOwnerLinksAction,
        recordEnhancedCheck: deskRecordEnhancedCheckAction,
        recordBeneficiaryClass: deskRecordBeneficiaryClassAction,
        recordPartyCountry: deskRecordPartyCountryAction,
        recordSourceOfWealth: deskRecordSourceOfWealthAction,
        assessPartyRisk: deskAssessPartyRiskAction,
        issueBuyerFile: deskIssueBuyerFileAction,
        shareBuyerFile: deskShareBuyerFileAction,
        withdrawShare: deskWithdrawShareAction,
        screenReusedParty: deskScreenReusedPartyAction,
        assessReusedParty: deskAssessReusedPartyAction,
        rescreen: deskRescreenAction,
        exportInspectionPack: deskExportInspectionPackAction,
        saveBraDraft: deskSaveBraDraftAction,
        signOffBra: deskSignOffBraAction,
        approvePolicy: deskApprovePolicyAction,
        saveCourse: deskSaveCourseAction,
        recordTraining: deskRecordTrainingAction,
      },
    },
  }
}
