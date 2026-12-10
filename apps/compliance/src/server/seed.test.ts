import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { dubaiDate } from '@identlayer/core'
import { describe, expect, it } from 'vitest'
import { E2E_SEED_CLOCK } from '../../playwright.config'
import { seededHarness, TEST_CLOCK } from '../test/harness'
import { DEMO_ORGS, DEMO_PEOPLE, PERSONAS } from './personas'
import { defaultSeedClock } from './seed'
import { queueForOfficer } from './usecases'

function tempFile(): string {
  return path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'identlayer-seed-')), 'local.json')
}

describe('demo seed', () => {
  it('is deterministic: the same seed clock gives the same file, byte for byte', async () => {
    const first = tempFile()
    const second = tempFile()
    const a = await seededHarness({ path: first })
    const b = await seededHarness({ path: second })
    expect(fs.readFileSync(first, 'utf8')).toBe(fs.readFileSync(second, 'utf8'))
    expect(a.seed).toEqual(b.seed)
    expect(a.seed.clock).toBe(TEST_CLOCK.toISOString())
  }, 120_000)

  it('gives different dates for a different clock and the same shape', async () => {
    const a = await seededHarness()
    const b = await seededHarness({ clock: new Date('2027-03-01T06:00:00.000Z') })
    expect(Object.keys(a.seed.deals)).toEqual(Object.keys(b.seed.deals))
    const dealA = await a.host.store.deals.get(DEMO_ORGS.realty.id, a.seed.deals.marinaGate)
    const dealB = await b.host.store.deals.get(DEMO_ORGS.realty.id, b.seed.deals.marinaGate)
    expect(dealA?.createdAt).not.toBe(dealB?.createdAt)
    expect(dealA?.unit).toBe(dealB?.unit)
  })

  it('uses ten in the morning in Dubai, on the Dubai business date, as the default clock', () => {
    expect(defaultSeedClock(new Date('2026-12-09T15:30:00.000Z')).toISOString()).toBe('2026-12-09T06:00:00.000Z')
    /* 21:30 UTC on 9 December is 01:30 on 10 December in Dubai: the seed's day is the 10th, as the app's today(ctx). */
    expect(defaultSeedClock(new Date('2026-12-09T21:30:00.000Z')).toISOString()).toBe('2026-12-10T06:00:00.000Z')
    expect(dubaiDate(defaultSeedClock(new Date('2026-12-09T21:30:00.000Z')))).toBe(dubaiDate(new Date('2026-12-09T21:30:00.000Z')))
    /* 20:00 UTC is midnight in Dubai, the first moment of the next business day. */
    expect(defaultSeedClock(new Date('2026-12-09T19:59:59.999Z')).toISOString()).toBe('2026-12-09T06:00:00.000Z')
    expect(defaultSeedClock(new Date('2026-12-09T20:00:00.000Z')).toISOString()).toBe('2026-12-10T06:00:00.000Z')
    /* Every half hour over two days: the seed's Dubai date is always the real Dubai date. */
    for (let at = Date.parse('2026-12-31T00:00:00.000Z'); at < Date.parse('2027-01-02T00:00:00.000Z'); at += 30 * 60 * 1000) {
      expect(dubaiDate(defaultSeedClock(new Date(at)))).toBe(dubaiDate(new Date(at)))
    }
  })

  it('pins the e2e seed clock to ten in the morning in Dubai on 9 December 2026', () => {
    expect(dubaiDate(new Date(E2E_SEED_CLOCK))).toBe('2026-12-09')
    expect(E2E_SEED_CLOCK).toBe(defaultSeedClock(new Date(E2E_SEED_CLOCK)).toISOString())
  })

  it('is fake: every name contains "Demo" and every reference number starts with DEMO-', async () => {
    const { host } = await seededHarness()
    for (const person of DEMO_PEOPLE) expect(person.displayName).toContain('Demo')
    for (const org of await host.store.organisations.list()) {
      expect(org.name).toContain('Demo')
      for (const reference of [org.tradeLicenceNumber, org.goamlOrgReference]) if (reference !== null) expect(reference).toMatch(/^DEMO-/)
      for (const party of await host.store.parties.list(org.id)) {
        expect(party.displayName).toContain('Demo')
        if (party.sumsubApplicantId !== null) expect(party.sumsubApplicantId).toMatch(/^DEMO-/)
      }
      for (const deal of await host.store.deals.list(org.id)) expect(deal.permitOrTitleReference).toMatch(/^DEMO-/)
      for (const verification of await host.store.verifications.list(org.id)) expect(verification.providerReference).toMatch(/^DEMO-/)
      for (const approval of await host.store.officerApprovals.list(org.id)) expect(approval.moetApprovalReference).toMatch(/^DEMO-/)
    }
  })

  it('builds the deals in the wireframes', async () => {
    const { host, seed } = await seededHarness()
    const realty = DEMO_ORGS.realty.id
    const marina = await host.store.deals.get(realty, seed.deals.marinaGate)
    expect(marina).toMatchObject({ community: 'Marina Gate 2', unit: '1804', type: 'sale', priceAed: 3_450_000, status: 'open' })
    const holdings = await host.store.parties.get(realty, seed.parties.demoHoldings)
    expect(holdings).toMatchObject({ displayName: 'Demo Holdings Ltd', kind: 'company' })
    expect(await host.store.partyLinks.list(realty, { parentPartyId: seed.parties.demoHoldings })).toHaveLength(2)

    const creek = await host.store.deals.get(realty, seed.deals.creekVista)
    expect(creek).toMatchObject({ community: 'Creek Vista', unit: '702' })
    const cash = (await host.store.payments.list(realty, { dealId: seed.deals.creekVista })).filter((payment) => payment.method === 'cash')
    expect(cash.map((payment) => payment.amountAed)).toEqual([60_000])

    expect(await host.store.deals.get(realty, seed.deals.palmCourt)).toMatchObject({ community: 'Palm Court', unit: '310' })
    expect(await host.store.deals.get(realty, seed.deals.harbourRow)).toMatchObject({ community: 'Harbour Row', unit: '12' })
    expect(await host.store.deals.get(realty, seed.deals.cleared)).toMatchObject({ status: 'cleared' })
    expect(await host.store.deals.get(realty, seed.deals.declined)).toMatchObject({ status: 'declined' })
    const failed = await host.store.verifications.list(realty, { partyId: seed.parties.harbourRowBuyer })
    expect(failed.map((row) => row.reviewAnswer)).toEqual(['RED'])
  })

  it('has a membership in the store for every persona', async () => {
    const { host } = await seededHarness()
    for (const persona of PERSONAS) {
      const rows = await host.store.memberships.list(persona.orgId, { userId: persona.userId })
      expect(rows.map((row) => row.role), persona.id).toEqual([persona.role])
    }
    expect(PERSONAS.find((persona) => persona.id === 'officer')?.displayName).toBe('Sara Demo')
  })

  it('leaves an event for every deal, party, payment, link and decision, and every chain verifies', async () => {
    const h = await seededHarness()
    for (const org of await h.host.store.organisations.list()) {
      expect((await h.host.store.events.verify(org.id)).ok, org.name).toBe(true)
    }
    const realty = DEMO_ORGS.realty.id
    const events = await h.host.store.events.list(h.as('officer').caller as never, realty)
    const about = (subjectId: string, kind: string) => events.some((event) => event.subjectId === subjectId && event.kind === kind)
    for (const deal of await h.host.store.deals.list(realty)) expect(about(deal.id, 'deal.created'), deal.id).toBe(true)
    for (const party of await h.host.store.parties.list(realty)) {
      expect(events.some((event) => event.kind === 'party.added' && event.subjectId === party.id) || events.some((event) => event.kind === 'owner.added'), party.id).toBe(true)
    }
    for (const payment of await h.host.store.payments.list(realty)) expect(about(payment.id, 'payment.recorded')).toBe(true)
    for (const decision of await h.host.store.decisions.list(realty)) expect(about(decision.subjectId, 'decision.recorded')).toBe(true)
    expect(events.filter((event) => event.kind === 'link.issued').length).toBe((await h.host.store.links.list(realty)).length)
    expect(events.filter((event) => event.kind === 'report.draft_created').length).toBeGreaterThanOrEqual(3)
    /* Times never run backwards along the chain. */
    const times = events.map((event) => event.at)
    expect([...times].sort()).toEqual(times)
  })

  it('gives the officer a queue with one of everything', async () => {
    const h = await seededHarness()
    const kinds = (await queueForOfficer(h.as('officer'))).map((item) => item.kind)
    expect(new Set(kinds)).toEqual(new Set(['report', 'match_review', 'decision_needed', 'identity_failed']))
  })
})
