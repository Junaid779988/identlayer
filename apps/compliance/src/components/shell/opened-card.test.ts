/**
 * The selected card's memory (`OpenedCard.tsx`, brief 6.6 "Selected adds a 2px cobalt-500 outline"), surfaces
 * review, 11 December 2026. The console queue's keys name what a card is (`report:<id>`, `match:<party>:<entry>`)
 * and the desk queue's name the client organisation. sessionStorage outlives a sign-out in the same tab, so whoever
 * signs in next on a shared screen could read it: rule 3 (no tipping off) means the word "report" and the record ids
 * must never be kept as written.
 */
import { describe, expect, it } from 'vitest'
import { isOpened, rememberOpened, type OpenedStore } from './OpenedCard'

function memory(): OpenedStore & { dump: () => string } {
  const kept = new Map<string, string>()
  return {
    getItem: (name) => kept.get(name) ?? null,
    setItem: (name, value) => {
      kept.set(name, value)
    },
    dump: () => [...kept.values()].join('\n'),
  }
}

describe('the record last opened from a list', () => {
  it('marks only the card opened last, per list', () => {
    const store = memory()
    rememberOpened(store, '/console/queue', 'report:DEMO-R-0001')
    rememberOpened(store, '/desk/queue', 'DEMO-ORG-0002:decision:DEMO-D-0003')
    expect(isOpened(store, '/console/queue', 'report:DEMO-R-0001')).toBe(true)
    expect(isOpened(store, '/console/queue', 'match:DEMO-P-0001:DEMO-L-0001')).toBe(false)
    expect(isOpened(store, '/console/matches', 'report:DEMO-R-0001')).toBe(false)
    expect(isOpened(store, '/desk/queue', 'DEMO-ORG-0002:decision:DEMO-D-0003')).toBe(true)
    rememberOpened(store, '/console/queue', 'match:DEMO-P-0001:DEMO-L-0001')
    expect(isOpened(store, '/console/queue', 'report:DEMO-R-0001')).toBe(false)
    expect(isOpened(store, '/console/queue', 'match:DEMO-P-0001:DEMO-L-0001')).toBe(true)
  })

  it('never keeps the word report, a record id or an organisation id as written', () => {
    const store = memory()
    rememberOpened(store, '/console/queue', 'report:DEMO-R-0001')
    rememberOpened(store, '/desk/queue', 'DEMO-ORG-0002:report:DEMO-R-0004')
    const kept = store.dump()
    expect(kept).not.toMatch(/report/i)
    expect(kept).not.toContain('DEMO-')
  })

  it('survives storage that is refused or holds something else', () => {
    const refused: OpenedStore = {
      getItem: () => {
        throw new Error('refused')
      },
      setItem: () => {
        throw new Error('refused')
      },
    }
    expect(() => rememberOpened(refused, '/console/queue', 'x')).not.toThrow()
    expect(isOpened(refused, '/console/queue', 'x')).toBe(false)
    const odd = memory()
    odd.setItem('identlayer.opened', 'not json')
    rememberOpened(odd, '/console/queue', 'x')
    expect(isOpened(odd, '/console/queue', 'x')).toBe(true)
  })
})
