/**
 * Review of the country pass (11 December 2026): the sanctions screening
 * guide's "How identlayer handles it" must say what the service does today.
 * In production our own screening holds no list (`createConfirmedListsGateway`
 * answers none: questions 7, 63 and 139) and Sumsub's screening is a seam that
 * claims no pack list (question 132). So the guide may not say identlayer
 * screens against lists it holds, as if it held some.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { DEMO } from '@/components/marketing/graphics/demo'
import marketing from '@/messages/en/marketing.json'
import { createConfirmedListsGateway } from '@/server/gateways/lists'
import { claimsToday, knownMessageKeys, leaves, literalsOf, reachableSources, sources, SRC, type Literal } from '@/test/claims-gate'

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

/*
 * Claims pass (11 December 2026): the whole marketing message set. No
 * official sanctions list is downloaded (questions 7, 63 and 139) and Sumsub
 * screening and identity checks are written but not connected (question 132,
 * docs/STATUS.md "Sumsub"). So no string may say, in the present tense, that
 * a name is screened or a person or company verified or identified, unless it
 * says in the same string that it is a demo or that the check is not
 * connected or the list not held, or its key is on ALLOWED below with a
 * reason. A value inside a drawing ("Verified", "No match") is allowed only
 * when the drawing's own label or alt, named in `labelledBy`, says it is a demo.
 *
 * The patterns (`claimsToday`) live in `src/test/claims-gate.ts` since the film
 * pass, which holds the other public surfaces to the same gate.
 */

type Allowed = { reason: string; labelledBy?: readonly string[] }

const LAW = 'States what the law or guidance asks of a firm, with its footnote or source; not a claim about what identlayer does.'
const DRAWN = 'A value inside a drawing of the product with invented names; the drawing is labelled as a demo by the keys in labelledBy.'

const ALLOWED: Record<string, Allowed> = {
  'home.film.identity.verified': { reason: DRAWN, labelledBy: ['home.film.who', 'home.film.alt'] },
  'home.film.screening.title': { reason: DRAWN, labelledBy: ['home.film.who', 'home.film.alt'] },
  'home.film.screening.row': { reason: DRAWN, labelledBy: ['home.film.who', 'home.film.alt'] },
  'home.film.decision.note': { reason: `${DRAWN} It is the demo officer's recorded reason.`, labelledBy: ['home.film.who', 'home.film.alt'] },
  'home.files.p2': { reason: `${LAW} "What the law asks", footnotes 1 to 4.` },
  'home.readers.checked': { reason: `${DRAWN} The developer's buyer file marks each check done.`, labelledBy: ['home.readers.buyerFile', 'home.readers.developerAlt'] },
  'guides.index.cols.checked': { reason: 'The heading of the guide index column that gives the date each guide was last checked against its sources; not a claim about a person.' },
  'home.decide.reasonValue': { reason: `${DRAWN} It is the demo officer's recorded reason.`, labelledBy: ['home.decide.alt'] },
  'realEstate.buyer.rule': { reason: LAW },
  'realEstate.buyer.verified': { reason: DRAWN, labelledBy: ['realEstate.buyer.label', 'realEstate.buyer.alt'] },
  'realEstate.screening.rule': { reason: LAW },
  'realEstate.screening.none': { reason: DRAWN, labelledBy: ['realEstate.screening.label', 'realEstate.screening.alt'] },
  'how.decide.reasonValue': { reason: `${DRAWN} It is the demo officer's recorded reason.`, labelledBy: ['how.decide.caption', 'how.decide.alt'] },
  'guides.items.supervisor.sections.s5.p1': { reason: LAW },
  'guides.items.owners.sections.s1.p1': { reason: LAW },
  'guides.items.owners.sections.s6.p1': { reason: LAW },
  'guides.items.owners.drawing.below': { reason: 'A label in the guide drawing of what the regulations ask a firm to do with each person behind a company (names invented); not a claim about identlayer.' },
  'guides.items.funds.meta.description': { reason: LAW },
  'guides.items.screening.drawing.label': { reason: 'The guide drawing of when the rules ask names to be screened; not a claim about identlayer.' },
  'guides.items.screening.drawing.alt': { reason: 'The guide drawing of when the rules ask names to be screened; not a claim about identlayer.' },
  'guides.items.screening.drawing.screen': { reason: 'The guide drawing of when the rules ask names to be screened; not a claim about identlayer.' },
  'guides.items.screening.drawing.again': { reason: 'The guide drawing of when the rules ask names to be screened; not a claim about identlayer.' },
  'guides.items.pep.sections.s4.p1': { reason: LAW },
  'guides.items.pep.sections.s4.p3': { reason: LAW },
  'guides.items.dealer.rule': { reason: `${LAW} A quote; "identified" is about red flags.` },
  'guides.items.accountant.sections.s3.p3': { reason: `${LAW} "Identified" is about a suspicion.` },
  'sectors.shared.verified': { reason: DRAWN, labelledBy: ['sectors.dpms.parties.label', 'sectors.csp.nominees.label', 'sectors.csp.trusts.label'] },
  'sectors.shared.noMatch': { reason: DRAWN, labelledBy: ['sectors.dpms.parties.label'] },
  'sectors.dpms.parties.rule': { reason: LAW },
  'home.film.screening.meta': { reason: `${DRAWN} The heading of the film's screening step.`, labelledBy: ['home.film.who', 'home.film.alt'] },
  'guides.docs.c3': { reason: 'The title of a cited circular in the guides\' source list ("on sanctions screening"); names a document, not a claim about identlayer.' },
  'guides.items.screening.meta.title': { reason: 'The page title of the sanctions screening guide; names the topic, and the guide itself says no list is held.' },
  'guides.items.pep.sections.s3.p1': { reason: LAW },
  'security.today': { reason: 'Says identlayer runs only with invented data and that who processes identity checks is not decided; names the check to say it does not run on anyone real.' },
  'legal.privacy.sections.where.body': { reason: 'The privacy notice: says the identity check provider is not decided and identlayer runs only with made-up data; no claim that a check runs.' },
  'sectors.dpms.gold.checkOne': { reason: `${DRAWN} A sourcing check the officer records.`, labelledBy: ['sectors.dpms.gold.label', 'sectors.dpms.gold.alt'] },
}

