/**
 * Sector pass (11 December 2026): a dealer's customer, a corporate service
 * provider's client and an accountant's client receive the shared /l/<token>
 * flow, whose base words are real estate's. Every link screen is drawn here
 * for every sector, in each state it has, and no real estate word may reach a
 * party of another sector; neither may the copy handed to the browser carry
 * one. The steps card takes the pack's colour, and each sector's "UAE law
 * requires" sentence stays pinned to its version.
 */
import { getSectorPack, linkStatusView, sha256Hex, type RuleSource, type SectorPackId } from '@identlayer/core'
import type { ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { sectorColourOf } from '@/config/console-sector'
import link from '@/messages/en/link.json'
import { LINK_CONSENT_VERSIONS } from '@/server/usecases/giveLinkConsent'
import type { LinkFlowView } from '@/server/usecases'
import { MAX_CARD_DEPTH, maxCardDepth } from '@/test/card-nesting'
import { ConsentScreen } from './ConsentScreen'
import { fill, type LinkSector } from './copy'
import { DoneScreen } from './DoneScreen'
import { FundsForm } from './FundsForm'
import { FundsScreen } from './FundsScreen'
import { IdentityScreen } from './IdentityScreen'
import { GroupForm } from './GroupForm'
import { OwnerForm } from './OwnerForm'
import { OwnersScreen } from './OwnersScreen'
import { ReviewScreen } from './ReviewScreen'
import { dealerScopeAmount, developerShareFor, LINK_SECTOR_KEY, linkCopyFor, type LinkCopy } from './sector-copy'
import { StatusPanel } from './StatusPanel'
import { WelcomeScreen } from './WelcomeScreen'

const PACKS: SectorPackId[] = ['ae.real_estate', 'ae.dpms', 'ae.csp', 'ae.auditors']
const OTHERS = PACKS.filter((pack) => pack !== 'ae.real_estate')

/** Words of the real estate sector. None may reach a party of another sector. */
const REAL_ESTATE_WORDS = /\b(brokers?|brokerages?|propert(y|ies)|real estate|developers?|buyers?|sellers?|off-plan|landlords?|tenants?|realty|title deed|community|unit)\b/i
/** A sale is a dealer's own word; a provider's or an accountant's client is not on a sale. */
const SALE_WORDS = /\b(sales?|purchases?|selling|buying)\b/i

const forbiddenFor = (pack: SectorPackId): RegExp[] => (pack === 'ae.dpms' ? [REAL_ESTATE_WORDS] : [REAL_ESTATE_WORDS, SALE_WORDS])

/**
 * "Sale of a property" names a source of the person's own money (a flat they
 * sold), not the sector: a dealer's customer may pay from it. It appears only
 * as an option of the source type list, and is the one exception.
 */
const SOURCE_OPTION = 'Sale of a property'

const ORG = { 'ae.real_estate': 'Demo Realty', 'ae.dpms': 'Demo Gold and Gems', 'ae.csp': 'Demo Corporate Services', 'ae.auditors': 'Demo Audit and Accounting' } as const

function view(pack: SectorPackId, over: Partial<LinkFlowView> = {}): LinkFlowView {
  return {
    organisation: { name: ORG[pack], accentColour: null },
    party: { id: 'DEMO-PARTY-1', kind: 'company', displayName: 'Demo Cedar Trading', residenceCountry: null, nationalityCountry: null },
    role: 'customer',
    namedInTrust: false,
    steps: ['consent', 'identity', 'owners', 'funds', 'review'],
    stepsDone: [],
    next: 'consent',
    canSubmit: false,
    consent: { given: false },
    identity: { state: 'open', simulated: true },
    owners: {
      thresholdPercent: 25,
      managingOfficialAccepted: true,
      arrangement: null,
      complete: false,
      entities: [
        {
          partyId: 'DEMO-PARTY-1',
          displayName: 'Demo Cedar Trading',
          isCustomer: true,
          kind: 'company',
          beneficiaryClass: null,
          listedPercent: 60,
          owners: [
            { partyId: 'DEMO-PARTY-2', displayName: 'Demo Owner Rahma', kind: 'individual', ownershipPercent: 40, basis: 'shares', arrangementRole: null, progress: 'started' },
            { partyId: 'DEMO-PARTY-3', displayName: 'Demo Holding Parent', kind: 'company', ownershipPercent: 20, basis: 'shares', arrangementRole: null, progress: null },
          ],
        },
        { partyId: 'DEMO-PARTY-3', displayName: 'Demo Holding Parent', isCustomer: false, kind: 'company', beneficiaryClass: null, listedPercent: 0, owners: [] },
      ],
      needs: [{ kind: 'stake_unrecorded', role: null, entityId: 'DEMO-PARTY-1', entityName: 'Demo Cedar Trading', unlistedPercent: 40 }],
      notes: [{ kind: 'records_need_correcting', role: null, entityId: 'DEMO-PARTY-3', entityName: 'Demo Holding Parent', unlistedPercent: null }],
    },
    funds: { sources: [{ id: 'DEMO-SOF-1', sourceType: 'business_income', amountAed: 90_000, description: 'Demo trading income', documents: 2 }] },
    ...over,
  }
}

const instrumentOf = (source: RuleSource) => (source.kind === 'guidance' ? source.instrument : 'unconfirmed')
const sectorOf = (pack: SectorPackId): LinkSector => ({ colour: sectorColourOf(pack), developerShare: developerShareFor(pack) })
const noop = () => undefined

/** Every link screen, in every state it draws differently, for one sector. */
function screens(pack: SectorPackId, copy: LinkCopy): Array<[string, ReactElement]> {
  const sector = sectorOf(pack)
  const person = { party: { id: 'DEMO-PARTY-9', kind: 'individual' as const, displayName: 'Demo Customer Farah', residenceCountry: null, nationalityCountry: null }, steps: ['consent', 'identity', 'funds', 'review'] as LinkFlowView['steps'], owners: null }
  const status = linkStatusView({
    organisation: ORG[pack],
    name: 'Demo Cedar Trading',
    sentAt: '2026-12-10T08:00:00.000Z',
    steps: ['consent', 'identity', 'owners', 'funds', 'review'],
    owners: [{ displayName: 'Demo Owner Rahma', forEntity: null, facts: { sent: false, consentGiven: true, identityStarted: true } }],
  })
  const list: Array<[string, ReactElement]> = []
  for (const role of ['customer', 'seller', 'owner'] as const) {
    for (const [kind, extra] of [['company', {}], ['person', person]] as const) {
      const v = view(pack, { role, ...extra })
      list.push([`welcome ${role} ${kind}`, <WelcomeScreen key="w" view={v} copy={copy} sector={sector} expires="12 December 2026, 10:00" onContinue={noop} />])
      list.push([`consent ${role} ${kind}`, <ConsentScreen key="c" view={v} copy={copy} sector={sector} busy={false} error={null} onAgree={noop} />])
      list.push([`funds ${role} ${kind}`, <FundsScreen key="f" view={v} copy={copy} onAdd={noop} onContinue={noop} />])
      list.push([`funds empty ${role} ${kind}`, <FundsScreen key="fe" view={{ ...v, funds: { sources: [] } }} copy={copy} onAdd={noop} onContinue={noop} />])
      list.push([`funds form ${role} ${kind}`, <FundsForm key="ff" view={v} copy={copy} uploadUrl="/l/DEMO-TOKEN/upload" busy={false} error={null} onSubmit={noop} />])
      for (const state of ['open', 'pending', 'retry', 'failed', 'passed'] as const) {
        list.push([`identity ${state} ${role} ${kind}`, <IdentityScreen key="i" view={{ ...v, identity: { state, simulated: true } }} copy={copy} hostedUrl={null} busy={null} error={null} onStart={noop} onCheck={noop} onContinue={noop} countries={[]} countriesSaved={false} onSaveCountries={noop} />])
      }
      list.push([`review ${role} ${kind}`, <ReviewScreen key="r" view={{ ...v, canSubmit: true, consent: { given: true }, identity: { state: 'passed', simulated: true } }} copy={copy} busy={false} error={null} onEdit={noop} onSend={noop} />])
      list.push([`done ${role} ${kind}`, <DoneScreen key="d" view={v} status={status} copy={copy} />])
    }
  }
  const company = view(pack)
  list.push(['owners', <OwnersScreen key="o" view={company} copy={copy} issued={{ 'DEMO-PARTY-2': { url: 'https://demo.identlayer.test/l/DEMO', emailed: true } }} onAdd={noop} onGroup={noop} onContinue={noop} />])
  list.push(['owners empty', <OwnersScreen key="oe" view={{ ...company, owners: { ...company.owners!, entities: [{ ...company.owners!.entities[0]!, owners: [], listedPercent: 0 }], needs: [{ kind: 'owners_missing', role: null, entityId: 'DEMO-PARTY-1', entityName: 'Demo Cedar Trading', unlistedPercent: null }] } }} copy={copy} issued={{}} onAdd={noop} onGroup={noop} onContinue={noop} />])
  list.push(['owner form', <OwnerForm key="of" copy={copy} target={{ parentPartyId: 'DEMO-PARTY-1', parentName: 'Demo Cedar Trading', official: false, trust: false }} countries={[]} busy={false} error={null} onSubmit={noop} />])
  list.push(['owner form official', <OwnerForm key="ofo" copy={copy} target={{ parentPartyId: 'DEMO-PARTY-1', parentName: 'Demo Cedar Trading', official: true, trust: false }} countries={[]} busy={false} error={null} onSubmit={noop} />])
  list.push(['status page', <StatusPanel key="s" status={status} copy={copy} />])
  /* A trust (trusts pass): its own words on every screen it draws differently, and someone named behind it. */
  const trustParty = { id: 'DEMO-PARTY-T', kind: 'legal_arrangement' as const, displayName: 'Demo Avon Family Trust', residenceCountry: null, nationalityCountry: null }
  const trustOwners: NonNullable<LinkFlowView['owners']> = {
    thresholdPercent: 25,
    managingOfficialAccepted: false,
    arrangement: { requiredRoles: ['trustee', 'settlor', 'beneficiary'], optionalRoles: ['protector'] },
    complete: false,
    entities: [
      {
        partyId: 'DEMO-PARTY-T',
        displayName: 'Demo Avon Family Trust',
        isCustomer: true,
        kind: 'legal_arrangement',
        beneficiaryClass: 'Demo grandchildren of the settlor',
        listedPercent: 0,
        owners: [{ partyId: 'DEMO-PARTY-T1', displayName: 'Demo Trustee Lindqvist', kind: 'individual', ownershipPercent: null, basis: 'shares', arrangementRole: 'trustee', progress: 'waiting' }],
      },
    ],
    needs: [{ kind: 'role_missing', role: 'settlor', entityId: 'DEMO-PARTY-T', entityName: 'Demo Avon Family Trust', unlistedPercent: null }],
    notes: [],
  }
  const trust = view(pack, { party: trustParty, owners: trustOwners })
  list.push(['welcome trust', <WelcomeScreen key="wt" view={trust} copy={copy} sector={sector} expires="12 December 2026, 10:00" onContinue={noop} />])
  list.push(['welcome trust party', <WelcomeScreen key="wtp" view={view(pack, { ...person, role: 'owner', namedInTrust: true, steps: ['consent', 'identity', 'review'] })} copy={copy} sector={sector} expires="12 December 2026, 10:00" onContinue={noop} />])
  list.push(['identity trust', <IdentityScreen key="it" view={trust} copy={copy} hostedUrl={null} busy={null} error={null} onStart={noop} onCheck={noop} onContinue={noop} countries={[]} countriesSaved={false} onSaveCountries={noop} />])
  list.push(['owners trust', <OwnersScreen key="ot" view={trust} copy={copy} issued={{}} onAdd={noop} onGroup={noop} onContinue={noop} />])
  list.push(['owners trust empty', <OwnersScreen key="ote" view={{ ...trust, owners: { ...trustOwners, entities: [{ ...trustOwners.entities[0]!, owners: [], beneficiaryClass: null }] } }} copy={copy} issued={{}} onAdd={noop} onGroup={noop} onContinue={noop} />])
  list.push(['owner form trust', <OwnerForm key="oft" copy={copy} target={{ parentPartyId: 'DEMO-PARTY-T', parentName: 'Demo Avon Family Trust', official: false, trust: true }} roles={['trustee', 'settlor', 'beneficiary', 'protector']} countries={[]} busy={false} error={null} onSubmit={noop} />])
  list.push(['group form', <GroupForm key="gf" copy={copy} target={{ partyId: 'DEMO-PARTY-T', name: 'Demo Avon Family Trust' }} busy={false} error={null} onSubmit={noop} />])
  list.push(['review trust', <ReviewScreen key="rt" view={{ ...trust, canSubmit: true, consent: { given: true }, identity: { state: 'passed', simulated: true } }} copy={copy} busy={false} error={null} onEdit={noop} onSend={noop} />])
  list.push(['done trust', <DoneScreen key="dt" view={trust} status={status} copy={copy} />])
  return list
}

/** The visible words of some markup, with the tags taken out. */
const words = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&#x27;|&#39;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ')

/** Every string in the copy tree, with its key, so a failure names the message. */
function strings(tree: unknown, at = ''): Array<[string, string]> {
  if (typeof tree === 'string') return [[at, tree]]
  if (typeof tree !== 'object' || tree === null) return []
  return Object.entries(tree).flatMap(([key, value]) => strings(value, at === '' ? key : `${at}.${key}`))
}

/** The words a closed link shows, with no organisation known: one page for every sector. */
const closedPage = [link.unavailable.title, link.unavailable.body, link.rateLimited.title, link.rateLimited.body, link.loading, link.meta.title].join(' ')

describe('the link flow in the sector of the organisation that sent it', () => {
  it('real estate keeps its own words, so the check below has something to find', () => {
    const copy = linkCopyFor('ae.real_estate', link)
    expect(JSON.stringify(copy)).toMatch(/your broker/)
    expect(JSON.stringify(copy)).toMatch(/property sale/)
    const all = screens('ae.real_estate', copy).map(([, node]) => words(renderToStaticMarkup(node))).join(' ')
    expect(all).toMatch(REAL_ESTATE_WORDS)
    expect(all).toContain('My finished file may be shared with the property developer')
  })

  for (const pack of OTHERS) {
    it(`${pack}: no screen shows a real estate word`, () => {
      const copy = linkCopyFor(pack, link)
      for (const [name, node] of screens(pack, copy)) {
        const text = words(renderToStaticMarkup(node)).replace(SOURCE_OPTION, '')
        for (const forbidden of forbiddenFor(pack)) expect(text, `${pack} ${name}: ${forbidden.exec(text)?.[0]}`).not.toMatch(forbidden)
        expect(text, `${pack} ${name}`).not.toMatch(/\{\w+\}/)
      }
      for (const forbidden of forbiddenFor(pack)) expect(closedPage).not.toMatch(forbidden)
    })

    it(`${pack}: the copy sent to the browser carries no real estate word and no other sector's words`, () => {
      const copy = linkCopyFor(pack, link)
      expect(copy).not.toHaveProperty('sectors')
      for (const [key, text] of strings(copy)) {
        if (key === 'funds.types.sale_of_property') continue
        for (const forbidden of forbiddenFor(pack)) expect(text, `${pack} ${key}`).not.toMatch(forbidden)
      }
      const serialised = JSON.stringify(copy)
      for (const other of OTHERS.filter((item) => item !== pack)) {
        expect(serialised, other).not.toContain(link.sectors[LINK_SECTOR_KEY[other]!].welcome.why)
      }
    })

    it(`${pack}: the steps card takes the pack's colour, and the developer share choice is not offered`, () => {
      const copy = linkCopyFor(pack, link)
      const colour = getSectorPack(pack).colourToken
      const html = renderToStaticMarkup(<WelcomeScreen view={view(pack)} copy={copy} sector={sectorOf(pack)} expires="12 December 2026" onContinue={noop} />)
      expect(html).toContain(`bg-${colour}-100`)
      expect(html).not.toContain('bg-lagoon-100')
      const consent = renderToStaticMarkup(<ConsentScreen view={view(pack)} copy={copy} sector={sectorOf(pack)} busy={false} error={null} onAgree={noop} />)
      expect((consent.match(/role="checkbox"/g) ?? []).length).toBe(1)
      expect(consent).toContain(`data-version="${LINK_CONSENT_VERSIONS[pack]}"`)
    })
  }

  it("each sector's words rest on what its pack cites: identity and owners as law, money as guidance, the dealer amount from the pack", () => {
    const dpms = linkCopyFor('ae.dpms', link)
    const amount = dealerScopeAmount()
    expect(amount).toBe(`AED ${getSectorPack('ae.dpms').scope[0]!.thresholdAed!.toLocaleString('en-US')}`)
    expect(dpms.welcome.why).toContain(`of ${amount} or more`)
    for (const pack of OTHERS) {
      const copy = linkCopyFor(pack, link)
      const p = getSectorPack(pack)
      /* "UAE law requires" only where the pack cites a law or the regulations for that check. */
      const identity = p.requiredChecks.individual.find((check) => check.spec.kind === 'identity_verification')!
      const owners = p.requiredChecks.company.find((check) => check.spec.kind === 'beneficial_ownership')!
      const funds = p.requiredChecks.individual.find((check) => check.spec.kind === 'source_of_funds')!
      expect(['law', 'executive_regulations'].includes(instrumentOf(identity.source)), `${pack} identity`).toBe(true)
      expect(instrumentOf(p.scope[0]!.source), `${pack} scope`).toBe('executive_regulations')
      expect(instrumentOf(owners.source), `${pack} owners`).toBe('executive_regulations')
      expect(copy.welcome.why).toMatch(/^UAE law requires/)
      expect(copy.owners.why).toMatch(/UAE law requires/)
      /* The money rule is guidance in all three packs: the words say guidance, never law. */
      expect(instrumentOf(funds.source), `${pack} funds`).toBe('guidance')
      expect(copy.funds.why).not.toMatch(/law/i)
    }
  })

  it("pins each sector's consent words to its version: change one and the other must change", () => {
    const pins: Record<string, string> = {}
    for (const pack of PACKS) {
      const { version, what, why, who, keep, agree, share } = linkCopyFor(pack, link).consent
      expect(version, pack).toBe(LINK_CONSENT_VERSIONS[pack])
      pins[pack] = sha256Hex([what, why, who, keep, agree, share].join('\n'))
    }
    expect(pins['ae.real_estate']).toBe('fe0535cb806a0790a6f61ec0df105951ac074b0086ac87e57068475e0a72bb46')
    expect(pins).toMatchInlineSnapshot(`
      {
        "ae.auditors": "7e68fab9fd6eb44c6cac80b53ac49dd4f6feff4cf2ca13d4ce1a91fbf6366074",
        "ae.csp": "64518951d327d7518301cf6931216de0f86e52f140cf20340e11b90fe4108bce",
        "ae.dpms": "0c12595de89a5fc3569365c2f7c8a0ce6dccfc1b80889896f325a8586110ed22",
        "ae.real_estate": "fe0535cb806a0790a6f61ec0df105951ac074b0086ac87e57068475e0a72bb46",
      }
    `)
  })

  it('every key a sector lays over the base exists in the base, so no sector word is left unread', () => {
    const base = strings(linkCopyFor('ae.real_estate', link)).map(([key]) => key)
    for (const pack of OTHERS) {
      for (const [key] of strings(link.sectors[LINK_SECTOR_KEY[pack]!])) expect(base, `${pack} ${key}`).toContain(key)
    }
  })

  it(`no link screen nests cards more than one level deep (brief 6.6), in any sector`, () => {
    for (const pack of PACKS) {
      for (const [name, node] of screens(pack, linkCopyFor(pack, link))) expect(maxCardDepth(renderToStaticMarkup(node)), `${pack} ${name}`).toBeLessThanOrEqual(MAX_CARD_DEPTH)
    }
  })
})

describe('a trust reads "trust", never "company" (trusts pass, 11 December 2026)', () => {
  const TRUST_SCREENS = ['welcome trust', 'welcome trust party', 'identity trust', 'owners trust', 'owners trust empty', 'review trust', 'done trust']
  for (const pack of PACKS) {
    it(`${pack}: every screen a trust's holder or someone named behind it sees says trust`, () => {
      const copy = linkCopyFor(pack, link)
      const drawn = new Map(screens(pack, copy).map(([name, node]) => [name, words(renderToStaticMarkup(node))]))
      for (const name of TRUST_SCREENS) {
        /* The organisation's name, and a corporate service provider's own description of what it does ("forming a company"), are not about the trust. */
        const text = drawn.get(name)?.split(ORG[pack]).join('').split(fill(copy.welcome.why, { organisation: '' })).join('')
        expect(text, name).toBeDefined()
        /* The done screen names nobody's kind: it must only not say company. */
        if (name !== 'done trust') expect(text, `${pack} ${name}`).toMatch(/\btrust\b/i)
        expect(text, `${pack} ${name}: ${/\bcompan(y|y's|ies)\b/i.exec(text ?? '')?.[0]}`).not.toMatch(/\bcompan(y|y's|ies)\b/i)
        expect(text, `${pack} ${name}`).not.toMatch(/\{\w+\}/)
      }
      /* The owners screen names roles and the group of beneficiaries, never a share. */
      expect(drawn.get('owners trust')).toContain('Trustee, Person')
      expect(drawn.get('owners trust')).toContain('Demo grandchildren of the settlor')
      expect(drawn.get('owners trust')).toContain('Add the settlor of Demo Avon Family Trust.')
      expect(drawn.get('owners trust empty')).toContain('Describe the beneficiaries as a group')
      /* A trust may have a company as trustee: the form asks, and offers the roles from the pack. */
      expect(drawn.get('owner form trust')).toContain('Who are they in the trust?')
      expect(drawn.get('owner form trust')).not.toContain('Share they own')
      expect(drawn.get('done trust')).toContain('Each person you listed needs to finish their own link.')
    })
  }
})
