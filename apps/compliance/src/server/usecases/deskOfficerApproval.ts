/**
 * The client's owner names the managed desk's officer as the organisation's
 * compliance officer (desk pass, 11 December 2026).
 *
 * Brief 5: our managed officer may decide on a party or deal "Yes, if named
 * as the officer". The platform team names a desk officer for a client on
 * /admin/desks (setManagedAssignment), but the client's officer approval
 * still names the client's own officer, so requireNamedOfficer (_ctx.ts)
 * refuses the desk officer. Naming on /admin alone must never let anyone
 * decide: the sector pack's rule is that the supervisor approves the officer
 * before the appointment (`<pack>.compliance_officer`: ER-087, ER-093,
 * DG-083 for real estate; the same rule in ae.dpms, ae.csp, ae.auditors),
 * and an outsourced officer is allowed under conditions, with accountability
 * staying with senior management (DG-088, DNFBP Guidelines 7.1.1, p. 21).
 *
 * So the owner, who answers for the organisation's setup (onboarding.ts),
 * uploads the supervisor's written approval of the desk officer. That is a
 * new officer approval row naming the desk officer, `outsourced: true`,
 * appended: the earlier approval and its acceptance stay on record
 * (append-only, CLAUDE.md rule 2). The platform team then checks the upload
 * as any other (reviewOfficerApproval); until then the latest row is
 * `submitted` and nobody decides, as after any new upload (officerApprovalState
 * in core). Once accepted the approval names the desk officer, and
 * requireNamedOfficer lets them decide while they stay named on the desk.
 *
 * Who records it is not settled by the brief: open question 282.
 */
import { OFFICER_APPROVAL_EVENT, OfficerApprovalWaitingError, sha256Hex, type OfficerApprovalState } from '@identlayer/core'
import { z } from 'zod'
import { demoDisplayName } from '../personas'
import { emit, notPermitted, parse, requireUser, UseCaseError, type Ctx, type UserActor } from './_ctx'
import { officerApprovalForOrg } from './officerApproval'
import { officerDocumentPrefix } from './onboarding'
import { UPLOAD_MAX_BYTES, UPLOAD_TYPES, type UploadContentType } from './uploadPartyDocument'
import { WORDS } from './_words'
import { recordUnclaimedDocument } from './_storedDocument'

/** The owner of the brokerage in hand (a dealer or provider is a brokerage-type organisation too). */
function requireClientOwner(ctx: Ctx): UserActor {
  const user = requireUser(ctx)
  if (user.orgType !== 'brokerage' || user.orgId !== ctx.orgId || user.role !== 'owner') throw notPermitted()
  return user
}

export interface DeskOfficerForOwner {
  /** The desk officer the platform team named for this organisation, or null. */
  named: { userId: string; name: string | null; deskName: string } | null
  /**
   * Where the organisation's officer approval stands for that person:
   * `approved` when the accepted approval names them, `waiting` when an
   * upload naming them waits for the platform's check. Otherwise the
   * approval does not name them, and the leftovers pass (11 December 2026)
   * says who decides meanwhile, since the latest approval row decides
   * (officerApprovalState, question 283): `not_recorded` when an accepted
   * approval names someone else (they decide), `other_waiting` when an
   * upload naming someone else waits for its check (nobody decides), `none`
   * when nothing is accepted or the latest upload was returned (nobody
   * decides). Before, all three read "Decisions stay with the officer your
   * approval names", which was wrong for the last two.
   */
  approval: 'approved' | 'waiting' | 'not_recorded' | 'other_waiting' | 'none'
  /** True when the platform returned the latest upload: it no longer waits, and the owner may upload again. */
  returned: boolean
  /** True when the owner may upload the supervisor's approval of the desk officer now. */
  mayRecord: boolean
}

/*
 * The state with the platform's returns read in (officerApprovalForOrg), as
 * onboarding reads it. Without them a returned upload reads as `submitted`
 * for ever and the owner could never upload again (review pass, 11 December
 * 2026; deskOfficerApproval.test.ts "upload again once the platform returns").
 */
async function approvalState(ctx: Ctx): Promise<OfficerApprovalState> {
  return officerApprovalForOrg(ctx)
}

function standing(state: OfficerApprovalState, userId: string): DeskOfficerForOwner['approval'] {
  const names = state.officerUserId === userId
  if (state.status === 'approved') return names ? 'approved' : 'not_recorded'
  if (state.status === 'submitted') return names ? 'waiting' : 'other_waiting'
  return 'none'
}

async function nameOf(ctx: Ctx, userId: string): Promise<string | null> {
  const demo = demoDisplayName(userId)
  if (demo !== null) return demo
  try {
    const found = (await ctx.gateways.accounts.get(userId))?.displayName.trim() ?? ''
    return found.length > 0 ? found : null
  } catch {
    return null
  }
}

/** For the owner's team page: the named desk officer and where the approval stands. Null for anyone but the owner. */
export async function deskOfficerForOwner(ctx: Ctx): Promise<DeskOfficerForOwner | null> {
  try {
    requireClientOwner(ctx)
  } catch {
    return null
  }
  const named = await ctx.system.namedDeskOfficer(ctx.orgId)
  if (named === null) return { named: null, approval: 'not_recorded', returned: false, mayRecord: false }
  const state = await approvalState(ctx)
  const approval = standing(state, named.userId)
  return {
    named: { userId: named.userId, name: await nameOf(ctx, named.userId), deskName: named.deskName },
    approval,
    returned: state.status === 'returned',
    mayRecord: approval === 'not_recorded' || approval === 'none',
  }
}

