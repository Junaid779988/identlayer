/** Shared by the reuse use-cases (M10). Helpers only: no use-case starts here. */
import { hashCanonical, isReusedVerification, type ReuseReceipt, type VerificationRow } from '@identlayer/core'
import { flagOn } from '../../config/flags'
import { NotConfiguredError } from '../gateways/types'
import { packFor, type Ctx } from './_ctx'

/**
 * The version of the reuse consent wording in src/messages/en/reuse.json
 * (`consent.version`). The two change together: a test fails when the wording
 * changes and this does not. The wording waits on legal review
 * (docs/OPEN_QUESTIONS.md).
 */
export const REUSE_CONSENT_VERSION = 'en-reuse-2026-12-09'

/** The event a reuse consent is recorded as, on the receiving organisation's chain. */
export const REUSE_CONSENT_EVENT = 'consent.reuse_identity'
export const REUSE_WITHDRAWN_EVENT = 'consent.reuse_identity_withdrawn'
export const IDENTITY_REUSED_EVENT = 'identity.reused'

export function reuseFlagOn(ctx: Ctx): boolean {
  return flagOn('reusableIdentity', ctx.orgId)
}

/**
 * Reuse on a party link: the flag, and a real estate organisation (sector
 * pass). Identities are shared between brokerages only (console-sector.ts
 * `/console/reused`), and the reuse words name a brokerage and a sale, so a
 * dealer's or a provider's client is never offered it, even while the flag is
 * on for every demo organisation.
 */
export async function reuseOpenOnLink(ctx: Ctx): Promise<boolean> {
  if (!reuseFlagOn(ctx)) return false
  return (await packFor(ctx)).id === 'ae.real_estate'
}

/** Where the receiving organisation keeps what it received. Its own copy, under its own organisation. */
export function reuseDocumentPath(orgId: string, partyId: string, sha256: string, contentType: string): string {
  const ext = contentType === 'application/pdf' ? 'pdf' : contentType === 'image/png' ? 'png' : 'jpg'
  return `reuse/${orgId}/${partyId}/${sha256}.${ext}`
}

export function reuseReceiptPath(orgId: string, partyId: string, receiptHash: string): string {
  return `reuse/${orgId}/${partyId}/${receiptHash}.json`
}

/** The latest verification this party received through a share, if any. */
export function latestReused(rows: readonly VerificationRow[]): VerificationRow | null {
  let latest: VerificationRow | null = null
  for (const row of rows) if (isReusedVerification(row) && (latest === null || row.createdAt >= latest.createdAt)) latest = row
  return latest
}

/** The stored receipt behind a reused verification. Null when it is missing or does not match the hash on the row. */
export async function readReceipt(ctx: Ctx, row: VerificationRow): Promise<ReuseReceipt | null> {
  if (row.resultHash === null) return null
  const bytes = await ctx.gateways.storage.get(reuseReceiptPath(ctx.orgId, row.partyId, row.resultHash))
  if (bytes === null) return null
  try {
    const receipt = JSON.parse(new TextDecoder().decode(bytes)) as ReuseReceipt
    return hashCanonical(receipt) === row.resultHash ? receipt : null
  } catch {
    return null
  }
}

/** A seam that is not connected reads as "nothing to reuse", never as an error the person sees. */
export async function quietly<T>(work: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await work()
  } catch (error) {
    if (error instanceof NotConfiguredError) return fallback
    throw error
  }
}
