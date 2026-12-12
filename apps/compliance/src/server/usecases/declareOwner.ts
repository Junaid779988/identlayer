import { z } from 'zod'
import { notFound, notPermitted, packFor, parse, partyFor, UseCaseError, type Ctx } from './_ctx'
import { addOwner } from './addOwner'
import { linkFlowRules, linkFlowView, requireLinkConsent } from './linkFlowView'
import { WORDS } from './_words'

export const declareOwnerInput = z
  .object({
    /** The company the owner sits directly under: the one on the link, or a company already listed as one of its owners. */
    parentPartyId: z.string().min(1),
    /** `managing_official` is the person who runs the company, named where nobody reaches the ownership threshold. */
    type: z.enum(['person', 'company', 'managing_official']),
    displayName: z.string().trim().min(2).max(200),
    /** Required for a person or a company. Left out for the managing official, who is named without a stake. */
    ownershipPercent: z.number().gt(0).max(100).optional(),
    /** Where to send a person their own link. Without it the link is shown once, to pass on. */
    email: z.email().max(254).optional(),
    /**
     * Beneath a trust or similar arrangement only, and required there: who
     * the person or company is in it (ER-058, DG-204; trusts pass). Named with
     * no share.
     */
    role: z.enum(['trustee', 'settlor', 'beneficiary', 'protector']).optional(),
    /** Countries pass: where the owner lives or is based, and a person's nationality, when the holder knows them (brief 13). Two-letter codes from the picker. */
    residenceCountry: z.string().trim().length(2).toUpperCase().nullable().optional(),
    nationalityCountry: z.string().trim().length(2).toUpperCase().nullable().optional(),
  })
  .refine((data) => data.type === 'managing_official' || data.role !== undefined || data.ownershipPercent !== undefined, { path: ['ownershipPercent'], message: WORDS.owners.percentage })
export type DeclareOwnerInput = z.input<typeof declareOwnerInput>

/** The countries the holder gave, for addOwner: a nationality for a person only (a company has none). */
function countriesOf(data: z.infer<typeof declareOwnerInput>): { residenceCountry: string | null; nationalityCountry: string | null } {
  return { residenceCountry: data.residenceCountry ?? null, nationalityCountry: data.type === 'company' ? null : (data.nationalityCountry ?? null) }
}

/**
 * The holder of a company's link names one owner of it, or of a company
 * already listed beneath it. The holder of a trust's link names its trustee,
 * settlor, beneficiaries and any protector the same way, each by role and
 * with no share (trusts pass). A person gets their own link, so they prove
 * their own identity. A company gets none: its owners are named in turn.
 *
 * The shares listed for one company never pass 100%: the holder cannot take
 * a row back, so a mistake that large is refused instead of recorded.
 */
export async function declareOwner(ctx: Ctx, input: DeclareOwnerInput) {
  if (ctx.caller.kind !== 'link') throw notPermitted()
  const data = parse(declareOwnerInput, input)
  const view = await linkFlowView(ctx)
  requireLinkConsent(view)
  if (view.owners === null) throw new UseCaseError('blocked', 'This link does not ask who owns the company')
  const parent = await partyFor(ctx, data.parentPartyId)
  if (parent.kind === 'individual') throw notFound()

  if (parent.kind === 'legal_arrangement') {
    /* A trust's parties: a person or a company in one of the four roles, with no share and no managing official. */
    if (data.type === 'managing_official' || data.role === undefined) throw new UseCaseError('invalid_input', WORDS.owners.trustRole, ['role'])
    const added = await addOwner(ctx, {
      parentPartyId: parent.id,
      dealId: ctx.caller.dealId,
      kind: data.type === 'company' ? 'company' : 'individual',
      displayName: data.displayName,
      role: data.role,
      ownershipPercent: null,
      controlBasis: null,
      ...countriesOf(data),
      ...(data.type === 'person' && data.email !== undefined ? { email: data.email } : {}),
    })
    return {
      ownerPartyId: added.owner.id,
      ownerLink: added.ownerLink === null ? null : { url: added.ownerLink.url, expiresAt: added.ownerLink.expiresAt, emailed: data.email !== undefined },
    }
  }
  if (data.role !== undefined) throw new UseCaseError('invalid_input', WORDS.owners.trustRoleOnly, ['role'])

  if (data.type === 'managing_official') {
    /* The official is the customer's own: named under the party on the link, and only where the pack has that check. */
    if (parent.id !== ctx.caller.partyId) throw new UseCaseError('invalid_input', 'The person who runs the company is named for the company on this link', ['parentPartyId'])
    const rules = linkFlowRules(await packFor(ctx), parent.kind)
    if (!rules.managingOfficialAccepted) throw new UseCaseError('invalid_input', 'This is not asked for here', ['type'])
  } else {
    const listed = (await ctx.store.partyLinks.list(ctx.orgId, { parentPartyId: parent.id }))
      .filter((link) => link.controlBasis !== 'senior_managing_official')
      .reduce((sum, link) => sum + (link.ownershipPercent ?? 0), 0)
    if (listed + (data.ownershipPercent ?? 0) > 100 + 1e-9) {
      throw new UseCaseError('conflict', 'The owners listed for this company would hold more than 100% between them', ['ownershipPercent'])
    }
  }

  const official = data.type === 'managing_official'
  const added = await addOwner(ctx, {
    parentPartyId: parent.id,
    dealId: ctx.caller.dealId,
    kind: data.type === 'company' ? 'company' : 'individual',
    displayName: data.displayName,
    role: official ? 'director' : 'owner',
    ownershipPercent: official ? null : (data.ownershipPercent ?? null),
    controlBasis: official ? 'senior_managing_official' : 'shares',
    ...countriesOf(data),
    ...(data.type !== 'company' && data.email !== undefined ? { email: data.email } : {}),
  })
  return {
    ownerPartyId: added.owner.id,
    /** The owner's own link, returned once. Null for a company. */
    ownerLink: added.ownerLink === null ? null : { url: added.ownerLink.url, expiresAt: added.ownerLink.expiresAt, emailed: data.email !== undefined },
  }
}
