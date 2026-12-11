import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { PLANS } from '../../config/plans'
import { dataMode } from '../env'
import { createBillingGateway } from './billing'
import { createOutboxEmailGateway, createResendEmailGateway } from './email'
import { createMemoryOutcomes, createSimulatorIdentityGateway, SIMULATED_LABEL, simulatedReference } from './identity-simulator'
import { createSumsubIdentityGateway, sumsubLevelEnvName, sumsubLevelsFromEnv } from './identity-sumsub'
import { createLocalGateways, createProductionGateways } from './index'
import { createLocalDiskStorage, createMemoryStorage, createSupabaseStorage, safeStoragePath, SIGNED_URL_MAX_TTL_SECONDS, StoragePathError } from './storage'
import { NotConfiguredError } from './types'

const tmp = (): string => fs.mkdtempSync(path.join(os.tmpdir(), 'identlayer-gw-'))

describe('identity simulator', () => {
  it('is deterministic and labels everything it returns', async () => {
    const one = createSimulatorIdentityGateway()
    const two = createSimulatorIdentityGateway()
    const input = { partyId: 'party-1', partyKind: 'individual', riskTier: 'standard', lang: 'en', displayName: 'Demo Person', residenceCountry: 'AE' } as const
    const started = await one.startCheck(input)
    expect(started).toEqual(await two.startCheck(input))
    expect(started).toMatchObject({ label: SIMULATED_LABEL, providerReference: simulatedReference('party-1'), hostedUrl: null })
    expect(started.providerReference.startsWith('DEMO-SIM-')).toBe(true)
    const result = await one.fetchResult({ partyId: 'party-1', providerReference: started.providerReference })
    expect(result).toEqual(await two.fetchResult({ partyId: 'party-1', providerReference: started.providerReference }))
    expect(result).toMatchObject({ status: 'completed', reviewAnswer: 'GREEN', label: SIMULATED_LABEL })
    expect(one.simulated).toBe(true)
  })

  it('returns the scripted outcome: pass, fail or a partial match', async () => {
    const outcomes = createMemoryOutcomes({ a: 'fail', b: 'partial_match' })
    const gateway = createSimulatorIdentityGateway({ outcomes })
    expect((await gateway.fetchResult({ partyId: 'a', providerReference: 'x' })).reviewAnswer).toBe('RED')
    expect((await gateway.fetchResult({ partyId: 'c', providerReference: 'x' })).reviewAnswer).toBe('GREEN')
    const clean = await gateway.screen({ partyId: 'c', partyKind: 'individual', names: ['Demo Person'], providerReference: null })
    const hit = await gateway.screen({ partyId: 'b', partyKind: 'individual', names: ['Demo Person'], providerReference: null })
    if (clean.status !== 'completed' || hit.status !== 'completed') throw new Error('expected completed')
    expect(clean.matches).toEqual([])
    expect(hit.matches).toHaveLength(1)
    expect(hit.matches[0]?.listEntryRef.startsWith('DEMO-')).toBe(true)
    expect(hit.label).toBe(SIMULATED_LABEL)
  })
})

describe('sumsub gateway', () => {
  it('reads level names from the environment, one per party type and risk tier', () => {
    expect(sumsubLevelEnvName('legal_arrangement', 'enhanced')).toBe('SUMSUB_LEVEL_LEGAL_ARRANGEMENT_ENHANCED')
    const levels = sumsubLevelsFromEnv({ SUMSUB_LEVEL_INDIVIDUAL_STANDARD: 'demo-level' } as unknown as NodeJS.ProcessEnv)
    expect(levels['individual']?.['standard']).toBe('demo-level')
    expect(levels['company']?.['standard']).toBeUndefined()
  })

  it('refuses to start without keys, and never reports a screening it did not run', async () => {
    const gateway = createSumsubIdentityGateway({ env: {} as NodeJS.ProcessEnv })
    expect(gateway.simulated).toBe(false)
    await expect(gateway.startCheck({ partyId: 'p', partyKind: 'individual', riskTier: 'standard', lang: 'en', displayName: 'Demo Person', residenceCountry: null })).rejects.toThrow(/No Sumsub level is configured/)
    const withLevel = createSumsubIdentityGateway({ env: { SUMSUB_LEVEL_INDIVIDUAL_STANDARD: 'demo-level' } as unknown as NodeJS.ProcessEnv })
    await expect(withLevel.startCheck({ partyId: 'p', partyKind: 'individual', riskTier: 'standard', lang: 'en', displayName: 'Demo Person', residenceCountry: null })).rejects.toBeInstanceOf(NotConfiguredError)
    expect((await gateway.screen({ partyId: 'p', partyKind: 'individual', names: ['Demo'], providerReference: null })).status).toBe('not_available')
  })
})

