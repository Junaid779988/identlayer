/**
 * Sector link timing (11 December 2026). The welcome screen tells every link
 * holder how long the link takes. Those minutes are checked against our time
 * model only by the timed walks (e2e/buyer-time.spec.ts and
 * e2e/sector-time.spec.ts), which run outside the default e2e run. This test
 * is in the default checks: it draws the welcome screen for every sector and
 * every kind of link holder (a person, a company, a trust, an owner) and
 * holds the minutes it says to the figure the timed walks recorded in
 * ./link-minutes.ts, and each recorded promise to its modelled total rounded
 * up. A copy change that drifts from the model fails here.
 */
import type { SectorPackId } from '@identlayer/core'
import { renderToStaticMarkup } from 'react-dom/server'
import { createSlidingWindowRateLimiter } from '@identlayer/core'
import { describe, expect, it } from 'vitest'
import { sectorColourOf } from '@/config/console-sector'
import link from '@/messages/en/link.json'
import { addOwner, addParty, createDeal, issuePartyLink, linkFlowView, openPartyLink, type LinkFlowView } from '@/server/usecases'
import { seededHarness } from '@/test/harness'
import { MODELLED_LINK_MINUTES, MODELLED_OWNER_ENTITY_LINKS, MODELLED_REAL_ESTATE_ONLY, WAIT_TOLERANCE_MINUTES, type ModelledLink, type TimedLinkParty } from './link-minutes'
import { developerShareFor, linkCopyFor } from './sector-copy'
import { WelcomeScreen } from './WelcomeScreen'

const PACKS = Object.keys(MODELLED_LINK_MINUTES) as SectorPackId[]
const PARTIES: TimedLinkParty[] = ['individual', 'company', 'trust', 'owner', 'trustParty']

const HOLDER: Record<TimedLinkParty | 'seller', { role: LinkFlowView['role']; kind: LinkFlowView['party']['kind']; steps: LinkFlowView['steps']; namedInTrust?: boolean }> = {
  individual: { role: 'customer', kind: 'individual', steps: ['consent', 'identity', 'funds', 'review'] },
  company: { role: 'customer', kind: 'company', steps: ['consent', 'identity', 'owners', 'funds', 'review'] },
  trust: { role: 'customer', kind: 'legal_arrangement', steps: ['consent', 'identity', 'owners', 'funds', 'review'] },
  owner: { role: 'owner', kind: 'individual', steps: ['consent', 'identity', 'review'] },
  /* Copy pass (11 December 2026): a person a trust named, on their own link, and a seller (real estate). */
  trustParty: { role: 'owner', kind: 'individual', steps: ['consent', 'identity', 'review'], namedInTrust: true },
  seller: { role: 'seller', kind: 'individual', steps: ['consent', 'identity', 'funds', 'review'] },
}

function welcomeText(pack: SectorPackId, party: TimedLinkParty | 'seller'): string {
  const holder = HOLDER[party]
  return drawn(pack, {
    organisation: { name: 'Demo Organisation', accentColour: null },
    party: { id: 'DEMO-PARTY-1', kind: holder.kind, displayName: 'Demo Holder', residenceCountry: null, nationalityCountry: null },
    role: holder.role,
    namedInTrust: holder.namedInTrust ?? false,
    steps: holder.steps,
    stepsDone: [],
    next: 'consent',
    canSubmit: false,
    consent: { given: false },
    identity: { state: 'open', simulated: true },
    owners: null,
    funds: { sources: [] },
  })
}

function drawn(pack: SectorPackId, view: LinkFlowView): string {
  const html = renderToStaticMarkup(
    <WelcomeScreen view={view} copy={linkCopyFor(pack, link)} sector={{ colour: sectorColourOf(pack), developerShare: developerShareFor(pack) }} expires="12 December 2026" onContinue={() => undefined} />,
  )
  return html.replace(/<[^>]+>/g, ' ')
}