const ALL = new Map(leaves(marketing))
const text = (key: string): string => {
  const value = ALL.get(key)
  if (value === undefined) throw new Error(`No marketing key ${key}`)
  return value
}

describe('screening and verification claims on the marketing site', () => {
  it('finds the marketing strings', () => {
    expect(ALL.size).toBeGreaterThan(1000)
  })

  it('the gate catches the words this pass replaced', () => {
    for (const old of [
      'identlayer follows the shares up, one company at a time, until it reaches a person. Anyone holding 25% or more is identified and screened in the same way as the buyer.',
      'Screened',
      'Four names are screened against the sanctions lists. No match.',
      'Screened again when either list changes.',
      'Four names screened against two lists at 10:37: {buyer}, {holding}, {ownerOne} and {ownerTwo}. No match on either list.',
      'The file for {property} drawn as four lanes on a clock. identlayer verifies the company at 10:31.',
      'A customer gets the same checks a property buyer does: identity, the owners behind a company, screening.',
      '{customer}, a customer, and {supplier}, a supplier. Both verified, both screened against the UAE terrorist lists and the UN consolidated list with no match.',
      'Identity checked',
      'identlayer sends the buyer one link. They prove who they are on their own phone.',
      'identlayer lists each role the arrangement needs and checks each person named in it.',
      /* Claims gate pass: the provider and accountant guides' "How identlayer handles this", as they read before it. */
      'identlayer opens an engagement for each piece of work and keeps the client’s checks, owners and screening on it, so the compliance officer decides before the work goes ahead. It does not yet record which of the five services an engagement is for, and a suspicion is raised only by the officer, out of sight of staff who are not officers.',
      'identlayer opens an engagement for each piece of work, with the client’s checks, owners and screening on it, for the compliance officer to decide. A suspicion is raised only by the officer, who weighs the secrecy exemption before recording it, and reports are kept out of sight of staff who are not officers.',
    ]) expect(claimsToday(old), old).toBe(true)
  })

  /*
   * Review of the claims gate pass (11 December 2026): the noun forms were
   * still narrow. A rewording of the two guide sentences with another verb
   * ("keeps the client’s screening on file", "identity checks and owners on
   * it") or a passive "checked against the lists" passed the gate.
   */
  it('catches a noun claim in identlayer’s voice whatever the verb, and a name "checked against" the lists', () => {
    for (const claim of [
      'identlayer opens an engagement and keeps the client’s screening on file.',
      'identlayer keeps the client’s identity checks and owners on it.',
      'identlayer opens an engagement with the client’s screening, owners and identity.',
      'identlayer handles screening and ID checks for every buyer.',
      'With identlayer, every client is checked against the sanctions lists.',
    ]) expect(claimsToday(claim), claim).toBe(true)
    for (const fine of [
      'identlayer asks for the client’s screening. Those checks are written but do not run today: no sanctions list is held yet.',
      'Each entry is checked against its fingerprints before it is shown.',
    ]) expect(claimsToday(fine), fine).toBe(false)
  })

  it('no string claims that screening or verification happens today, unless it is allowed with a reason', () => {
    const found = [...ALL].filter(([key, value]) => claimsToday(value) && ALLOWED[key] === undefined).map(([key, value]) => `${key}: ${value}`)
    expect(found).toEqual([])
  })

  it('every allowed key exists, still needs its place on the list, and gives a reason', () => {
    for (const [key, allowed] of Object.entries(ALLOWED)) {
      expect(claimsToday(text(key)), `${key} no longer needs to be allowed`).toBe(true)
      expect(allowed.reason.length, key).toBeGreaterThan(20)
    }
  })

  it('a value inside a drawing is allowed only while its drawing says it is a demo', () => {
    for (const [key, allowed] of Object.entries(ALLOWED)) {
      for (const label of allowed.labelledBy ?? []) expect(text(label), `${key}: ${label}`).toMatch(/\bdemo\b/i)
    }
  })

  it('the strings this pass rewrote say what is true, without em dashes', () => {
    expect(text('home.owners.body')).not.toMatch(/identified and screened/i)
    expect(text('home.owners.body')).toMatch(/not connected/)
    expect(text('home.film.states.s4')).not.toBe('Screened')
    expect(text('home.film.captions.s4')).toMatch(/\bdemo\b/i)
    expect(text('home.film.captions.s4')).toMatch(/no sanctions list is held/i)
    expect(text('home.film.who')).toMatch(/\bdemo\b/i)
    expect(text('how.checks.alt')).not.toMatch(/identlayer verifies/i)
    expect(text('how.checks.alt')).not.toMatch(/identlayer screens/i)
    expect(text('realEstate.screening.label')).toMatch(/\bdemo\b/i)
    expect(text('realEstate.screening.alt')).toMatch(/neither list is held/i)
    expect(text('realEstate.screening.again')).toMatch(/^once the lists are held/i)
    expect(text('sectors.dpms.parties.does')).toMatch(/simulator/)
    expect(text('sectors.dpms.parties.alt')).toMatch(/^a demo/i)
    for (const [key, value] of ALL) if (/^(home|realEstate|how|inspection|sectors)\./.test(key)) expect(value.includes(String.fromCharCode(0x2014)), key).toBe(false)
  })
})

