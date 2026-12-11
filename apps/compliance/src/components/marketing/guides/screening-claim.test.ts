/**
 * Review of the country pass (11 December 2026): the sanctions screening
 * guide's "How identlayer handles it" must say what the service does today.
 * In production our own screening holds no list (`createConfirmedListsGateway`
 * answers none: questions 7, 63 and 139) and Sumsub's screening is a seam that
 * claims no pack list (question 132). So the guide may not say identlayer
 * screens against lists it holds, as if it held some.
 */
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { DEMO } from '@/components/marketing/graphics/demo'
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
 */
const CLAIMS: readonly RegExp[] = [
  /\bscreened\b/i,
  /\b(identlayer|it|the software) screens\b/i,
  /\bscreens (each|every|all|four|the) names?\b/i,
  /\bno match\b/i,
  /\bverif(ies|ied)\b/i,
  /\bidentif(ies|ied)\b/i,
  /\bidentity (is )?checked\b/i,
  /\bprove who they are\b/i,
  /\bchecks (both|each|every)\b/i,
  /\bidentlayer checks\b/i,
  /\bgets the same checks\b/i,
  /^checked$/i,
]

/* A claim with identlayer as its subject: "demo" elsewhere in the string does not excuse it; it must say the check does not run today. */
const VOICE: readonly RegExp[] = [/\b(identlayer|it|the software) (screens|verifies|identifies|checks)\b/i, /\bscreens (each|every|all|four|the) names?\b/i]
const NOT_RUNNING = /\bnot connected\b|\bneither list\b|\bno (sanctions )?list is held\b|\bnot (yet )?held\b|\bonce the lists are held\b|\bdoes not run\b/i

/* Words that make a claim true today: it is a demo, or it says the check does not run. */
const QUALIFIED = /\bdemo\b|\bnot connected\b|\bneither list\b|\bno (sanctions )?list is held\b|\bnot (yet )?held\b|\bonce the lists are held\b/i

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
  'sectors.dpms.gold.checkOne': { reason: `${DRAWN} A sourcing check the officer records.`, labelledBy: ['sectors.dpms.gold.label', 'sectors.dpms.gold.alt'] },
}

function leaves(node: unknown, trail: string[] = [], found: Array<[string, string]> = []): Array<[string, string]> {
  if (typeof node === 'string') found.push([trail.join('.'), node])
  else if (node !== null && typeof node === 'object') for (const [key, value] of Object.entries(node)) leaves(value, [...trail, key], found)
  return found
}

const ALL = new Map(leaves(marketing))
const text = (key: string): string => {
  const value = ALL.get(key)
  if (value === undefined) throw new Error(`No marketing key ${key}`)
  return value
}

/** True when the string claims, in the present tense and without saying otherwise, that screening or verification happens. */
function claimsToday(value: string): boolean {
  if (VOICE.some((pattern) => pattern.test(value)) && !NOT_RUNNING.test(value)) return true
  return CLAIMS.some((pattern) => pattern.test(value)) && !QUALIFIED.test(value)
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
    ]) expect(claimsToday(old), old).toBe(true)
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

const SRC = path.resolve(import.meta.dirname, '../../..')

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

function sources(dir: string, found: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) sources(full, found)
    else if (/\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)) found.push(full)
  }
  return found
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
