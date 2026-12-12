/**
 * Adds what e2e/sector-time.spec.ts needs to a freshly seeded local store
 * (payloads pass, 11 December 2026): one overseas individual, with an open
 * link that has not been opened, for each sector other than real estate:
 *
 *  - a dealer's customer on a new Demo Gold and Gems sale;
 *  - a corporate services client on a new Demo Corporate Services engagement;
 *  - an accounting client on a new Demo Audit and Accounting engagement.
 *
 * Each lives in the United Kingdom and is a national of India, like the
 * buyer of scripts/buyer-time-fixtures.ts.
 *
 * Sector link timing (11 December 2026): also one overseas company in each of
 * the three, registered and based in the United Kingdom like the company of
 * scripts/buyer-time-fixtures.ts, with an open link. The spec walks each with
 * two owners, and each owner's own link is made by that walk, as a company
 * makes it, not here. And one overseas trust in each, a legal arrangement set
 * up and run in the United Kingdom, walked the same way as a company. Goes through the use-cases as each
 * organisation's own staff, as scripts/sector-link-fixtures.ts does, and
 * writes `sector-time-fixtures.json` to the data directory. Local mode only.
 * Everything it creates is fake. Kept out of the seed so the demo's counts do
 * not move.
 */
import fs from 'node:fs'
import path from 'node:path'
import { getSectorPack } from '@identlayer/core'
import { buildUserCtx } from '../src/server/ctx-factory'
import { baseUrl, dataDir, dataMode } from '../src/server/env'
import { createLocalGateways } from '../src/server/gateways'
import { localStorePath } from '../src/server/local-data'
import { createLocalHost } from '../src/server/local-host'
import { DEMO_ORGS, PERSONAS, type PersonaId } from '../src/server/personas'
import { createSystemPort } from '../src/server/system'
import { addOwner, issuePartyLink, openEngagement, recordDealerSale, type Ctx } from '../src/server/usecases'

type Party = { partyId: string; name: string; token: string; organisation: string }
export interface SectorTimeFixtures {
  dealer: Party
  csp: Party
  auditors: Party
  /** One overseas company per sector (sector link timing, 11 December 2026). */
  companies: Record<'dealer' | 'csp' | 'auditors', Party>
  /** One overseas trust per sector, a legal arrangement (sector link timing, 11 December 2026). */
  trusts: Record<'dealer' | 'csp' | 'auditors', Party>
  /**
   * Leftovers pass (11 December 2026): per sector, a company recorded as an owner (60 per cent) and a trust recorded
   * as an owner (40 per cent) of a company customer of its own, each given a link of its own by the staff member
   * (issuePartyLink takes any party), as buyer-time-fixtures.ts does in real estate.
   */
  ownerCompanies: Record<'dealer' | 'csp' | 'auditors', Party>
  ownerTrusts: Record<'dealer' | 'csp' | 'auditors', Party>
}

const OVERSEAS = { residenceCountry: 'GB', nationalityCountry: 'IN' } as const
const OVERSEAS_COMPANY = { residenceCountry: 'GB', nationalityCountry: 'GB' } as const

