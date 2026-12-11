/**
 * Review of the country pass (11 December 2026): the sanctions screening
 * guide's "How identlayer handles it" must say what the service does today.
 * In production our own screening holds no list (`createConfirmedListsGateway`
 * answers none: questions 7, 63 and 139) and Sumsub's screening is a seam that
 * claims no pack list (question 132). So the guide may not say identlayer
 * screens against lists it holds, as if it held some.
 */
import { describe, expect, it } from 'vitest'
import marketing from '@/messages/en/marketing.json'
import { createConfirmedListsGateway } from '@/server/gateways/lists'

const handles = (marketing.guides.items as unknown as Record<string, { handles: string }>).screening!.handles
/* Integration of the country, writes, payloads and site passes: the real estate page's screening row and the "after the decision" close said the same without limits. */
const realEstateDoes = marketing.realEstate.screening.does
const afterBody = marketing.how.after.body

describe('the sanctions screening guide', () => {
  it('says that no official list is held while the production gateway holds none', async () => {
    expect(await createConfirmedListsGateway().snapshots()).toEqual([])
    expect(handles).not.toMatch(/lists it holds/i)
    expect(handles).not.toMatch(/screens each name/i)
    expect(handles).toMatch(/holds neither list/i)
    expect(handles).toMatch(/not connected/i)
    expect(handles.includes(String.fromCharCode(0x2014))).toBe(false)
  })

  it('the real estate page and the close of how it works say the same', () => {
    expect(realEstateDoes).not.toMatch(/^identlayer screens each name/i)
    expect(realEstateDoes).toMatch(/holds neither list/i)
    expect(afterBody).not.toMatch(/screened again/i)
    for (const text of [realEstateDoes, afterBody]) expect(text.includes(String.fromCharCode(0x2014))).toBe(false)
  })
})