/*
 * Review of the claims pass (11 December 2026). Two holes the message scan
 * above did not close:
 *
 * 1. DEMO.spine (graphics/demo.ts) is the demo record, and two of its rows
 *    say "Company identity verified" and "Screening: no match" in
 *    identlayer's name. Every drawing that prints it, or a result drawn from
 *    it, must say in its own label that it is a demo. The home record ledger,
 *    the inspection slips and the developer's buyer file ("Screening:
 *    Checked") did not.
 * 2. "demo" anywhere in a string excused a claim in identlayer's own voice:
 *    "identlayer screens every name. Try the demo." passed. A claim with
 *    identlayer as its subject now needs words that say the check does not
 *    run today.
 */


/** Every file that prints DEMO.spine or a result drawn from it, and the message keys that label its drawing. */
const SPINE_DRAWINGS: Record<string, readonly string[]> = {
  'components/marketing/film/Film.tsx': ['home.film.who'],
  'components/marketing/realestate/IdentitySheet.tsx': ['realEstate.buyer.label'],
  'components/marketing/realestate/ScreeningSheet.tsx': ['realEstate.screening.label'],
  'components/marketing/how/Lanes.tsx': ['how.checks.label'],
  'components/marketing/home/Record.tsx': ['home.record.above', 'home.record.table'],
  'components/marketing/home/Readers.tsx': ['home.readers.buyerFile', 'home.readers.developerAlt'],
  'app/(marketing)/inspection/page.tsx': ['inspection.slips.label', 'inspection.slips.alt'],
}