async function main(): Promise<void> {
  if (dataMode() !== 'local') throw new Error('The sector time fixtures only exist in local mode.')
  const dir = dataDir()
  const host = await createLocalHost({ path: localStorePath(dir) })
  if ((await host.store.organisations.list()).length === 0) throw new Error('Seed the store first (seed:reset).')
  const gateways = createLocalGateways(dir)
  const system = createSystemPort(host.store)
  const now = new Date()
  const as = (id: PersonaId): Ctx => {
    const persona = PERSONAS.find((item) => item.id === id)
    if (persona === undefined) throw new Error(`No persona ${id}`)
    return buildUserCtx({ store: host.store, gateways, baseUrl: baseUrl(), now, system }, { userId: persona.userId, orgId: persona.orgId, role: persona.role, orgType: 'brokerage' })
  }

  const name = 'Demo Customer Mehta'
  const recorded = await recordDealerSale(as('dealer-sales'), {
    newCustomer: { kind: 'individual', displayName: name, ...OVERSEAS },
    goods: 'Demo gold bar, 100 grams',
    amountAed: 32_000,
    method: 'bank_transfer',
  })
  const dealerLink = await issuePartyLink(as('dealer-sales'), { partyId: recorded.customerId, dealId: recorded.saleId })

  const companyName = 'Demo Gold Trading Limited'
  const companySale = await recordDealerSale(as('dealer-sales'), {
    newCustomer: { kind: 'company', displayName: companyName, ...OVERSEAS_COMPANY },
    goods: 'Demo gold bars, 1 kilogram',
    amountAed: 320_000,
    method: 'bank_transfer',
  })
  const companyLink = await issuePartyLink(as('dealer-sales'), { partyId: companySale.customerId, dealId: companySale.saleId })
  const trustName = 'Demo Wye Family Trust'
  const trustSale = await recordDealerSale(as('dealer-sales'), {
    newCustomer: { kind: 'legal_arrangement', displayName: trustName, ...OVERSEAS_COMPANY },
    goods: 'Demo diamond, 2 carats',
    amountAed: 120_000,
    method: 'bank_transfer',
  })
  const trustLink = await issuePartyLink(as('dealer-sales'), { partyId: trustSale.customerId, dealId: trustSale.saleId })

  const engagement = async (staff: 'csp-staff' | 'auditors-staff', pack: 'ae.csp' | 'ae.auditors', title: string, client: string, organisation: string, kind: 'individual' | 'company' | 'legal_arrangement' = 'individual'): Promise<Party> => {
    const serviceId = getSectorPack(pack).scope[0]?.activities[0]?.id
    if (serviceId === undefined) throw new Error(`No covered service in ${pack}`)
    const opened = await openEngagement(as(staff), { serviceId, title, client: { kind, displayName: client, ...(kind === 'individual' ? OVERSEAS : OVERSEAS_COMPANY) } })
    const link = await issuePartyLink(as(staff), { partyId: opened.clientPartyId, dealId: opened.engagementId })
    return { partyId: opened.clientPartyId, name: client, token: link.token, organisation }
  }

  /* Leftovers pass: a company customer of its own per sector, whose owners are a company and a trust, each with its own link. */
  const ownerEntities = async (staff: PersonaId, parentPartyId: string, dealId: string, organisation: string, names: { company: string; trust: string }): Promise<{ company: Party; trust: Party }> => {
    const { owner: company } = await addOwner(as(staff), { parentPartyId, kind: 'company', displayName: names.company, ownershipPercent: 60, controlBasis: 'shares', residenceCountry: 'GB' })
    const companyLink = await issuePartyLink(as(staff), { partyId: company.id, dealId })
    const { owner: trust } = await addOwner(as(staff), { parentPartyId, kind: 'legal_arrangement', displayName: names.trust, ownershipPercent: 40, controlBasis: 'shares' })
    const trustLink = await issuePartyLink(as(staff), { partyId: trust.id, dealId })
    return { company: { partyId: company.id, name: names.company, token: companyLink.token, organisation }, trust: { partyId: trust.id, name: names.trust, token: trustLink.token, organisation } }
  }
  const parentSale = await recordDealerSale(as('dealer-sales'), {
    newCustomer: { kind: 'company', displayName: 'Demo Gold Parent Holdings Limited', ...OVERSEAS_COMPANY },
    goods: 'Demo silver bars, 5 kilograms',
    amountAed: 60_000,
    method: 'bank_transfer',
  })
  const dealerOwners = await ownerEntities('dealer-sales', parentSale.customerId, parentSale.saleId, DEMO_ORGS.dealer.name, { company: 'Demo Wear Investments Limited', trust: 'Demo Usk Family Trust' })
  const parentEngagement = async (staff: 'csp-staff' | 'auditors-staff', pack: 'ae.csp' | 'ae.auditors', title: string, client: string) => {
    const serviceId = getSectorPack(pack).scope[0]?.activities[0]?.id
    if (serviceId === undefined) throw new Error(`No covered service in ${pack}`)
    return openEngagement(as(staff), { serviceId, title, client: { kind: 'company', displayName: client, ...OVERSEAS_COMPANY } })
  }
  const cspParent = await parentEngagement('csp-staff', 'ae.csp', 'Demo nominee services', 'Demo Exe Parent Holdings Limited')
  const cspOwners = await ownerEntities('csp-staff', cspParent.clientPartyId, cspParent.engagementId, DEMO_ORGS.csp.name, { company: 'Demo Dart Investments Limited', trust: 'Demo Taw Family Trust' })
  const auditorsParent = await parentEngagement('auditors-staff', 'ae.auditors', 'Demo group accounts', 'Demo Ouse Parent Holdings Limited')
  const auditorsOwners = await ownerEntities('auditors-staff', auditorsParent.clientPartyId, auditorsParent.engagementId, DEMO_ORGS.auditors.name, { company: 'Demo Tees Investments Limited', trust: 'Demo Wharfe Family Trust' })

  const fixtures: SectorTimeFixtures = {
    dealer: { partyId: recorded.customerId, name, token: dealerLink.token, organisation: DEMO_ORGS.dealer.name },
    csp: await engagement('csp-staff', 'ae.csp', 'Demo company formation', 'Demo Client Rao', DEMO_ORGS.csp.name),
    auditors: await engagement('auditors-staff', 'ae.auditors', 'Demo funds management', 'Demo Client Iyer', DEMO_ORGS.auditors.name),
    companies: {
      dealer: { partyId: companySale.customerId, name: companyName, token: companyLink.token, organisation: DEMO_ORGS.dealer.name },
      csp: await engagement('csp-staff', 'ae.csp', 'Demo registered address', 'Demo Severn Holdings Limited', DEMO_ORGS.csp.name, 'company'),
      auditors: await engagement('auditors-staff', 'ae.auditors', 'Demo accounts management', 'Demo Mersey Trading Limited', DEMO_ORGS.auditors.name, 'company'),
    },
    trusts: {
      dealer: { partyId: trustSale.customerId, name: trustName, token: trustLink.token, organisation: DEMO_ORGS.dealer.name },
      csp: await engagement('csp-staff', 'ae.csp', 'Demo trust administration', 'Demo Tamar Family Trust', DEMO_ORGS.csp.name, 'legal_arrangement'),
      auditors: await engagement('auditors-staff', 'ae.auditors', 'Demo trust accounts', 'Demo Trent Family Trust', DEMO_ORGS.auditors.name, 'legal_arrangement'),
    },
    ownerCompanies: { dealer: dealerOwners.company, csp: cspOwners.company, auditors: auditorsOwners.company },
    ownerTrusts: { dealer: dealerOwners.trust, csp: cspOwners.trust, auditors: auditorsOwners.trust },
  }
  fs.writeFileSync(path.join(dir, 'sector-time-fixtures.json'), JSON.stringify(fixtures, null, 2), 'utf8')
  console.log('Sector time fixtures written')
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
