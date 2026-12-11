/**
 * Desk pass (11 December 2026): the desk's "Waiting on client" view reads in
 * the client's sector words (sectorNouns `waiting`, WaitingOnClient.tsx): a
 * dealer's customers on sales and a provider's clients on engagements, never
 * buyers and sellers on deals. The browser test is e2e/desk-decides.spec.ts.
 */
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { messages } from '../../i18n/messages'

const BROKERAGE_NOUNS = /\b(deals?|brokers?|brokerage|buyers?|sellers?|property|properties|unit|emirate|tenure)\b/i
const KEYS = ['waitingDefinition', 'waitingEmpty', 'waitingCaption', 'waitingParty', 'waitingRole', 'waitingRoleColumn'] as const
const read = (file: string): string => fs.readFileSync(path.resolve(import.meta.dirname, file), 'utf8')

describe('the waiting on client view in the sector words', () => {
  it('has every waiting word for a dealer and a provider, none of them a brokerage word', () => {
    for (const file of [messages.dealer, messages.csp, messages.auditors]) {
      const words = file.consoleWords as unknown as Record<string, string>
      for (const key of KEYS) {
        expect(words[key], key).toBeTruthy()
        expect(words[key], key).not.toMatch(BROKERAGE_NOUNS)
      }
      expect(words['waitingParty']).toContain('{name}')
    }
  })

  it('gives the desk console home the sector nouns for the view, its definition and its empty state', () => {
    const page = read('../../app/desk/(main)/console/page.tsx')
    expect(page.match(/nouns=\{nouns\}/g)?.length).toBeGreaterThanOrEqual(3)
    expect(page).toContain('nouns.waiting.definition')
    expect(page).toContain('message={nouns.waiting.empty}')
    expect(page).not.toContain('home.views.waiting_on_client.empty')
    const view = read('./WaitingOnClient.tsx')
    expect(view).toContain('nouns.waiting.party(')
    expect(view).toContain('nouns.title(item)')
  })
})
