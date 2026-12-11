/**
 * Review of the sector pass (11 December 2026): three places where real estate
 * words still reached a party of another sector, or a client card took the
 * wrong sector, outside the screens sector-copy.test.tsx draws.
 */
import { getSectorPack } from '@identlayer/core'
import { describe, expect, it, vi } from 'vitest'
import link from '@/messages/en/link.json'
import { clientMessages } from '@/i18n/messages'
import { deskClientCard } from '@/components/desk/client-card'

vi.mock('next-intl/server', () => ({
  getTranslations: async (namespace: string) => (key: string) => {
    const tree = namespace === 'link' ? link : {}
    return key.split('.').reduce<unknown>((at, part) => (at as Record<string, unknown> | undefined)?.[part], tree)
  },
  getMessages: async () => ({}),
}))

const REAL_ESTATE_WORDS = /\b(brokers?|brokerages?|propert(y|ies)|real estate|developers?|buyers?|sellers?)\b/i

describe('sector pass review', () => {
  it("the link page sets its own description, so the root layout's real estate one never reaches another sector's party", async () => {
    const { generateMetadata } = await import('@/app/l/[token]/page')
    const meta = await generateMetadata()
    /* Undefined would inherit the root layout's "Compliance for UAE real estate brokers" (Next merges a page's metadata over its layout's). */
    expect(meta.description).toBeTypeOf('string')
    expect(meta.description).not.toMatch(REAL_ESTATE_WORDS)
  })

  it('the system words sent to every browser carry no real estate word', () => {
    const text = JSON.stringify(clientMessages.system)
    expect(text, REAL_ESTATE_WORDS.exec(text)?.[0]).not.toMatch(REAL_ESTATE_WORDS)
  })

  it('a desk client card names a sector only for a pack it knows; any other pack id reads "Client"', () => {
    expect(deskClientCard('ae.dpms')).toEqual({ colour: 'saffron', tab: 'home.sectorTab.saffron' })
    expect(deskClientCard('ae.real_estate')).toEqual({ colour: 'lagoon', tab: 'home.sectorTab.lagoon' })
    expect(deskClientCard(null)).toEqual({ colour: 'lagoon', tab: 'home.tab' })
    expect(deskClientCard('ae.not_a_pack')).toEqual({ colour: 'lagoon', tab: 'home.tab' })
    expect(deskClientCard('toString')).toEqual({ colour: 'lagoon', tab: 'home.tab' })
    for (const pack of ['ae.real_estate', 'ae.dpms', 'ae.csp', 'ae.auditors'] as const) {
      const card = deskClientCard(pack)
      expect(card.colour, pack).toBe(getSectorPack(pack).colourToken)
      expect(card.tab, pack).toBe(`home.sectorTab.${card.colour}`)
    }
  })
})
