import { z } from 'zod'
import { hashCanonical } from '@identlayer/core'
import { BeneficiaryClassRecordedError } from '../beneficiary-class'
import { actorId, notPermitted, parse, partyFor, requireOfficer, requireWriter, UseCaseError, type Ctx } from './_ctx'
import { linkFlowView, requireLinkConsent } from './linkFlowView'
import { WORDS } from './_words'

export const recordBeneficiaryClassInput = z.object({
  /** The trust: the party on the link, or a trust recorded beneath it. */
  partyId: z.string().min(1),
  /** The class in the words of the trust's documents, for example "the grandchildren of the settlor". */
  beneficiaryClass: z.string().trim().min(2).max(500),
})
export type RecordBeneficiaryClassInput = z.input<typeof recordBeneficiaryClassInput>

/**
 * Records the class of beneficiaries of a trust or similar arrangement, where
 * its beneficiaries are named as a class and not as people (trusts pass, 11
 * December 2026). Every sector pack's arrangement_parties check takes a class
 * in place of named beneficiaries: ER-058, "Beneficiaries, or classes of
 * Beneficiaries"; DG-204. The class is recorded once and never changed (the
 * database refuses a change, 20261211213100_trust_parties.sql), like an owner
 * a link holder has listed; the event keeps the words on the append-only
 * record. It decides nothing: the officer still reads the trust's documents.
 *
 * The holder of the trust's link records it after agreeing to the checks;
 * staff who may write (not a viewer) record it for a trust they can reach.
 * The event kind is BENEFICIARY_CLASS_EVENT in ../system.ts (`arrangement.beneficiary_class_recorded`).
 */
export async function recordBeneficiaryClass(ctx: Ctx, input: RecordBeneficiaryClassInput) {
  if (ctx.caller.kind === 'system') throw notPermitted()
  if (ctx.caller.kind === 'user') requireWriter(ctx)
  const data = parse(recordBeneficiaryClassInput, input)
  if (ctx.caller.kind === 'link') {
    const view = await linkFlowView(ctx)
    requireLinkConsent(view)
    if (view.owners === null) throw new UseCaseError('blocked', WORDS.owners.classNotAsked)
  }
  const party = await partyFor(ctx, data.partyId)
  if (party.kind !== 'legal_arrangement') throw new UseCaseError('invalid_input', WORDS.owners.notATrust, ['partyId'])
  /*
   * The row and its event are one write, as the server (the system port):
   * signed-in people may not write the column themselves
   * (20261211233100_trust_class_writes.sql), so it never reaches the record
   * without its event. The check that nothing is recorded yet is inside it.
   */
  const payload = { beneficiaryClass: data.beneficiaryClass }
  try {
    await ctx.system.atomically(() =>
      ctx.system.recordBeneficiaryClass(ctx.orgId, party.id, data.beneficiaryClass, {
        actor: actorId(ctx),
        summary: 'Class of beneficiaries recorded',
        payloadHash: hashCanonical(payload),
        at: ctx.now.toISOString(),
      }),
    )
  } catch (error) {
    /* Already recorded, or recorded by another send at the same moment: the same plain answer either way. */
    if (error instanceof BeneficiaryClassRecordedError) throw new UseCaseError('conflict', WORDS.owners.classRecorded, ['beneficiaryClass'])
    throw error
  }
  return { partyId: party.id, beneficiaryClass: data.beneficiaryClass }
}

/**
 * The console's and the desk's "Save the group" (trusts on every surface
 * pass, 11 December 2026): officer-only, an officer or deputy (requireOfficer,
 * the same gate as the party page's other officer forms), then the same use
 * case as the link, with its event.
 */
export async function recordBeneficiaryClassAsOfficer(ctx: Ctx, input: RecordBeneficiaryClassInput) {
  requireOfficer(ctx)
  return recordBeneficiaryClass(ctx, input)
}
