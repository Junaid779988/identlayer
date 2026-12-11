import { z } from 'zod'
import { emit, notPermitted, parse, partyFor, requireWriter, UseCaseError, type Ctx } from './_ctx'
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
  /* The row and its event are one write; the check that nothing is recorded yet is inside it. */
  return ctx.system.atomically(async () => {
    const current = await ctx.store.parties.get(ctx.orgId, party.id)
    if (current === null) throw notPermitted()
    if ((current.beneficiaryClass ?? null) !== null) throw new UseCaseError('conflict', WORDS.owners.classRecorded, ['beneficiaryClass'])
    await ctx.store.parties.update(ctx.orgId, party.id, { beneficiaryClass: data.beneficiaryClass })
    await emit(ctx, {
      subjectType: 'party',
      subjectId: party.id,
      kind: 'arrangement.beneficiary_class_recorded',
      summary: 'Class of beneficiaries recorded',
      payload: { beneficiaryClass: data.beneficiaryClass },
    })
    return { partyId: party.id, beneficiaryClass: data.beneficiaryClass }
  })
}
