/**
 * The demo seed for the engagement workspace (M13): Demo Corporate Services
 * (ae.csp) and Demo Audit and Accounting (ae.auditors). Called from the end
 * of seedDemo (./seed.ts), after the organisations and their people exist.
 *
 * Each firm gets its officer's approval on record, so its officer can decide,
 * and one engagement opened by staff for a covered service, with the client
 * checked. The corporate service provider's officer has also recorded one red
 * flag on its engagement, so the officer's view has something in it and the
 * staff view shows that nothing changes for staff.
 *
 * Everything goes through the use-cases, as the person who would do it. All
 * of it is fake: names contain "Demo", references start with DEMO-.
 */
import type { Caller, Store } from '@identlayer/core'
import { buildUserCtx, type CtxBase } from './ctx-factory'
import { DEMO_ORGS, PERSONAS } from './personas'
import { addEngagementOwner, checkEngagementParty, engagementForStaff, openEngagement, recordEngagementRedFlag, type Ctx } from './usecases'

export interface EngagementSeedResult {
  csp: { orgId: string; engagementId: string; clientPartyId: string }
  auditors: { orgId: string; engagementId: string; clientPartyId: string }
}

export interface EngagementSeedApi {
  store: Store
  base: () => CtxBase
  tick: () => Date
  systemEvent: (orgId: string, subjectType: string, subjectId: string, kind: string, summary: string, payload: unknown) => Promise<unknown>
}

export async function seedEngagementDemos(api: EngagementSeedApi): Promise<EngagementSeedResult> {
  const as = (personaId: 'csp-officer' | 'csp-staff' | 'auditors-officer' | 'auditors-staff'): Ctx => {
    const persona = PERSONAS.find((item) => item.id === personaId)
    if (!persona) throw new Error(`Unknown persona ${personaId}`)
    const caller: Caller = { userId: persona.userId, orgId: persona.orgId, role: persona.role, orgType: 'brokerage' }
    return buildUserCtx(api.base(), caller)
  }

  const approve = async (orgId: string, userId: string, reference: string): Promise<void> => {
    api.tick()
    const approval = await api.store.officerApprovals.append(orgId, {
      userId,
      kind: 'officer',
      outsourced: false,
      moetApprovalReference: reference,
      documentPath: null,
      approvedAt: api.tick().toISOString(),
    })
    await api.systemEvent(orgId, 'officer_approval', approval.id, 'officer_approval.recorded', 'Officer approval recorded', { kind: 'officer' })
  }
  await approve(DEMO_ORGS.csp.id, 'user-demo-csp-officer', 'DEMO-MOET-0010')
  await approve(DEMO_ORGS.auditors.id, 'user-demo-auditors-officer', 'DEMO-MOET-0011')

  /* Demo Corporate Services: a company formation, the client a company with one owner. */
  api.tick()
  const csp = await openEngagement(as('csp-staff'), {
    serviceId: 'formation_agent',
    title: 'Formation of Demo Harbour Trading LLC',
    reference: 'DEMO-ENG-0001',
    client: { kind: 'company', displayName: 'Demo Harbour Trading LLC', residenceCountry: 'AE', nationalityCountry: 'AE' },
  })
  api.tick()
  const { ownerPartyId } = await addEngagementOwner(as('csp-staff'), {
    engagementId: csp.engagementId,
    parentPartyId: csp.clientPartyId,
    kind: 'individual',
    displayName: 'Demo Owner Karim',
    ownershipPercent: 100,
    residenceCountry: 'AE',
    nationalityCountry: 'AE',
  })
  api.tick()
  await checkEngagementParty(as('csp-staff'), { engagementId: csp.engagementId, partyId: csp.clientPartyId })
  api.tick()
  await checkEngagementParty(as('csp-staff'), { engagementId: csp.engagementId, partyId: ownerPartyId })
  api.tick()
  await recordEngagementRedFlag(as('csp-officer'), {
    engagementId: csp.engagementId,
    flagId: 'csp.flag.TC-243',
    note: 'Demo note: the client declined two meetings in person and gave no reason.',
  })

  /* Demo Audit and Accounting: managing accounts for an individual client. */
  api.tick()
  const auditors = await openEngagement(as('auditors-staff'), {
    serviceId: 'accounts',
    title: 'Managing the accounts of Demo Client Nasser',
    reference: 'DEMO-ENG-0101',
    client: { kind: 'individual', displayName: 'Demo Client Nasser', residenceCountry: 'AE', nationalityCountry: 'AE' },
  })
  api.tick()
  await checkEngagementParty(as('auditors-staff'), { engagementId: auditors.engagementId, partyId: auditors.clientPartyId })
  /* Read back as staff, so a seed that broke the staff view fails here. */
  await engagementForStaff(as('auditors-staff'), { engagementId: auditors.engagementId })

  return {
    csp: { orgId: DEMO_ORGS.csp.id, engagementId: csp.engagementId, clientPartyId: csp.clientPartyId },
    auditors: { orgId: DEMO_ORGS.auditors.id, engagementId: auditors.engagementId, clientPartyId: auditors.clientPartyId },
  }
}
