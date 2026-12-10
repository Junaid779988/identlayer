import { z } from 'zod'
import { emit, notPermitted, parse, partyFor, requireWriter, UseCaseError, type Ctx } from './_ctx'
import { createPartyLink } from './_links'
import { defaultLinkLifetimeHours } from './workspaceSettings'

export const addOwnerInput = z.object({
  /** The company or arrangement the owner sits directly under. It may itself be an owner of the customer. */
  parentPartyId: z.string().min(1),
  dealId: z.string().min(1).nullable().default(null),
  kind: z.enum(['individual', 'company', 'legal_arrangement']),
  displayName: z.string().trim().min(1).max(200),
  role: z.enum(['owner', 'director', 'shareholder', 'signatory', 'representative']).default('owner'),
  ownershipPercent: z.number().min(0).max(100).nullable().default(null),
  controlBasis: z.enum(['shares', 'voting_rights', 'other_control', 'senior_managing_official']).nullable().default(null),
  isNominee: z.boolean().default(false),
  residenceCountry: z.string().trim().length(2).toUpperCase().nullable().default(null),
  nationalityCountry: z.string().trim().length(2).toUpperCase().nullable().default(null),
  email: z.email().optional(),
})
export type AddOwnerInput = z.input<typeof addOwnerInput>

/**
 * Record someone who owns or controls a company, one layer at a time. A
 * natural person gets their own link, so they prove their own identity. A
 * company owner gets no link: its own owners are added beneath it until the
 * tree reaches people.
 */
export async function addOwner(ctx: Ctx, input: AddOwnerInput) {
  if (ctx.caller.kind === 'user') requireWriter(ctx)
  const data = parse(addOwnerInput, input)
  if (ctx.caller.kind === 'system') throw notPermitted()
  const parent = await partyFor(ctx, data.parentPartyId)
  if (parent.kind === 'individual') throw new UseCaseError('invalid_input', 'A person has no owners to record', ['parentPartyId'])
  /* The owner, the link to the company and the event are one write. */
  const { owner, link } = await ctx.system.atomically(async () => {
    const added = await ctx.store.parties.insert(ctx.orgId, {
      kind: data.kind,
      displayName: data.displayName,
      residenceCountry: data.residenceCountry,
      nationalityCountry: data.nationalityCountry,
      sumsubApplicantId: null,
      riskRating: null,
      status: 'invited',
    })
    const link = await ctx.store.partyLinks.insert(ctx.orgId, {
      parentPartyId: parent.id,
      childPartyId: added.id,
      role: data.role,
      ownershipPercent: data.ownershipPercent,
      controlBasis: data.controlBasis,
      isNominee: data.isNominee,
    })
    await emit(ctx, {
      subjectType: 'party',
      subjectId: parent.id,
      kind: 'owner.added',
      summary: data.kind === 'individual' ? 'Owner added' : 'Owning company added',
      payload: { ownerPartyId: added.id, partyLinkId: link.id, role: data.role, ownershipPercent: data.ownershipPercent, isNominee: data.isNominee },
    })
    return { owner: added, link }
  })
  const ownerLink =
    data.kind === 'individual'
      ? await createPartyLink(ctx, { partyId: owner.id, dealId: data.dealId, ttlHours: await defaultLinkLifetimeHours(ctx), email: data.email })
      : null
  return { owner, partyLink: link, ownerLink }
}
