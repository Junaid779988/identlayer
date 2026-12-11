/**
 * Trusts on every surface (11 December 2026): the console's and the desk's
 * form for a group of beneficiaries, officer-only and with its event; the
 * losing side of a race on the class told so in plain words; the class and
 * the role words on the dealer officer's customer file and the provider
 * officer's file; the provider engagement page's trust roles; and the buyer
 * file's owners line named for the buyer's kind.
 */
import { describe, expect, it } from 'vitest'
import { type Store } from '@identlayer/core'
import { seededHarness, type Harness } from '../../test/harness'
import { DEMO_ORGS } from '../personas'
import { createSystemPort } from '../system'
import { buyerFileCheckLabel } from '../../components/files/check-label'
import {
  addEngagementOwner,
  addOwner,
  addParty,
  buyerFilePdfForOfficer,
  createDeal,
  dealerCustomerForOfficer,
  deskRecordBeneficiaryClass,
  engagementForOfficer,
  issueBuyerFile,
  openEngagement,
  partyForOfficer,
  recordBeneficiaryClass,
  recordBeneficiaryClassAsOfficer,
  recordDealerSale,
  UseCaseError,
  type Ctx,
} from './index'

const REALTY = DEMO_ORGS.realty.id
const ESTATES = DEMO_ORGS.estates.id
const DESK = DEMO_ORGS.desk.id

async function code(promise: Promise<unknown>): Promise<string> {
  try {
    await promise
  } catch (error) {
    if (error instanceof UseCaseError) return error.code
    return (error as Error).name
  }
  return 'no error'
}

async function eventsOf(h: Harness, orgId: string, subjectId: string) {
  const officer = h.as(orgId === REALTY ? 'officer' : 'managed-officer', orgId)
  return officer.store.events.list(officer.caller as never, orgId, { subjectId })
}

async function trustOnDeal(h: Harness) {
  const agent = h.as('agent')
  const { deal } = await createDeal(agent, { type: 'sale', emirate: 'Dubai', community: 'Demo Trust Court', unit: '41', tenure: 'freehold', priceAed: 2_400_000 })
  const { party } = await addParty(agent, { dealId: deal.id, side: 'buyer', kind: 'legal_arrangement', displayName: 'Demo Avon Family Trust', residenceCountry: 'GB', nationalityCountry: 'GB' })
  return { deal, trust: party }
}

describe('the console form for a group of beneficiaries', () => {
  it('is officer-only, writes the class with its event once, and the party page then shows it', async () => {
    const h = await seededHarness()
    const { trust } = await trustOnDeal(h)
    const input = { partyId: trust.id, beneficiaryClass: 'Demo grandchildren of the settlor' }
    expect(await code(recordBeneficiaryClassAsOfficer(h.as('agent'), input))).toBe('not_permitted')
    expect(await code(recordBeneficiaryClassAsOfficer(h.as('owner'), input))).toBe('not_permitted')
    expect((await h.host.store.parties.get(REALTY, trust.id))?.beneficiaryClass ?? null).toBeNull()

    await recordBeneficiaryClassAsOfficer(h.as('officer'), input)
    const events = (await eventsOf(h, REALTY, trust.id)).filter((event) => event.kind === 'arrangement.beneficiary_class_recorded')
    expect(events).toHaveLength(1)
    expect(events[0]).toMatchObject({ actor: 'user-demo-officer', summary: 'Class of beneficiaries recorded' })
    expect((await partyForOfficer(h.as('officer'), { partyId: trust.id })).ownership?.beneficiaryClass).toBe('Demo grandchildren of the settlor')

    expect(await code(recordBeneficiaryClassAsOfficer(h.as('officer'), { ...input, beneficiaryClass: 'Demo anyone else' }))).toBe('conflict')
    expect((await eventsOf(h, REALTY, trust.id)).filter((event) => event.kind === 'arrangement.beneficiary_class_recorded')).toHaveLength(1)
  })

  it('tells the losing side of a race that the class is already recorded, and writes no second event', async () => {
    const h = await seededHarness()
    const { trust } = await trustOnDeal(h)
    await recordBeneficiaryClass(h.as('officer'), { partyId: trust.id, beneficiaryClass: 'Demo grandchildren of the settlor' })
    /* The losing send read the trust before the winner wrote: its read shows no class, and the store refuses its write. */
    const stale: Store = {
      ...h.host.store,
      parties: {
        ...h.host.store.parties,
        async get(orgId, id) {
          const row = await h.host.store.parties.get(orgId, id)
          return row === null ? null : { ...row, beneficiaryClass: null }
        },
      },
    }
    const loser: Ctx = { ...h.as('officer'), system: createSystemPort(stale) }
    const refused = await recordBeneficiaryClass(loser, { partyId: trust.id, beneficiaryClass: 'Demo grandchildren of the settlor' }).then(
      () => null,
      (error: unknown) => error,
    )
    expect(refused).toBeInstanceOf(UseCaseError)
    expect(refused).toMatchObject({ code: 'conflict', message: 'The class of beneficiaries is already recorded' })
    expect((await eventsOf(h, REALTY, trust.id)).filter((event) => event.kind === 'arrangement.beneficiary_class_recorded')).toHaveLength(1)
  })

  it('is open to the client\'s named desk officer, on the client\'s record and the desk\'s', async () => {
    const h = await seededHarness()
    const trust = await h.host.store.parties.insert(ESTATES, { kind: 'legal_arrangement', displayName: 'Demo Wye Family Trust', residenceCountry: 'GB', nationalityCountry: 'GB', sumsubApplicantId: null, riskRating: null, status: 'invited' })
    const ctx = h.as('managed-officer', ESTATES)
    await deskRecordBeneficiaryClass(ctx, { partyId: trust.id, beneficiaryClass: 'Demo children of the settlor' })
    expect((await h.host.store.parties.get(ESTATES, trust.id))?.beneficiaryClass).toBe('Demo children of the settlor')
    expect((await eventsOf(h, ESTATES, trust.id)).map((event) => event.kind)).toContain('arrangement.beneficiary_class_recorded')
    const desk = await h.as('managed-officer').store.events.list(h.as('managed-officer').caller as never, DESK, { subjectId: ESTATES })
    expect(desk.map((event) => event.kind)).toContain('desk.beneficiary_class_recorded')
  })
})

