/** Picks the gateways for the data mode. Local mode touches no network. */
import path from 'node:path'
import { dataDir, dataMode } from '../env'
import { createFileAccounts, createMemoryAccounts } from './accounts'
import { createProductionAccounts } from '../auth/accounts-production'
import { createBillingGateway, createProductionBillingGateway } from './billing'
import { createFileBillingRecords, createMemoryBillingRecords, createPostgresBillingRecords } from './billing-records'
import { createOutboxEmailGateway, createResendEmailGateway } from './email'
import { createFileOutcomes, createMemoryOutcomes, createSimulatorIdentityGateway, type SimulatedOutcomes } from './identity-simulator'
import { createSumsubIdentityGateway } from './identity-sumsub'
import { createFileReuseState, createNotConfiguredReuseGateway, createSimulatorReuseGateway, type SimulatedReuseGateway } from './identity-reuse'
import { createConfirmedListsGateway, createDemoListsGateway } from './lists'
import { createLocalDiskStorage, createMemoryStorage, createSupabaseStorage } from './storage'
import type { Gateways, OutboxEmailGateway } from './types'

export * from './types'
export { SIMULATED_LABEL } from './identity-simulator'
export { ReuseWithdrawnError, type ReusableIdentityGateway, type SharedIdentity, type SimulatedReuseGateway } from './identity-reuse'

export interface LocalGateways extends Gateways {
  email: OutboxEmailGateway
  outcomes: SimulatedOutcomes
  reuse: SimulatedReuseGateway
}

/** Local mode, files under the data directory. */
export function createLocalGateways(dir: string = dataDir()): LocalGateways {
  const outcomes = createFileOutcomes(path.join(dir, 'simulator.json'))
  return {
    identity: createSimulatorIdentityGateway({ outcomes }),
    lists: createDemoListsGateway(),
    email: createOutboxEmailGateway({ file: path.join(dir, 'outbox.json') }),
    storage: createLocalDiskStorage(path.join(dir, 'uploads')),
    billing: createBillingGateway(),
    billingRecords: createFileBillingRecords(path.join(dir, 'billing.json')),
    accounts: createFileAccounts(path.join(dir, 'accounts.json')),
    reuse: createSimulatorReuseGateway(createFileReuseState(path.join(dir, 'reuse.json'))),
    outcomes,
  }
}

/** Everything in memory, for unit tests. */
export function createMemoryGateways(): LocalGateways {
  const outcomes = createMemoryOutcomes()
  return {
    identity: createSimulatorIdentityGateway({ outcomes }),
    lists: createDemoListsGateway(),
    email: createOutboxEmailGateway(),
    storage: createMemoryStorage(),
    billing: createBillingGateway(),
    billingRecords: createMemoryBillingRecords(),
    accounts: createMemoryAccounts(),
    reuse: createSimulatorReuseGateway(),
    outcomes,
  }
}

export function createProductionGateways(env: NodeJS.ProcessEnv = process.env): Gateways {
  return {
    identity: createSumsubIdentityGateway({ env }),
    lists: createConfirmedListsGateway(),
    email: createResendEmailGateway(env),
    storage: createSupabaseStorage(),
    /* Stripe when STRIPE_SECRET_KEY is set (./billing.ts); the records are a table in the Supabase database. */
    billing: createProductionBillingGateway(env),
    /* Loaded on first use: the database module is server-only, and the seed script imports this file. */
    billingRecords: createPostgresBillingRecords(async () => (await import('../auth/database')).getSupabaseSqlClient(env)),
    accounts: createProductionAccounts(env),
    reuse: createNotConfiguredReuseGateway(),
  }
}

const slot = globalThis as unknown as { __identlayerGateways?: Gateways }

export function getGateways(): Gateways {
  slot.__identlayerGateways ??= dataMode() === 'local' ? createLocalGateways() : createProductionGateways()
  return slot.__identlayerGateways
}

/** The local outbox, or null outside local mode. */
export function getOutbox(): OutboxEmailGateway | null {
  if (dataMode() !== 'local') return null
  return (getGateways() as LocalGateways).email
}
