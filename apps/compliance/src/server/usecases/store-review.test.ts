/**
 * Review of the store pass (11 December 2026). A buyer file is shared with a
 * developer at most once at a time: the database holds one share per file
 * and developer (unique (file_id, to_org_id), 20261208100000_schema.sql), and
 * shareBuyerFile asked "is it already shared?" before its write, outside it,
 * so two requests at once in local mode both passed and wrote two shares. A
 * withdrawal names one share; the developer kept the file through the other.
 */
import { beforeEach, describe, expect, it } from 'vitest'
import { seededHarness, type Harness } from '../../test/harness'
import { DEMO_ORGS } from '../personas'
import { issueBuyerFile, sharedFilesForDeveloper, shareBuyerFile, withdrawBuyerFileShare, UseCaseError } from './index'

const REALTY = DEMO_ORGS.realty.id
const DEVELOPMENTS = DEMO_ORGS.developments.id

let h: Harness
beforeEach(async () => {
  h = await seededHarness()
})

describe('a buyer file is shared with a developer once, even when two shares are sent at once', () => {
  it('writes one share and refuses the other as a conflict, so one withdrawal ends the developer’s access', async () => {
    const dealId = h.seed.deals.cleared
    const partyId = (await h.host.store.dealParties.list(REALTY, { dealId, side: 'buyer' }))[0]!.partyId
    const sharedEvents = async () => (await h.host.store.events.list(h.as('officer').caller as never, REALTY, { kind: 'file.shared' })).length
    const before = await sharedEvents()
    const issued = await issueBuyerFile(h.as('officer'), { dealId, partyId })
    const results = await Promise.allSettled([
      shareBuyerFile(h.as('officer'), { fileId: issued.file.id, toOrgId: DEVELOPMENTS }),
      shareBuyerFile(h.as('officer'), { fileId: issued.file.id, toOrgId: DEVELOPMENTS }),
    ])
    const made = results.filter((result) => result.status === 'fulfilled')
    const refused = results.filter((result): result is PromiseRejectedResult => result.status === 'rejected')
    expect(made).toHaveLength(1)
    expect(refused).toHaveLength(1)
    expect(refused[0]!.reason).toBeInstanceOf(UseCaseError)
    expect((refused[0]!.reason as UseCaseError).code).toBe('conflict')
    const shares = await h.host.store.shares.list(REALTY, { fileId: issued.file.id, toOrgId: DEVELOPMENTS })
    expect(shares).toHaveLength(1)
    expect((await sharedEvents()) - before).toBe(1)
    await withdrawBuyerFileShare(h.as('officer'), { shareId: shares[0]!.id })
    expect((await sharedFilesForDeveloper(h.as('developer-owner'))).map((file) => file.fileId)).not.toContain(issued.file.id)
  })
})