describe('the demo record and the drawings that print it', () => {
  it('the demo record does hold rows that would be a claim if they stood alone', () => {
    expect(DEMO.spine.filter((row) => claimsToday(row.what)).map((row) => row.what)).toEqual(['Company identity verified', 'Owners traced: 60% and 40%, both identified', 'Screening: no match'])
  })

  it('every file that prints the demo record is known', () => {
    const using = sources(SRC)
      .filter((file) => !file.endsWith(path.join('graphics', 'demo.ts')) && fs.readFileSync(file, 'utf8').includes('DEMO.spine'))
      .map((file) => path.relative(SRC, file).split(path.sep).join('/'))
      .sort()
    expect(using).toEqual(Object.keys(SPINE_DRAWINGS).sort())
  })

  it('each of those drawings says in its label that it is a demo', () => {
    for (const [file, keys] of Object.entries(SPINE_DRAWINGS)) for (const key of keys) expect(text(key), `${file}: ${key}`).toMatch(/\bdemo\b/i)
  })

  it('a bare "Checked" beside a screening row is a drawn result', () => {
    expect(claimsToday('Checked')).toBe(true)
  })

  it('"demo" elsewhere in the string does not excuse a claim in identlayer’s own voice', () => {
    expect(claimsToday('identlayer screens every name against both lists. Try the demo.')).toBe(true)
    expect(claimsToday('identlayer verifies the company. See the demo.')).toBe(true)
    expect(claimsToday('In the demo, four names are screened with no match.')).toBe(false)
    expect(claimsToday('identlayer screens each name once the lists are held.')).toBe(false)
  })
})

/*
 * Claims gate pass (11 December 2026): words written straight into the
 * marketing components. The gates above read the message files and the
 * demo record only, so a sentence typed into a component's JSX or a string
 * literal was never checked. This reads every source file under
 * src/components/marketing and src/app/(marketing) with the TypeScript
 * parser (as src/server/usecases/copy-literals.test.ts does) and holds each
 * piece of words to the same gate: JSX text, string literals and the fixed
 * parts of template literals. A literal with no space that starts with a
 * small letter is a message key, a prop value or a code ("verified" in
 * `t('verified')"), not words a visitor reads, and is left out; words on the
 * site are sentence case, so a one-word label such as "Checked" starts with a
 * capital and is read.
 */

const MARKETING_ROOTS = ['components/marketing', 'app/(marketing)'] as const

/*
 * Leftovers pass (11 December 2026): and every file the site imports from other folders, as far as the imports go
 * (`reachableSources`). The public pages' folders and /design are left out: their own gates read them
 * (`src/test/public-claims.test.ts`, `src/design-demo/design-claims.test.ts`).
 */
const LITERALS: Literal[] = reachableSources(MARKETING_ROOTS, ['app/l', 'components/link', 'components/reuse', 'app/f', 'components/files', 'app/(auth)', 'components/account', 'app/onboarding', 'design-demo', 'app/design']).flatMap(literalsOf)

const SPINE_ROW = 'A row of the demo record (DEMO.spine), printed only inside the drawings listed in SPINE_DRAWINGS, each held to a label that says demo by the tests above.'

/** Words in a component that would be a claim alone, keyed `file: text`, each with its reason. */
const ALLOWED_LITERALS: Record<string, string> = {
  'components/marketing/graphics/demo.ts: Company identity verified': SPINE_ROW,
  'components/marketing/graphics/demo.ts: Owners traced: 60% and 40%, both identified': SPINE_ROW,
  'components/marketing/graphics/demo.ts: Screening: no match': SPINE_ROW,
}

