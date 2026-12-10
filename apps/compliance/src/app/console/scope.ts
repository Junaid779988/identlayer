import { getTranslations } from 'next-intl/server'
import type { ConsoleScope } from '@/components/console/scope'
import { issueBuyerFileAction, shareBuyerFileAction, withdrawShareAction } from '@/components/files/actions'
import { placeLegalHoldAction, releaseLegalHoldAction } from '@/components/console/retention-actions'
import { copyProviderDocumentsAction, retryOwnerLinksAction } from '@/components/console/provider-actions'
import type { Ctx } from '@/server/usecases'
import { recordDecisionAction, sendLinkAction } from './(main)/decisions/actions'
import { formErrors } from '@/components/workspace/parts'
import { exportInspectionPackAction } from './(main)/inspection/actions'
import { recordMatchDecisionAction } from './(main)/matches/actions'
import { rescreenAction } from './(main)/monitoring/actions'
import { assessPartyRiskAction, recordEnhancedCheckAction, recordSourceOfWealthAction, verifySourceOfFundsAction } from './(main)/parties/actions'
import { approvePolicyAction } from './(main)/policies/actions'
import { markReportFiledAction, markReportReadyAction, raiseReportAboutAction, raiseReportAction } from './(main)/reports/actions'
import { assessReusedPartyAction, screenReusedPartyAction } from './(main)/reused/actions'
import { saveBraDraftAction, signOffBraAction } from './(main)/risk/actions'
import { recordTrainingAction, saveCourseAction } from './(main)/training/actions'

/** The console's own way into the shared screens: the brokerage's own records, its own actions, every list. */
export async function consoleScope(ctx: Ctx): Promise<ConsoleScope> {
  const t = await getTranslations('console')
  const w = await getTranslations('workspace')
  return {
    ctx,
    surface: 'console',
    base: '/console',
    banner: null,
    lists: ['queue', 'matches', 'parties', 'decisions', 'reports', 'monitoring', 'inspection', 'risk', 'policies', 'training', 'audit', 'reused'],
    home: { href: '/console', label: t('nav.home') },
    /* The workspace's own link words: the link goes in the brokerage's name, as from the workspace deal page. */
    linkWords: {
      words: {
        email: w('link.email'),
        emailHint: w('link.emailHint'),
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
        errors: formErrors(w),
      },
      title: w('link.title'),
      resendTitle: w('link.resendTitle'),
      description: w('link.description'),
    },
    actions: {
      /* Brief 7.2: the officer's deal page sends links too, like the desk's. The use-case is the workspace's (issuePartyLink). */
      sendLink: sendLinkAction,
      recordDecision: recordDecisionAction,
      recordMatchDecision: recordMatchDecisionAction,
      raiseReport: raiseReportAction,
      raiseReportAbout: raiseReportAboutAction,
      markReportReady: markReportReadyAction,
      markReportFiled: markReportFiledAction,
      verifySourceOfFunds: verifySourceOfFundsAction,
      recordEnhancedCheck: recordEnhancedCheckAction,
      recordSourceOfWealth: recordSourceOfWealthAction,
      assessPartyRisk: assessPartyRiskAction,
      issueBuyerFile: issueBuyerFileAction,
      shareBuyerFile: shareBuyerFileAction,
      withdrawShare: withdrawShareAction,
      placeLegalHold: placeLegalHoldAction,
      releaseLegalHold: releaseLegalHoldAction,
      copyProviderDocuments: copyProviderDocumentsAction,
      retryOwnerLinks: retryOwnerLinksAction,
      screenReusedParty: screenReusedPartyAction,
      assessReusedParty: assessReusedPartyAction,
      rescreen: rescreenAction,
      exportInspectionPack: exportInspectionPackAction,
      saveBraDraft: saveBraDraftAction,
      signOffBra: signOffBraAction,
      approvePolicy: approvePolicyAction,
      saveCourse: saveCourseAction,
      recordTraining: recordTrainingAction,
    },
  }
}
