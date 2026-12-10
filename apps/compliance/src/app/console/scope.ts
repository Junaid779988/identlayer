import { getTranslations } from 'next-intl/server'
import type { ConsoleScope } from '@/components/console/scope'
import { issueBuyerFileAction, shareBuyerFileAction, withdrawShareAction } from '@/components/files/actions'
import { placeLegalHoldAction, releaseLegalHoldAction } from '@/components/console/retention-actions'
import { copyProviderDocumentsAction, retryOwnerLinksAction } from '@/components/console/provider-actions'
import type { Ctx } from '@/server/usecases'
import { recordDecisionAction } from './(main)/decisions/actions'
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
  return {
    ctx,
    surface: 'console',
    base: '/console',
    banner: null,
    lists: ['queue', 'matches', 'parties', 'decisions', 'reports', 'monitoring', 'inspection', 'risk', 'policies', 'training', 'audit', 'reused'],
    home: { href: '/console', label: t('nav.home') },
    actions: {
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