const literalKey = (literal: Literal) => `${literal.file}: ${literal.text}`

describe('words written straight into the marketing components', () => {
  it('reads the components and the site pages', () => {
    const files = new Set(LITERALS.map((literal) => literal.file))
    expect([...files].some((file) => file.startsWith('components/marketing/'))).toBe(true)
    expect([...files].some((file) => file.startsWith('app/(marketing)/'))).toBe(true)
    expect(LITERALS.length).toBeGreaterThan(500)
  })

  it('no component writes a screening or verification claim, unless it is allowed with a reason', () => {
    const found = LITERALS.filter((literal) => claimsToday(literal.text) && ALLOWED_LITERALS[literalKey(literal)] === undefined).map((literal) => `${literal.file}:${literal.line}: ${literal.text}`)
    expect(found).toEqual([])
  })

  it('every allowed literal is still written and still needs its place, with a reason', () => {
    const written = new Set(LITERALS.map(literalKey))
    for (const [key, reason] of Object.entries(ALLOWED_LITERALS)) {
      expect(written.has(key), `${key} is no longer written`).toBe(true)
      expect(claimsToday(key.slice(key.indexOf(': ') + 2)), `${key} no longer needs to be allowed`).toBe(true)
      expect(reason.length, key).toBeGreaterThan(20)
    }
  })

  it('would catch a claim typed into JSX text, a string literal or a template literal', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'claims-probe-'))
    const file = path.join(dir, 'Probe.tsx')
    try {
      fs.writeFileSync(
        file,
        [
          'export function Probe({ who }: { who: string }) {',
          '  const alt = `Every name is screened, ${who} included.`',
          '  return (',
          '    <section aria-label="identlayer keeps the client’s checks, owners and screening on it">',
          '      <p>An engagement with screening for every client.</p>',
          '      <p>Identity verification on every buyer.</p>',
          '      <img alt={alt} src="/x.png" />',
          '      <p>{t(\'verified\')}</p>',
          '    </section>',
          '  )',
          '}',
        ].join('\n'),
      )
      const caught = literalsOf(file).filter((literal) => claimsToday(literal.text)).map((literal) => literal.text)
      expect(caught).toEqual([
        'Every name is screened, {} included.',
        'identlayer keeps the client’s checks, owners and screening on it',
        'An engagement with screening for every client.',
        'Identity verification on every buyer.',
      ])
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })

  /*
   * Copy pass (11 December 2026): a claim split across concatenation or around a template's placeholders, and a
   * single lower-case word that is a drawn result, passed the scan above. Both are read now; a single word that is
   * plainly code (a message key, a compared value, a property name, a type) is still left out.
   */
  it('would catch a claim split across concatenation or placeholders, and a lower-case drawn result', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'claims-probe-'))
    const file = path.join(dir, 'Split.tsx')
    try {
      fs.writeFileSync(
        file,
        [
          "type State = 'verified' | 'open'",
          'export function Split({ verb, state, t }: { verb: string; state: State; t: (key: string) => string }) {',
          "  const one = 'Every name is ' + 'screened ' + 'on the day.'",
          "  const two = 'identlayer ' + verb + ' and the buyer is ' + `${verb} ` + 'verified'",
          '  const three = `${verb} every buyer is ${verb}ied and screened`',
          "  const row = { label: 'screened', verified: true }",
          "  if (state === 'verified') return <p>{t('verified')}</p>",
          "  switch (state) { case 'verified': return null }",
          '  return (',
          '    <p data-label="identified">',
          "      {one}{two}{three}{row.label}{'verified'}",
          '    </p>',
          '  )',
          '}',
        ].join('\n'),
      )
      const caught = literalsOf(file).filter((literal) => claimsToday(literal.text)).map((literal) => literal.text)
      expect(caught).toEqual([
        'Every name is screened on the day.',
        'identlayer {} and the buyer is {} verified',
        '{} every buyer is {}ied and screened',
        'screened',
        'identified',
        'verified',
      ])
      /* Each piece alone was no claim the old scan read. */
      expect(['Every name is ', 'screened ', 'on the day.'].some((piece) => claimsToday(piece) && /\s/.test(piece.trim()))).toBe(false)
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })

  /*
   * Review of the copy pass (11 December 2026): a `+` chain inside parentheses, or cast after them, was read piece by
   * piece: the top of the chain was found by unwrapping its parent, which unwrapped back to the chain itself.
   */
  it('would catch a claim split across concatenation inside parentheses or a cast', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'claims-probe-'))
    const file = path.join(dir, 'Wrapped.tsx')
    try {
      fs.writeFileSync(
        file,
        [
          'export function Wrapped({ verb }: { verb: string }) {',
          "  const one = ('Checked against ' + 'the sanctions lists')",
          "  const two = ('identlayer keeps ' + 'the screening') as string",
          "  const three = (('Checked against ' + 'both lists') + verb)",
          '  return <p>{one}{two}{three}</p>',
          '}',
        ].join('\n'),
      )
      const caught = literalsOf(file).filter((literal) => claimsToday(literal.text)).map((literal) => literal.text)
      expect(caught).toEqual(['Checked against the sanctions lists', 'identlayer keeps the screening', 'Checked against both lists{}'])
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })

  /*
   * Review of the copy pass (11 December 2026): JSX text beside a string in braces renders as one sentence, but the
   * scan read the text and the string apart, and neither claimed alone.
   */
  it('would catch a claim split between JSX text and a string in braces', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'claims-probe-'))
    const file = path.join(dir, 'Children.tsx')
    try {
      fs.writeFileSync(
        file,
        [
          'export function Children({ n }: { n: number }) {',
          '  return (',
          '    <div>',
          "      <p>Checked against {'the sanctions lists'}</p>",
          "      <p>identlayer keeps {n} files and the {'screening'}</p>",
          '      <p>Plain {n} words</p>',
          '    </div>',
          '  )',
          '}',
        ].join('\n'),
      )
      const caught = literalsOf(file).filter((literal) => claimsToday(literal.text)).map((literal) => literal.text)
      expect(caught).toEqual(['Checked against the sanctions lists', 'identlayer keeps {} files and the screening'])
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })

  /*
   * Leftovers pass (11 December 2026): three more holes. An array of strings joined into one text was read element by
   * element; a single word passed to any call was taken as a message key, a drawn result handed to a helper included;
   * and the gates read their own folders only, not the files those import.
   */
  it('would catch a claim in a joined array, and a single word passed to a call that is no message key', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'claims-probe-'))
    const file = path.join(dir, 'Joined.tsx')
    try {
      fs.writeFileSync(
        file,
        [
          'export function Joined({ who, t, badge }: { who: string; t: (key: string) => string; badge: (state: string) => string }) {',
          "  const one = ['Every name is', 'screened', 'on the day.'].join(' ')",
          "  const two = ['identlayer', who, 'every buyer'].join(' ')",
          "  const three = ['Checked against ', 'the sanctions lists'].join('')",
          "  const rows = ['Plain words', 'More plain words']",
          "  return <p>{one}{two}{three}{rows}{t('verified')}{badge('verifies')}</p>",
          '}',
        ].join('\n'),
      )
      const caught = literalsOf(file).filter((literal) => claimsToday(literal.text)).map((literal) => literal.text)
      /* The joined texts, the element read alone, and the word handed to a helper; `t('verified')` is a key of the message files and stays out. */
      expect(caught).toEqual(['Every name is screened on the day.', 'screened', 'Checked against the sanctions lists', 'verifies'])
      expect(knownMessageKeys().has('verified')).toBe(true)
      expect(knownMessageKeys().has('verifies')).toBe(false)
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })

  it('reads the files the site imports from other folders', () => {
    const files = new Set(LITERALS.map((literal) => literal.file))
    expect([...files].some((file) => !MARKETING_ROOTS.some((root) => file.startsWith(`${root}/`)))).toBe(true)
    for (const file of files) expect(file.startsWith('server/') || file.startsWith('design-demo/'), file).toBe(false)
  })
})