describe('email', () => {
  it('keeps emails in the outbox file in local mode and sends nothing', async () => {
    const file = path.join(tmp(), 'outbox.json')
    const outbox = createOutboxEmailGateway({ file, now: () => new Date('2026-12-09T06:00:00.000Z') })
    await outbox.send({ to: 'demo@example.test', subject: 'Demo', text: 'Hello', tag: 'test' })
    await outbox.send({ to: 'demo2@example.test', subject: 'Demo 2', text: 'Hello', tag: 'test' })
    expect(await createOutboxEmailGateway({ file }).list()).toMatchObject([
      { id: 'outbox-1', to: 'demo@example.test', sentAt: '2026-12-09T06:00:00.000Z' },
      { id: 'outbox-2', to: 'demo2@example.test' },
    ])
  })

  it('refuses to send through Resend without a key and a sender', async () => {
    await expect(createResendEmailGateway({} as NodeJS.ProcessEnv).send({ to: 'a@example.test', subject: 's', text: 't', tag: 'x' })).rejects.toBeInstanceOf(NotConfiguredError)
  })
})

describe('storage', () => {
  it('stores bytes on disk and returns their hash', async () => {
    const root = tmp()
    const storage = createLocalDiskStorage(root)
    const stored = await storage.put({ path: 'uploads/demo/file.txt', bytes: new TextEncoder().encode('demo') })
    expect(stored).toEqual({ path: 'uploads/demo/file.txt', sha256: '2a97516c354b68848cdbd8f54a226a0a55b21ed138e207ad6c5cbb9c00aa5aea', size: 4 })
    expect(new TextDecoder().decode((await storage.get('uploads/demo/file.txt')) ?? new Uint8Array())).toBe('demo')
    expect(await storage.get('uploads/demo/missing.txt')).toBeNull()
    expect(fs.existsSync(path.join(root, 'uploads', 'demo', 'file.txt'))).toBe(true)
  })

  it('refuses any path that could leave the store', async () => {
    for (const bad of ['../x', 'a/../../x', '/etc/passwd', 'a//b', 'a\\b', 'C:/x', '', './x']) {
      expect(() => safeStoragePath(bad), bad).toThrow(StoragePathError)
      await expect(createMemoryStorage().put({ path: bad, bytes: new Uint8Array() })).rejects.toBeInstanceOf(StoragePathError)
    }
  })

  it('keeps signed links short, and leaves Supabase storage behind a seam', async () => {
    expect(SIGNED_URL_MAX_TTL_SECONDS).toBeLessThanOrEqual(300)
    await expect(createSupabaseStorage().get('a/b')).rejects.toBeInstanceOf(NotConfiguredError)
  })
})

describe('billing', () => {
  it('has no price anywhere: every plan reads "Price not set"', () => {
    expect(PLANS.length).toBeGreaterThan(0)
    for (const plan of createBillingGateway().plans()) {
      expect(plan.monthlyPriceAed, plan.id).toBeNull()
      expect(plan.overagePerVerificationAed, plan.id).toBeNull()
      expect(plan.seatsIncluded, plan.id).toBeNull()
      expect(plan.verificationsIncluded, plan.id).toBeNull()
    }
  })

  it('keeps checkout closed until prices are set, and takes no webhook mode', async () => {
    expect(createBillingGateway().checkoutReady('brokerage')).toBe(false)
    expect(createBillingGateway().livemode).toBeNull()
    await expect(createBillingGateway().startCheckout({ orgId: 'o', planId: 'brokerage', seats: 1, customerId: null, returnUrl: 'https://demo.identlayer.test', idempotencyKey: 'il-checkout-demo-0', expiresAt: new Date('2026-12-10T10:30:00.000Z') })).rejects.toBeInstanceOf(NotConfiguredError)
  })
})

describe('which gateways run', () => {
  it('uses local mode unless supabase is asked for', () => {
    expect(dataMode({} as NodeJS.ProcessEnv)).toBe('local')
    expect(dataMode({ IDENTLAYER_DATA_MODE: 'supabase' } as unknown as NodeJS.ProcessEnv)).toBe('supabase')
  })

  it('gives local mode the simulator and the outbox, and production the real providers', () => {
    const local = createLocalGateways(tmp())
    expect(local.identity.simulated).toBe(true)
    expect(typeof local.email.list).toBe('function')
    const production = createProductionGateways({} as NodeJS.ProcessEnv)
    expect(production.identity.simulated).toBe(false)
    expect('list' in production.email).toBe(false)
  })
})
