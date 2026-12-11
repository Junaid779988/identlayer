/**
 * Question 265 on every surface that sends links (leftovers pass, 11 December
 * 2026). The doors pass showed the note on the brokerage deal page only; the
 * dealer sale page and the desk's client console (the decision screen, where
 * the desk sends links in the client's name) sent links without it. Both now
 * read linksWaitForOfficer and draw OfficerNeededNote. Sending is still not
 * refused (brief 5 and 8; the owner's question).
 */
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { seededHarness } from '../../test/harness'
import { DEMO_ORGS } from '../personas'
import { assignDeskOfficer, linksWaitForOfficer } from './index'

const DEALER = DEMO_ORGS.dealer.id
const SRC = path.resolve(import.meta.dirname, '../..')
const read = (file: string): string => fs.readFileSync(path.join(SRC, file), 'utf8')

describe('links wait for an officer: the dealer and the desk (leftovers pass)', () => {
  it('answers the dealer sales desk and the desk officer while nobody may decide for the dealer', async () => {
    const h = await seededHarness()
    expect(await linksWaitForOfficer(h.as('dealer-sales'))).toEqual({ waiting: false })
    await assignDeskOfficer(h.as('platform-admin'), { managedOrgId: DEMO_ORGS.desk.id, clientOrgId: DEALER, userId: 'user-demo-managed-officer', assignment: 'named', reason: 'Demo: desk officer for the note test' })
    expect(await linksWaitForOfficer(h.as('managed-officer', DEALER))).toEqual({ waiting: false })

    /* An upload naming another officer waits for the platform's check: nobody decides (questions 283 and 293). */
    await h.host.store.officerApprovals.append(DEALER, { userId: 'user-demo-dealer-other', kind: 'officer', outsourced: false, moetApprovalReference: 'DEMO-MOET-0303', documentPath: 'demo/other.pdf', approvedAt: null })
    expect(await linksWaitForOfficer(h.as('dealer-sales'))).toEqual({ waiting: true, youName: false, awaitingCheck: true })
    expect(await linksWaitForOfficer(h.as('managed-officer', DEALER))).toMatchObject({ waiting: true, youName: false, awaitingCheck: true })
  })

  it('draws the note where the dealer sale page and the decision screen send links', () => {
    const sale = read('app/dealer/(sales)/sales/[id]/page.tsx')
    expect(sale).toContain('linksWaitForOfficer(page.ctx)')
    expect(sale).toMatch(/<OfficerNeededNote t=\{w\} state=\{officerWait\} who="sale" \/>/)
    const decision = read('components/console/screens/DecisionScreen.tsx')
    expect(decision).toContain('linksWaitForOfficer(scope.ctx)')
    expect(decision).toContain("client={scope.surface === 'desk'}")
    expect(decision).toContain('{officerNote}')
  })
})