describe('the dealer officer\'s customer file', () => {
  it('names each role in words and shows the class of beneficiaries', async () => {
    const h = await seededHarness()
    const made = await recordDealerSale(h.as('dealer-sales'), {
      newCustomer: { kind: 'legal_arrangement', displayName: 'Demo Tamar Family Trust', residenceCountry: 'AE', nationalityCountry: 'AE' },
      goods: 'Gold bar, 100 grams',
      reference: null,
      amountAed: 60_000,
      method: 'bank_transfer',
    })
    const officer = h.as('dealer-officer')
    await addOwner(officer, { parentPartyId: made.customerId, dealId: made.saleId, kind: 'individual', displayName: 'Demo Trustee Lindqvist', role: 'trustee' })
    await recordBeneficiaryClassAsOfficer(officer, { partyId: made.customerId, beneficiaryClass: 'Demo nieces and nephews of the settlor' })
    const view = await dealerCustomerForOfficer(officer, { customerId: made.customerId })
    expect(view.beneficiaryClass).toBe('Demo nieces and nephews of the settlor')
    expect(view.owners.map((owner) => [owner.name, owner.role, owner.percent])).toEqual([['Demo Trustee Lindqvist', 'trustee', null]])
    /* The engine still asks for the settlor of the trust; the beneficiaries are met by the group. */
    const texts = view.missing.map((item) => item.text)
    expect(texts).toContain('Record the settlor of Demo Tamar Family Trust.')
    expect(texts.some((text) => text.startsWith('Record the beneficiaries'))).toBe(false)
  })
})

describe('the provider\'s engagement', () => {
  it('takes the trust roles on the engagement page and shows the class on the officer\'s file', async () => {
    const h = await seededHarness()
    const opened = await openEngagement(h.as('csp-staff'), {
      serviceId: 'trustee',
      title: 'Demo trust engagement',
      reference: 'DEMO-ENG-9101',
      client: { kind: 'legal_arrangement', displayName: 'Demo Trent Family Trust', residenceCountry: 'AE', nationalityCountry: 'AE' },
    })
    for (const [role, name] of [['trustee', 'Demo Trustee Okafor'], ['settlor', 'Demo Settlor Haas']] as const) {
      await addEngagementOwner(h.as('csp-staff'), { engagementId: opened.engagementId, parentPartyId: opened.clientPartyId, kind: 'individual', displayName: name, role, ownershipPercent: null })
    }
    const company = await addEngagementOwner(h.as('csp-staff'), { engagementId: opened.engagementId, parentPartyId: opened.clientPartyId, kind: 'company', displayName: 'Demo Trustee Services Limited', role: 'protector', ownershipPercent: null })
    /* A trust role beneath a company is refused, as the page's hint says. */
    expect(await code(addEngagementOwner(h.as('csp-staff'), { engagementId: opened.engagementId, parentPartyId: company.ownerPartyId, kind: 'individual', displayName: 'Demo Settlor Planted', role: 'settlor', ownershipPercent: null }))).toBe('invalid_input')
    await recordBeneficiaryClassAsOfficer(h.as('csp-officer'), { partyId: opened.clientPartyId, beneficiaryClass: 'Demo grandchildren of the settlor' })
    const view = await engagementForOfficer(h.as('csp-officer'), { engagementId: opened.engagementId })
    const client = view.parties.find((party) => party.partyId === opened.clientPartyId)
    expect(client?.beneficiaryClass).toBe('Demo grandchildren of the settlor')
    expect(view.parties.filter((party) => party.partyId !== opened.clientPartyId).map((party) => [party.role, party.beneficiaryClass])).toEqual([
      ['trustee', null],
      ['settlor', null],
      ['protector', null],
    ])
  })
})

describe('the buyer file\'s owners line', () => {
  it('is named for the buyer\'s kind', () => {
    expect(buyerFileCheckLabel('owners', 'company')).toBe('Owners behind the company')
    expect(buyerFileCheckLabel('owners', 'legal_arrangement')).toBe('People behind the trust')
    expect(buyerFileCheckLabel('owners', 'individual')).toBe('Owners')
    expect(buyerFileCheckLabel('owners', null)).toBe('Owners')
    expect(buyerFileCheckLabel('identity', 'legal_arrangement')).toBe('Identity')
  })

  it('says "People behind the trust" in a trust buyer\'s PDF, never "Owners behind the company"', async () => {
    const h = await seededHarness()
    const { deal, trust } = await trustOnDeal(h)
    /* The engine would want every check done first; this test is about the file's words, so the decision goes straight into the store, as the officer. */
    await h.host.store.decisions.append(h.as('officer').caller as never, REALTY, { subjectType: 'party', subjectId: trust.id, decision: 'proceed', reason: 'Demo reason for a test.' })
    const issued = await issueBuyerFile(h.as('officer'), { dealId: deal.id, partyId: trust.id })
    const text = String.fromCharCode(...(await buyerFilePdfForOfficer(h.as('officer'), { fileId: issued.file.id })).bytes)
    expect(text).toContain('People behind the trust')
    expect(text).not.toContain('Owners behind the company')
  })
})
