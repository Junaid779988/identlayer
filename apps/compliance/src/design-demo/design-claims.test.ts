/**
 * Leftovers pass (11 December 2026): /design held to the claims gate.
 *
 * /design is public (no sign-in, `src/app/design/page.tsx`) and no gate read it,
 * so its samples kept saying "Identity checked", "Identity checked by Sumsub"
 * and "No match on any list" as if a check had run, while Sumsub is not
 * connected (question 132) and no official list is held (questions 7, 63 and
 * 139). The same rule as the site (`claimsToday`, `src/test/claims-gate.ts`):
 * no string may say in the present tense that a person is checked or a name
 * screened, unless it says it is a demo or the check does not run, or its key
 * is allowed below with a reason. As on the site
 * (`src/components/marketing/guides/screening-claim.test.ts`), a value drawn
 * inside a sample of the staff console is allowed only while the sample's own
 * label, named in `labelledBy`, says it is a demo. A sample that claimed a
 * provider ran ("Identity checked by Sumsub") or that a seller was checked
 * was rewritten to a state that is true of a demo record instead.
 */
import { describe, expect, it } from 'vitest'
import { claimsToday, literalsOf, reachableSources, type Literal } from '@/test/claims-gate'
import { flatten, messages } from './messages'

type Allowed = { reason: string; labelledBy?: readonly string[] }

const DRAWN = 'A value drawn inside a sample of the staff console, as the console would show it once checks run; the sample is labelled as a demo by the keys in labelledBy.'

const ALLOWED: Record<string, Allowed> = {
  'state.checked': { reason: 'The name of a control state (a ticked checkbox) in the controls catalogue; not a claim about a person or a name.' },
  'status.reasons.low[0]': { reason: DRAWN, labelledBy: ['status.meterNote'] },
  'status.reasons.low[1]': { reason: DRAWN, labelledBy: ['status.meterNote'] },
  'record.entry.identity': { reason: `${DRAWN} It is an entry of the demo file spine.`, labelledBy: ['record.intro'] },
  'record.kinds.check': { reason: `${DRAWN} It is an entry of the demo file spine.`, labelledBy: ['record.kinds.note'] },
}

const ALL = new Map(flatten(messages))
const text = (key: string): string => {
  const value = ALL.get(key)
  if (value === undefined) throw new Error(`No /design key ${key}`)
  return value
}

/* The catalogue itself (`en.ts`) is read above, key by key, so its allowlist applies; every other file /design renders is read here. */
const LITERALS: Literal[] = reachableSources(['design-demo', 'app/design'], ['components/marketing', 'app/(marketing)'])
  .filter((file) => !file.endsWith('design-demo/en.ts'))
  .flatMap(literalsOf)

/** Words in a /design component that would be a claim alone, keyed `file: text`, each with its reason. None today. */
const ALLOWED_LITERALS: Record<string, string> = {}

const literalKey = (literal: Literal) => `${literal.file}: ${literal.text}`

describe('screening and verification claims on /design', () => {
  it('reads the catalogue and the files /design renders', () => {
    expect(ALL.size).toBeGreaterThan(300)
    const files = new Set(LITERALS.map((literal) => literal.file))
    expect([...files].some((file) => file.startsWith('design-demo/'))).toBe(true)
    expect([...files].some((file) => file.startsWith('app/design/'))).toBe(true)
    expect([...files].some((file) => !file.startsWith('design-demo/') && !file.startsWith('app/design/'))).toBe(true)
  })

  it('no sample claims that screening or verification happens today, unless it is allowed with a reason', () => {
    const found = [...ALL].filter(([key, value]) => claimsToday(value) && ALLOWED[key] === undefined).map(([key, value]) => `${key}: ${value}`)
    expect(found).toEqual([])
  })

  it('every allowed key exists, still needs its place on the list, and gives a reason', () => {
    for (const [key, allowed] of Object.entries(ALLOWED)) {
      expect(claimsToday(text(key)), `${key} no longer needs to be allowed`).toBe(true)
      expect(allowed.reason.length, key).toBeGreaterThan(20)
    }
  })

  it('a value drawn inside a sample is allowed only while the sample says it is a demo', () => {
    for (const [key, allowed] of Object.entries(ALLOWED)) for (const label of allowed.labelledBy ?? []) expect(text(label), `${key}: ${label}`).toMatch(/\bdemo\b/i)
  })

  it('the samples this pass rewrote say what is true of a demo record', () => {
    expect(text('controls.consent.locked')).not.toMatch(/sumsub|checked/i)
    expect(text('cards.seller.note')).not.toMatch(/checked/i)
    for (const old of ['Identity checked by Sumsub', 'Individual, identity checked', 'Identity checked', 'No match on any list']) expect(claimsToday(old), old).toBe(true)
  })

  /* Review of the leftovers pass: the typography sample said "Every buyer checked." and no pattern read a person "checked" without "identity". */
  it('catches a person said to be checked, and the typography sample says what the site says', () => {
    for (const claim of ['Every buyer checked.', 'Each seller is checked', 'All owners were checked']) expect(claimsToday(claim), claim).toBe(true)
    for (const fine of ['Partly checked', 'Tick the box to confirm', 'Checked (a ticked checkbox)']) expect(claimsToday(fine), fine).toBe(false)
    expect(text('type.role.display.sample')).not.toMatch(/checked/i)
  })

  it('no component /design renders writes a claim, unless it is allowed with a reason', () => {
    const found = LITERALS.filter((literal) => claimsToday(literal.text) && ALLOWED_LITERALS[literalKey(literal)] === undefined).map((literal) => `${literal.file}:${literal.line}: ${literal.text}`)
    expect(found).toEqual([])
  })
})
