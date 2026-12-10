/**
 * A `record:` reference on a risk reason (words pass, 10 December 2026). The
 * engine writes `record:<id>` for each red flag an officer recorded on an
 * engagement, but an officer's observation carries evidence ids as typed
 * text, so `record:` can name anything. The meter linked a `record:` reason
 * after checking it against the page only on the provider officer file; the
 * finder now checks it for every surface that renders the meter: it links
 * only to a red flag entry this organisation holds, and says which
 * engagement it is on.
 */
import { beforeEach, describe, expect, it } from 'vitest'
import { seededHarness, type Harness } from '../../test/harness'
import { DEMO_ORGS } from '../personas'
import { riskEvidenceFinder } from './_riskEvidence'
import { assessEngagementRisk, assessPartyRisk, engagementForOfficer, openEngagement, partyForOfficer, recordEngagementRedFlag } from './index'

const CSP = DEMO_ORGS.csp.id
let h: Harness
beforeEach(async () => {
  h = await seededHarness()
})

async function engagementWithFlag() {
  const opened = await openEngagement(h.as('csp-staff'), {
    serviceId: 'nominee_shareholder',
    title: 'Demo record reference engagement',
    client: { kind: 'company', displayName: 'Demo Record Holdings Ltd', residenceCountry: 'AE', nationalityCountry: 'AE' },
  })
  const { recordId } = (await recordEngagementRedFlag(h.as('csp-officer'), { engagementId: opened.engagementId, flagId: 'csp.flag.TC-241', note: 'Demo note: refused to give business information.' })) as { recordId: string }
  return { ...opened, recordId }
}

const factor = (refs: string[]) => ({ factorId: 'demo', weight: 1, reason: 'Demo reason', evidenceEventId: null, evidenceRefs: refs })

describe('a record: reference', () => {
  it('links to a red flag entry this organisation holds, with its engagement', async () => {
    const made = await engagementWithFlag()
    const find = riskEvidenceFinder(h.as('csp-officer'))
    expect(await find(factor([`record:${made.recordId}`]) as never)).toEqual({ kind: 'record', entryId: made.recordId, engagementId: made.engagementId })
    /* The engine's own reason, as the provider officer file shows it. */
    await assessEngagementRisk(h.as('csp-officer'), { engagementId: made.engagementId })
    const view = await engagementForOfficer(h.as('csp-officer'), { engagementId: made.engagementId })
    expect(view.risk.assessment?.reasons.some((reason) => reason.evidence?.kind === 'record')).toBe(true)
  })

  it('that names nothing, another kind of row, or another organisation\'s entry links to the factor row', async () => {
    const made = await engagementWithFlag()
    const csp = riskEvidenceFinder(h.as('csp-officer'))
    expect(await csp(factor(['record:DEMO-NO-SUCH-ENTRY']) as never)).toBeNull()
    /* A risk assessment row that is not an engagement entry: the client's own rating. */
    await assessEngagementRisk(h.as('csp-officer'), { engagementId: made.engagementId })
    const rows = await h.host.store.riskAssessments.list(CSP, { subjectType: 'party', subjectId: made.clientPartyId })
    expect(rows.length).toBeGreaterThan(0)
    for (const row of rows) expect(await csp(factor([`record:${row.id}`]) as never)).toBeNull()
    /* The brokerage's officer, naming the provider's entry. */
    expect(await riskEvidenceFinder(h.as('officer'))(factor([`record:${made.recordId}`]) as never)).toBeNull()
  })

  it('typed into a brokerage officer\'s observation links to the factor row on the console party page', async () => {
    const made = await engagementWithFlag()
    const officer = h.as('officer')
    const partyId = h.seed.parties.highRiskBuyer
    await assessPartyRisk(officer, { partyId, observations: [{ code: 'financial_profile_mismatch', evidenceEventIds: [`record:${made.recordId}`] }] })
    const reason = (await partyForOfficer(officer, { partyId })).risk?.factors.find((item) => item.factorId === 're.financial_profile_mismatch')
    expect(reason).toBeDefined()
    expect(reason?.evidence).toBeNull()
  })
})
