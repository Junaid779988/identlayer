/**
 * Reusable identity sharing (M10): the seam between the platform and the
 * provider that holds a person's verified identity.
 *
 * The brief names Sumsub's reusable KYC sharing for this. Its endpoints,
 * payloads, the way a person is recognised across clients, and its price
 * have not been read or confirmed (docs/OPEN_QUESTIONS.md, questions 21 and
 * 22c and the M10 questions). So:
 *
 *  - local mode uses a simulator. It is scripted per party, like the
 *    identity simulator: the seed (or a test) registers a passed identity
 *    and names the parties, in any organisation, that belong to the same
 *    person. Everything it returns is labelled "Simulated check".
 *  - production uses `createNotConfiguredReuseGateway`, which refuses every
 *    call with NotConfiguredError. No endpoint, payload or price is written
 *    here until the provider's documentation has been read.
 *
 * A provider record holds the identity result, the date it passed and the
 * documents, and nothing else: no screening, risk, decision or report from
 * the organisation that ran the check. The use-cases copy only the fields
 * core's `shareablePackage` lists, in case a provider sends more.
 */
import { hashCanonical, sha256Hex, type ReusableIdentityRecord, type ReusedContentType, type ReusedDocumentKind } from '@identlayer/core'
import fs from 'node:fs'
import path from 'node:path'
import { SIMULATED_LABEL } from './identity-simulator'
import { NotConfiguredError } from './types'

export interface SharedDocument {
  kind: ReusedDocumentKind
  contentType: ReusedContentType
  bytes: Uint8Array
}

export interface SharedIdentity {
  /** The provider's reference for this one share. */
  shareReference: string
  record: ReusableIdentityRecord
  documents: SharedDocument[]
}

export interface ReusableIdentityGateway {
  readonly provider: string
  readonly simulated: boolean
  /** "Simulated check" for the simulator, null for a real provider. */
  readonly label: string | null
  /** The reusable identity of the person on this party, when the provider knows of one. */
  find(input: { orgId: string; partyId: string }): Promise<ReusableIdentityRecord | null>
  /** Share it with the organisation on the person's link, under the consent they gave. Refused once sharing is stopped. */
  share(input: { reference: string; toOrgId: string; toPartyId: string; consentReference: string; at: string }): Promise<SharedIdentity>
  /** Stop future sharing. What was shared before stays with whoever received it. */
  withdraw(input: { reference: string; at: string }): Promise<void>
  /** When sharing was stopped, or null. Null also for a reference the provider does not know. */
  withdrawnAt(reference: string): Promise<string | null>
}

/* The simulator ------------------------------------------------------------ */

interface SimProfile {
  reference: string
  sourceOrgId: string
  verifiedAt: string
  reviewAnswer: 'GREEN' | 'RED'
  withdrawnAt: string | null
}

interface SimState {
  profiles: Record<string, SimProfile>
  /** `orgId/partyId` to profile reference: the parties that are the same person. */
  holders: Record<string, string>
  shares: Array<{ shareReference: string; reference: string; toOrgId: string; toPartyId: string; consentReference: string; at: string }>
}

const empty = (): SimState => ({ profiles: {}, holders: {}, shares: [] })
const holderKey = (orgId: string, partyId: string) => `${orgId}/${partyId}`

export interface ReuseStateSource {
  read(): SimState
  write(state: SimState): void
}

export function createMemoryReuseState(): ReuseStateSource {
  let state = empty()
  return { read: () => structuredClone(state), write: (next) => void (state = structuredClone(next)) }
}

/** Kept in a small JSON file in the data directory, so the seed's script survives a restart. */
export function createFileReuseState(file: string): ReuseStateSource {
  return {
    read() {
      try {
        return { ...empty(), ...(JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<SimState>) }
      } catch {
        return empty()
      }
    },
    write(state) {
      fs.mkdirSync(path.dirname(file), { recursive: true })
      fs.writeFileSync(file, JSON.stringify(state, null, 2), 'utf8')
    },
  }
}

export const REUSE_SIMULATOR_PROVIDER = 'simulator'

/** The synthetic identity document the simulator hands over. Not a real document: a few bytes that start the way a PDF does. */
export function simulatedIdentityDocument(reference: string): Uint8Array {
  return new TextEncoder().encode(`%PDF-1.4\n% Demo identity document for ${reference}. This file is synthetic.\n`)
}