const contentTypes = Object.keys(UPLOAD_TYPES) as [UploadContentType, ...UploadContentType[]]

export const recordDeskOfficerApprovalInput = z.object({
  /** The supervisor's reference on the approval letter, when it has one. */
  supervisorReference: z.string().trim().max(80).optional(),
  contentType: z.enum(contentTypes),
  bytes: z.custom<Uint8Array>((value) => value instanceof Uint8Array, WORDS.shared.bytes),
})
export type RecordDeskOfficerApprovalInput = z.input<typeof recordDeskOfficerApprovalInput>

/**
 * Upload the supervisor's written approval of the desk officer named for
 * this organisation. Appends an officer approval row naming them,
 * `outsourced: true`, and its `officer_approval.submitted` event, in one
 * write. The person is the one the platform team named, read on the server:
 * the owner cannot name anyone else this way. Refused while another upload
 * waits for its check, and when the accepted approval already names them.
 */
export async function recordDeskOfficerApproval(ctx: Ctx, input: RecordDeskOfficerApprovalInput): Promise<{ submissionId: string }> {
  requireClientOwner(ctx)
  const data = parse(recordDeskOfficerApprovalInput, input)
  const { bytes } = data
  if (bytes.byteLength === 0) throw new UseCaseError('invalid_input', WORDS.onboarding.fileEmpty, ['bytes'])
  if (bytes.byteLength > UPLOAD_MAX_BYTES) throw new UseCaseError('invalid_input', WORDS.onboarding.fileTooLarge, ['bytes'])
  const type = UPLOAD_TYPES[data.contentType]
  if (!type.magic.some((magic) => magic.every((byte, index) => bytes[index] === byte))) throw new UseCaseError('invalid_input', WORDS.onboarding.fileTypeMismatch, ['contentType'])

  const named = await ctx.system.namedDeskOfficer(ctx.orgId)
  if (named === null) throw new UseCaseError('blocked', WORDS.deskOfficerApproval.noDeskOfficer, [WORDS.deskOfficerApproval.noDeskOfficerDetail])

  const sha256 = sha256Hex(bytes)
  const path = `${officerDocumentPrefix(ctx.orgId)}${sha256}.${type.extension}`
  /* Whether the document reached the private store: the transaction cannot take it back (question 126). */
  let stored = false

  try {
    const row = await ctx.system.atomically(async () => {
      /*
       * The check, under the organisation's decider lock, before any write
       * (dbwrites pass, 11 December 2026). The writes pass read the state
       * inside the transaction but before the lock, which the insert took: on
       * Postgres an upload or acceptance committed between the read and the
       * insert was not seen. And the document was stored before the check, so
       * a refused upload left a file no row names. Now the lock comes first
       * (app.lock_deciders, the lock every officer approval row takes), the
       * state is read after it, and the document is stored only once the
       * check has passed. The waiting upload is also refused by the store's
       * own key (OfficerApprovalWaitingError below); that the accepted
       * approval already names the desk officer is refused only here. Since
       * the store pass the document is stored after the row, not before it
       * (below).
       */
      await ctx.system.lockDeciders(ctx.orgId)
      const state = await approvalState(ctx)
      if (state.status === 'submitted') throw new UseCaseError('conflict', WORDS.onboarding.approvalWaiting)
      if (standing(state, named.userId) === 'approved') throw new UseCaseError('conflict', WORDS.deskOfficerApproval.alreadyNamed)
      /*
       * The row and its event go first, naming the path the document will
       * have (the path is its hash), and the document is stored only once
       * the store has accepted them (store pass, 11 December 2026). Before,
       * the document was stored after the check but before the row, so a row
       * the database still refused (officer_approval_one_waiting, IL002, a
       * lost connection) left a stored file no row names, and nothing can
       * remove a stored file (question 126). Now a refused row stores
       * nothing; a failed or differing store throws, and the transaction
       * takes the row and the event back.
       */
      const appended = await ctx.store.officerApprovals.append(ctx.orgId, {
        userId: named.userId,
        kind: 'officer',
        outsourced: true,
        moetApprovalReference: data.supervisorReference && data.supervisorReference.length > 0 ? data.supervisorReference : null,
        documentPath: path,
        approvedAt: null,
      })
      await emit(ctx, {
        subjectType: 'officer_approval',
        subjectId: appended.id,
        kind: OFFICER_APPROVAL_EVENT.submitted,
        summary: 'Officer approval document uploaded for the platform check, naming the managed desk officer',
        payload: { path, sha256, size: bytes.byteLength, outsourced: true, managedOrgId: named.managedOrgId },
      })
      const put = await ctx.gateways.storage.put({ path, bytes, contentType: data.contentType })
      stored = true
      if (put.path !== path || put.sha256 !== sha256 || put.size !== bytes.byteLength) throw new UseCaseError('conflict', WORDS.onboarding.storedDiffers)
      return appended
    })
    return { submissionId: row.id }
  } catch (error) {
    /*
     * Stored last, the document is still left when what follows it fails:
     * the differing-store check, or the commit itself. Since the shares pass
     * (11 December 2026) that is put on the record when no approval names the
     * path (recordUnclaimedDocument, ./_storedDocument.ts), never left silent.
     */
    if (stored) await recordUnclaimedDocument(ctx, { path, sha256, size: bytes.byteLength })
    /* Another upload was written first (officer_approval_one_waiting in the database). */
    if (error instanceof OfficerApprovalWaitingError) throw new UseCaseError('conflict', WORDS.onboarding.approvalWaiting)
    throw error
  }
}
