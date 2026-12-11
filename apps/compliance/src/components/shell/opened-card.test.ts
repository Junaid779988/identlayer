/**
 * The selected card's memory (`OpenedCard.tsx`, brief 6.6 "Selected adds a 2px cobalt-500 outline"), surfaces
 * review, 11 December 2026. The console queue's keys name what a card is (`report:<id>`, `match:<party>:<entry>`)
 * and the desk queue's name the client organisation. sessionStorage outlives a sign-out in the same tab, so whoever
 * signs in next on a shared screen could read it: rule 3 (no tipping off) means the word "report" and the record ids
 * must never be kept as written.
 */
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { clickOpensRecord, isOpened, OPENS_RECORD, rememberOpened, type ClosestElement, type OpenedStore } from './OpenedCard'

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

/*
 * Doors pass (11 December 2026): only the control that opens the record marks the card. Before, any link or button
 * inside the card did. An element here is a chain of tags from itself up to the card, enough for `closest`.
 */
function element(chain: Array<{ tag: string; attrs?: Record<string, string> }>): ClosestElement {
  const at = (index: number): ClosestElement | null => {
    if (index >= chain.length) return null
    return {
      closest(selector: string) {
        for (let i = index; i < chain.length; i += 1) {
          const node = chain[i]!
          const attrs = node.attrs ?? {}
          const hit = selector.split(',').map((part) => part.trim()).some((part) => {
            if (part === 'a[href]') return node.tag === 'a' && 'href' in attrs
            if (part === 'button') return node.tag === 'button'
            if (part === `[${OPENS_RECORD}]`) return OPENS_RECORD in attrs
            throw new Error(`selector not modelled: ${part}`)
          })
          if (hit) return at(i)
        }
        return null
      },
    }
  }
  return at(0)!
}

const card = { tag: 'div', attrs: { 'data-open-key': 'DEMO-Q-0001' } }
const opener = { tag: 'div', attrs: { [OPENS_RECORD]: '' } }

describe('which click marks the card', () => {
  it('marks for the opening link or button, and for text inside it', () => {
    expect(clickOpensRecord(element([{ tag: 'a', attrs: { href: '/console/matches/x' } }, opener, card]))).toBe(true)
    expect(clickOpensRecord(element([{ tag: 'span' }, { tag: 'a', attrs: { href: '/console/matches/x' } }, opener, card]))).toBe(true)
    expect(clickOpensRecord(element([{ tag: 'button' }, { tag: 'form' }, opener, card]))).toBe(true)
  })

  it('does not mark for another control on the card, or for the card face', () => {
    expect(clickOpensRecord(element([{ tag: 'button' }, card]))).toBe(false)
    expect(clickOpensRecord(element([{ tag: 'a', attrs: { href: '/console/parties/x' } }, { tag: 'p' }, card]))).toBe(false)
    expect(clickOpensRecord(element([{ tag: 'p' }, card]))).toBe(false)
    /* Inside the opener's wrapper but not a control (its gap): nothing. */
    expect(clickOpensRecord(element([opener, card]))).toBe(false)
    expect(clickOpensRecord(null)).toBe(false)
  })

  it('every list that marks cards names its opening control', () => {
    const root = path.resolve(import.meta.dirname, '..', '..')
    const files = ['components/console/parts.tsx', 'components/console/screens/MatchesScreen.tsx', 'app/desk/(main)/queue/page.tsx']
    for (const file of files) {
      const source = fs.readFileSync(path.join(root, file), 'utf8')
      const cards = source.match(/<OpenedRowCard\b/g)?.length ?? 0
      expect(cards, file).toBeGreaterThan(0)
      expect(source.match(/<OpensRecord>/g)?.length ?? 0, file).toBe(cards)
    }
    /* No other file uses the card without being listed here. */
    const users: string[] = []
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name)
        if (entry.isDirectory()) walk(full)
        else if (/\.tsx$/.test(entry.name) && !full.endsWith(path.join('shell', 'OpenedCard.tsx')) && fs.readFileSync(full, 'utf8').includes('<OpenedRowCard')) users.push(path.relative(root, full))
      }
    }
    walk(root)
    expect(users.sort()).toEqual([...files].sort())
  })
})
