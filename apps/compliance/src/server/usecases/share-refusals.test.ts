/**
 * Shares leftovers pass (11 December 2026): every refusal of a share has its
 * own words, in the use case (usecases.json `buyerFiles`) and on the
 * officer's screen (files.json `panel.refused`), and the refusal's reason
 * reaches the screen (ActionResult `reason`). Before, every store refusal
 * but one read "This developer cannot receive this file" and the form showed
 * only the code's words. The words are neutral: none names a report, a
 * screening or anything the tipping off word check refuses.
 *
 * And the officer's share form no longer offers a developer whose sharing of
 * that version was withdrawn (question 352: the share cannot be made again).
 */
import { ShareRefusedError, tippingOffWords } from '@identlayer/core'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import files from '../../messages/en/files.json'
import { seededHarness, type Harness } from '../../test/harness'
import { toActionResult } from '../action-result'
import { DEMO_ORGS } from '../personas'
import { WORDS } from './_words'
import { buyerFilesForParty, shareBuyerFile, SHARE_REFUSAL_REASONS, shareRefused, ShareRefusedUseCaseError, withdrawBuyerFileShare, issueBuyerFile, type ShareRefusalReason } from './index'

const REALTY = DEMO_ORGS.realty.id
const DEVELOPMENTS = DEMO_ORGS.developments.id
const screenWords = files.panel.refused as Record<string, string>

let h: Harness
beforeEach(async () => {
  h = await seededHarness()
})

/** The buyer on the seed's cleared deal; they agreed to sharing through their link. */
async function clearedBuyer(): Promise<{ dealId: string; partyId: string }> {
  const dealId = h.seed.deals.cleared
  const partyId = (await h.host.store.dealParties.list(REALTY, { dealId, side: 'buyer' }))[0]?.partyId
  if (partyId === undefined) throw new Error('The seed should have a buyer on the cleared deal')
  return { dealId, partyId }
}

async function reasonOf(call: () => Promise<unknown>): Promise<string> {
  const result = await toActionResult(call)
  if (result.ok) return 'no refusal'
  return result.reason ?? `no reason (${result.code})`
}

describe('every share refusal has its own words', () => {
  it('in the use case and on the screen, each different, each neutral', () => {
    const messages = SHARE_REFUSAL_REASONS.map((reason) => shareRefused(reason).message)
    expect(new Set(messages).size).toBe(SHARE_REFUSAL_REASONS.length)
    expect(Object.keys(screenWords).sort()).toEqual([...SHARE_REFUSAL_REASONS].sort())
    expect(new Set(Object.values(screenWords)).size).toBe(SHARE_REFUSAL_REASONS.length)
    for (const reason of SHARE_REFUSAL_REASONS) {
      const error = shareRefused(reason)
      expect(error, reason).toBeInstanceOf(ShareRefusedUseCaseError)
      expect(error.reason).toBe(reason)
      for (const text of [error.message, ...error.details, screenWords[reason] ?? '']) {
        expect(tippingOffWords(text), `${reason}: ${text}`).toEqual([])
        expect(text, reason).not.toMatch(/\u2014|report|screen|suspic|sanction|risk/i)
      }
    }
    /* The words the use case reads are in usecases.json, not in code. */
    expect(WORDS.buyerFiles.sharedBefore).toBe(shareRefused('shared_before').message)
  })

  it('names the store’s reason for a refusal the store answers', async () => {
    for (const reason of ['not_a_buyer_file', 'not_a_developer', 'developer_not_confirmed', 'consent_not_found', 'already_shared'] as const) {
      const buyer = await clearedBuyer()
      const officer = h.as('officer')
      const issued = await issueBuyerFile(officer, buyer)
      const spy = vi.spyOn(officer.store.shares, 'append').mockRejectedValueOnce(new ShareRefusedError(reason))
      expect(await reasonOf(() => shareBuyerFile(officer, { fileId: issued.file.id, toOrgId: DEVELOPMENTS })), reason).toBe(reason)
      spy.mockRestore()
    }
  })

  it('names the use case’s own reasons: shared before, already shared, a developer that is not one', async () => {
    const buyer = await clearedBuyer()
    const officer = h.as('officer')
    const issued = await issueBuyerFile(officer, buyer)
    expect(await reasonOf(() => shareBuyerFile(officer, { fileId: issued.file.id, toOrgId: REALTY }))).toBe('not_a_developer')
    const { share } = await shareBuyerFile(officer, { fileId: issued.file.id, toOrgId: DEVELOPMENTS })
    expect(await reasonOf(() => shareBuyerFile(officer, { fileId: issued.file.id, toOrgId: DEVELOPMENTS }))).toBe('already_shared')
    await withdrawBuyerFileShare(officer, { shareId: share.id })
    expect(await reasonOf(() => shareBuyerFile(officer, { fileId: issued.file.id, toOrgId: DEVELOPMENTS }))).toBe('shared_before' satisfies ShareRefusalReason)
  })
})

describe('the share form’s developers', () => {
  it('a developer whose sharing of the version was withdrawn is shown as withdrawn, and a new version may go to them', async () => {
    const buyer = await clearedBuyer()
    const officer = h.as('officer')
    const issued = await issueBuyerFile(officer, buyer)
    const { share } = await shareBuyerFile(officer, { fileId: issued.file.id, toOrgId: DEVELOPMENTS })
    await withdrawBuyerFileShare(officer, { shareId: share.id })
    const panel = await buyerFilesForParty(officer, { partyId: buyer.partyId })
    const version = panel.versions.find((row) => row.fileId === issued.file.id)
    /* What the panel reads to leave them out of the form: the version's shares, withdrawn included. */
    expect(version?.shares.map((row) => ({ developerId: row.developerId, withdrawn: row.withdrawnAt !== null }))).toEqual([{ developerId: DEVELOPMENTS, withdrawn: true }])
    expect(panel.developers.some((developer) => developer.id === DEVELOPMENTS)).toBe(true)
    const reissued = await issueBuyerFile(officer, buyer)
    const next = await buyerFilesForParty(officer, { partyId: buyer.partyId })
    expect(next.versions[0]?.fileId).toBe(reissued.file.id)
    expect(next.versions[0]?.shares).toEqual([])
  })
})