describe('welcome screen minutes', () => {
  it('records every sector and every kind of link holder', () => {
    expect(PACKS.sort()).toEqual(['ae.auditors', 'ae.csp', 'ae.dpms', 'ae.real_estate'])
  })

  for (const pack of PACKS) {
    for (const party of PARTIES) {
      it(`${pack} ${party}: the welcome screen says the modelled minutes, rounded up`, () => {
        const recorded = MODELLED_LINK_MINUTES[pack][party]
        expect(recorded.promise, `${pack} ${party}: the promise is the model rounded up`).toBe(Math.ceil(recorded.modelled))
        const said = [...welcomeText(pack, party).matchAll(/about (\d+) minutes?/g)].map((match) => Number(match[1]))
        expect(said, `${pack} ${party}: the welcome screen says one time`).toHaveLength(1)
        expect(said[0], `${pack} ${party}: the welcome screen says the modelled minutes`).toBe(recorded.promise)
      })
    }
  }

  /*
   * Stale pass (11 December 2026): the walks assert only the whole minute
   * (promiseIsTheModel in e2e/link-time.ts), so the recorded tenth was never
   * checked. A walk prints its model to the tenth, `(seconds / 60).toFixed(1)`
   * (the summary in e2e/link-time.ts), and the tenth recorded here is that
   * printed figure. Every walk that prints the recorded tenth must round up to
   * the recorded promise: a tenth on the whole minute (9.0) is printed for
   * walks of 8.95 to 9.05 minutes, which round up to 9 or to 10, so it cannot
   * stand for one promise.
   */
  for (const pack of PACKS) {
    for (const party of PARTIES) {
      it(`${pack} ${party}: the recorded model is a tenth that every walk printing it rounds up to the promise`, () => {
        const recorded = MODELLED_LINK_MINUTES[pack][party]
        const tenth = (seconds: number) => Number((seconds / 60).toFixed(1))
        expect(Number.isFinite(recorded.modelled) && recorded.modelled > 0, `${pack} ${party}: a model is a positive number of minutes`).toBe(true)
        expect(Number(recorded.modelled.toFixed(1)), `${pack} ${party}: the model is recorded to the tenth, as the walk prints it`).toBe(recorded.modelled)
        expect(tenth(recorded.modelled * 60), `${pack} ${party}: the walk prints the recorded tenth back`).toBe(recorded.modelled)
        /* The shortest and longest walks that print this tenth (one hundredth of a second inside the edges). */
        const shortest = (recorded.modelled - 0.05) * 60 + 0.01
        const longest = (recorded.modelled + 0.05) * 60 - 0.01
        expect([tenth(shortest), tenth(longest)], `${pack} ${party}: both edges print the recorded tenth`).toEqual([recorded.modelled, recorded.modelled])
        expect(Math.ceil(shortest / 60), `${pack} ${party}: the shortest walk printing ${String(recorded.modelled)} rounds up to the promise`).toBe(recorded.promise)
        expect(Math.ceil(longest / 60), `${pack} ${party}: the longest walk printing ${String(recorded.modelled)} rounds up to the promise`).toBe(recorded.promise)
        expect(recorded.measured, `${pack} ${party}: the day of the walk`).toMatch(/^\d{4}-\d{2}-\d{2}$/)
        expect(new Date(`${recorded.measured}T00:00:00Z`).getTime(), `${pack} ${party}: the walk's day is a real day`).not.toBeNaN()
      })
    }
  }

  /*
   * Copy pass (11 December 2026): the walks themselves now assert the tenth (heldToRecord in e2e/link-time.ts): the
   * person's part exactly, the total within WAIT_TOLERANCE_MINUTES. Each record's `person` is a tenth no larger
   * than its total, and the links walked in real estate only are recorded the same way.
   */
  const ALL_RECORDS: Array<[string, ModelledLink<number | null>]> = [
    ...PACKS.flatMap((pack) => PARTIES.map((party) => [`${pack} ${party}`, MODELLED_LINK_MINUTES[pack][party]] as [string, ModelledLink<number | null>])),
    ...Object.entries(MODELLED_REAL_ESTATE_ONLY).map(([key, value]) => [`ae.real_estate ${key}`, value] as [string, ModelledLink<number | null>]),
    /* Leftovers pass: a company or trust named as an owner, walked in the other three sectors too. */
    ...Object.entries(MODELLED_OWNER_ENTITY_LINKS).flatMap(([pack, links]) => Object.entries(links).map(([key, value]) => [`${pack} ${key}`, value] as [string, ModelledLink<number | null>])),
  ]
  for (const [who, recorded] of ALL_RECORDS) {
    it(`${who}: the person's part is recorded to the tenth, inside the total`, () => {
      expect(Number(recorded.person.toFixed(1)), who).toBe(recorded.person)
      expect(recorded.person, who).toBeGreaterThan(0)
      expect(recorded.person, who).toBeLessThanOrEqual(recorded.modelled)
      expect(Number(recorded.modelled.toFixed(1)), who).toBe(recorded.modelled)
    })
  }

  it('the tolerance on the total never lets a walk run past the minute its welcome screen promises', () => {
    expect(WAIT_TOLERANCE_MINUTES).toBeGreaterThan(0)
    expect(WAIT_TOLERANCE_MINUTES).toBeLessThanOrEqual(0.2)
    for (const [who, recorded] of ALL_RECORDS) {
      if (recorded.promise === null) continue
      /* A walk printing up to the tolerance above the record still rounds up to the promise; one that runs shorter fails the walk's own rounding check instead. */
      expect(Math.ceil(Number((recorded.modelled + WAIT_TOLERANCE_MINUTES).toFixed(1))), who).toBe(recorded.promise)
    }
  })

  it('a seller in real estate is told the minutes recorded for a seller, which round up from the model', () => {
    const recorded = MODELLED_REAL_ESTATE_ONLY.seller
    expect(recorded.promise).toBe(Math.ceil(recorded.modelled))
    const said = [...welcomeText('ae.real_estate', 'seller').matchAll(/about (\d+) minutes?/g)].map((match) => Number(match[1]))
    expect(said).toEqual([recorded.promise])
  })

  it('a company or trust named as an owner is recorded with no promise, as its welcome line gives none', () => {
    expect(MODELLED_REAL_ESTATE_ONLY.ownerCompany.promise).toBeNull()
    expect(MODELLED_REAL_ESTATE_ONLY.ownerTrust.promise).toBeNull()
    /* Leftovers pass: walked in every sector now, each recorded, none promised while the line gives no number (387). */
    expect(Object.keys(MODELLED_OWNER_ENTITY_LINKS).sort()).toEqual(['ae.auditors', 'ae.csp', 'ae.dpms'])
    for (const links of Object.values(MODELLED_OWNER_ENTITY_LINKS)) for (const recorded of Object.values(links)) expect(recorded.promise).toBeNull()
    for (const key of ['timeOwnerCompany', 'timeOwnerTrust'] as const) expect(link.welcome[key]).not.toMatch(/\d/)
  })

  it('a tenth on the whole minute, or a figure finer than a tenth, fails the check above', () => {
    const holds = (modelled: number, promise: number) => {
      const tenth = (seconds: number) => Number((seconds / 60).toFixed(1))
      const shortest = (modelled - 0.05) * 60 + 0.01
      const longest = (modelled + 0.05) * 60 - 0.01
      return Number(modelled.toFixed(1)) === modelled && tenth(shortest) === modelled && tenth(longest) === modelled && Math.ceil(shortest / 60) === promise && Math.ceil(longest / 60) === promise
    }
    expect(holds(8.8, 9)).toBe(true)
    expect(holds(9.0, 9)).toBe(false)
    expect(holds(8.85, 9)).toBe(false)
    expect(holds(8.8, 10)).toBe(false)
  })

  it('every minute in the welcome lines of link.json is one some link holder is shown', () => {
    const shown = new Set(PACKS.flatMap((pack) => PARTIES.map((party) => MODELLED_LINK_MINUTES[pack][party].promise)))
    const lines: string[] = [...Object.values(link.welcome), ...Object.values(link.sectors).flatMap((sector) => Object.values(sector.welcome))].filter((value): value is string => typeof value === 'string')
    for (const line of lines) for (const match of line.matchAll(/about (\d+) minutes?/g)) expect(shown, line).toContain(Number(match[1]))
  })

  /*
   * Review of the timing pass (11 December 2026). An officer can issue a link
   * for any party (issuePartyLink), including a company or trust recorded as an
   * owner beneath the customer. That holder's role is `owner` and its kind is
   * not a person, so its flow has the owners step a person's owner link never
   * has, and no walk times it. It must not read the 6 minutes walked for a
   * person named as an owner: it gets the line with no number.
   */
  for (const kind of ['company', 'legal_arrangement'] as const) {
    it(`a ${kind} named as an owner, given a link of its own, is promised no minutes no walk measured`, async () => {
      const h = await seededHarness()
      const agent = () => h.as('agent')
      const { deal } = await createDeal(agent(), { type: 'sale', emirate: 'Dubai', community: 'Demo Minutes Court', unit: '5', tenure: 'freehold', priceAed: 1_500_000 })
      const { party: company } = await addParty(agent(), { dealId: deal.id, side: 'buyer', kind: 'company', displayName: 'Demo Minutes Holdings', residenceCountry: 'AE', nationalityCountry: 'AE' })
      const { owner } = await addOwner(agent(), { parentPartyId: company.id, kind, displayName: 'Demo Minutes Owning Entity', ownershipPercent: 60, controlBasis: 'shares' })
      const issued = await issuePartyLink(agent(), { partyId: owner.id, dealId: null })
      const limiter = createSlidingWindowRateLimiter({ limit: 500, windowMs: 60_000, now: () => h.now.getTime() })
      const opened = await openPartyLink({ system: h.system, now: h.now, rateLimiter: limiter }, { token: issued.token, clientKey: 'test' })
      if (!opened.ok) throw new Error(opened.reason)
      const view = await linkFlowView(h.viaLink(opened.actor))
      expect(view.role).toBe('owner')
      expect(view.steps).toContain('owners')
      const text = drawn('ae.real_estate', view)
      expect([...text.matchAll(/about (\d+) minutes?/g)].map((match) => match[1]), text).toEqual([])
      expect(text).toContain(kind === 'company' ? 'official documents and the names of its owners' : 'documents and the names of the people behind it')
    })
  }
})
