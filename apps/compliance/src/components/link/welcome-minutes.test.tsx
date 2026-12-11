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
import { MODELLED_LINK_MINUTES, type TimedLinkParty } from './link-minutes'
import { developerShareFor, linkCopyFor } from './sector-copy'
import { WelcomeScreen } from './WelcomeScreen'

const PACKS = Object.keys(MODELLED_LINK_MINUTES) as SectorPackId[]
const PARTIES: TimedLinkParty[] = ['individual', 'company', 'trust', 'owner']

const HOLDER: Record<TimedLinkParty, { role: LinkFlowView['role']; kind: LinkFlowView['party']['kind']; steps: LinkFlowView['steps'] }> = {
  individual: { role: 'customer', kind: 'individual', steps: ['consent', 'identity', 'funds', 'review'] },
  company: { role: 'customer', kind: 'company', steps: ['consent', 'identity', 'owners', 'funds', 'review'] },
  trust: { role: 'customer', kind: 'legal_arrangement', steps: ['consent', 'identity', 'owners', 'funds', 'review'] },
  owner: { role: 'owner', kind: 'individual', steps: ['consent', 'identity', 'review'] },
}

function welcomeText(pack: SectorPackId, party: TimedLinkParty): string {
  const holder = HOLDER[party]
  return drawn(pack, {
    organisation: { name: 'Demo Organisation', accentColour: null },
    party: { id: 'DEMO-PARTY-1', kind: holder.kind, displayName: 'Demo Holder' },
    role: holder.role,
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