export interface SimulatedReuseGateway extends ReusableIdentityGateway {
  /**
   * Simulator only: the person on `source` passed (or did not pass) the
   * identity check at `verifiedAt`, and the parties in `alsoHeldBy` are the
   * same person at other organisations. A real provider recognises the
   * person itself.
   */
  register(input: { sourceOrgId: string; sourcePartyId: string; verifiedAt: string; reviewAnswer?: 'GREEN' | 'RED'; alsoHeldBy: Array<{ orgId: string; partyId: string }> }): string
}

export function createSimulatorReuseGateway(state: ReuseStateSource = createMemoryReuseState()): SimulatedReuseGateway {
  const documentsOf = (reference: string) => {
    const bytes = simulatedIdentityDocument(reference)
    return [{ kind: 'identity_document' as const, contentType: 'application/pdf' as const, bytes, sha256: sha256Hex(bytes) }]
  }
  const recordOf = (profile: SimProfile): ReusableIdentityRecord => ({
    reference: profile.reference,
    sourceOrgId: profile.sourceOrgId,
    verifiedAt: profile.verifiedAt,
    reviewAnswer: profile.reviewAnswer,
    withdrawnAt: profile.withdrawnAt,
    documents: documentsOf(profile.reference).map(({ kind, contentType, sha256 }) => ({ kind, contentType, sha256 })),
  })

  return {
    provider: REUSE_SIMULATOR_PROVIDER,
    simulated: true,
    label: SIMULATED_LABEL,
    register(input) {
      const all = state.read()
      const reference = `DEMO-REUSE-${sha256Hex(holderKey(input.sourceOrgId, input.sourcePartyId)).slice(0, 12).toUpperCase()}`
      /* The same identity registered again keeps a withdrawal: only the person can lift it, by verifying again. */
      const withdrawnAt = all.profiles[reference]?.withdrawnAt ?? null
      all.profiles[reference] = { reference, sourceOrgId: input.sourceOrgId, verifiedAt: input.verifiedAt, reviewAnswer: input.reviewAnswer ?? 'GREEN', withdrawnAt }
      all.holders[holderKey(input.sourceOrgId, input.sourcePartyId)] = reference
      for (const holder of input.alsoHeldBy) all.holders[holderKey(holder.orgId, holder.partyId)] = reference
      state.write(all)
      return reference
    },
    async find(input) {
      const all = state.read()
      const reference = all.holders[holderKey(input.orgId, input.partyId)]
      const profile = reference === undefined ? undefined : all.profiles[reference]
      return profile === undefined ? null : recordOf(profile)
    },
    async share(input) {
      const all = state.read()
      const profile = all.profiles[input.reference]
      if (profile === undefined) throw new Error('No such reusable identity')
      if (profile.withdrawnAt !== null) throw new ReuseWithdrawnError()
      if (all.holders[holderKey(input.toOrgId, input.toPartyId)] !== input.reference) throw new Error('This party is not the person who holds that identity')
      const shareReference = `DEMO-SHARE-${hashCanonical({ reference: input.reference, toOrgId: input.toOrgId, toPartyId: input.toPartyId }).slice(0, 12).toUpperCase()}`
      all.shares.push({ shareReference, reference: input.reference, toOrgId: input.toOrgId, toPartyId: input.toPartyId, consentReference: input.consentReference, at: input.at })
      state.write(all)
      return { shareReference, record: recordOf(profile), documents: documentsOf(profile.reference).map(({ kind, contentType, bytes }) => ({ kind, contentType, bytes })) }
    },
    async withdraw(input) {
      const all = state.read()
      const profile = all.profiles[input.reference]
      if (profile === undefined || profile.withdrawnAt !== null) return
      profile.withdrawnAt = input.at
      state.write(all)
    },
    async withdrawnAt(reference) {
      return state.read().profiles[reference]?.withdrawnAt ?? null
    },
  }
}

/** The person stopped future sharing before this share was asked for. */
export class ReuseWithdrawnError extends Error {
  constructor() {
    super('Sharing has been stopped for this identity')
    this.name = 'ReuseWithdrawnError'
  }
}

/* Production --------------------------------------------------------------- */

/**
 * The provider seam. Every call is refused until the provider's reusable
 * identity sharing has been read in its documentation, priced and covered by
 * the contract. The use-cases treat that as "nothing to reuse".
 */
export function createNotConfiguredReuseGateway(): ReusableIdentityGateway {
  const refuse = (): never => {
    throw new NotConfiguredError('Reusable identity sharing')
  }
  return {
    provider: 'sumsub',
    simulated: false,
    label: null,
    find: async () => refuse(),
    share: async () => refuse(),
    withdraw: async () => refuse(),
    withdrawnAt: async () => refuse(),
  }
}
