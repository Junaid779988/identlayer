/**
 * The policies and procedures register (console, /console/policies).
 *
 * The law requires internal policies, controls and procedures approved by
 * senior management and reviewed on an ongoing basis (FL-055, ER-024). The
 * register lists the topics the sources name, and for each one the policy in
 * force: its owner, its version, its approval by the named officer and its
 * review date. A policy is written in the editor or uploaded as a PDF. Every
 * version and every approval is a new record; nothing is changed in place.
 */
import {
  POLICY_RULES,
  POLICY_TOPIC_IDS,
  policyApprovals,
  policyEntry,
  policyRegister,
  policyTopic,
  policyVersions,
  sha256Hex,
  type PolicyEntry,
  type PolicyStatus,
  type PolicyTopicId,
  type SeniorManagementApproval,
} from '@identlayer/core'
import { z } from 'zod'
import { actorView, type ActorView, type SourceView } from './_console'
import { notFound, parse, today, UseCaseError, type Ctx } from './_ctx'
import {
  appendProgramme,
  isoDay,
  membersHere,
  programmeAbilities,
  readProgramme,
  requireProgrammeReader,
  requireProgrammeSigner,
  requireProgrammeWriter,
  seniorManagementInput,
  sourceViews,
  type MemberView,
} from './_programme'

/** The largest policy document. Our own limit, the same as for party documents, not a rule. */
export const POLICY_UPLOAD_MAX_BYTES = 10 * 1024 * 1024
const PDF_MAGIC = [0x25, 0x50, 0x44, 0x46, 0x2d]

const topicId = z.enum(POLICY_TOPIC_IDS)

export const policyForOfficerInput = z.object({ topicId })
export type PolicyForOfficerInput = z.input<typeof policyForOfficerInput>

export const savePolicyVersionInput = z
  .object({
    topicId,
    title: z.string().trim().min(1, 'Give the policy a title').max(160),
    ownerUserId: z.string().min(1, 'Choose who owns the policy'),
    reviewDue: isoDay,
    /** Written in the editor. */
    body: z.string().max(60_000, 'Keep the text under 60,000 characters').optional(),
    /** An uploaded PDF, or "keep" to carry the previous version's document forward. */
    document: z
      .union([z.literal('keep'), z.object({ contentType: z.literal('application/pdf', 'Upload a PDF'), bytes: z.custom<Uint8Array>((value) => value instanceof Uint8Array, 'Send the file as bytes') })])
      .optional(),
    /** The version the officer started from, so a second officer's save is not lost. Null for the first version. */
    basedOnVersionId: z.string().min(1).nullable(),
  })
  .refine((value) => (value.body !== undefined && value.body.trim() !== '') !== (value.document !== undefined), { message: 'Write the policy or upload it, not both', path: ['body'] })
export type SavePolicyVersionInput = z.input<typeof savePolicyVersionInput>

export const approvePolicyInput = z.object({ topicId, versionId: z.string().min(1), seniorManagement: seniorManagementInput })
export type ApprovePolicyInput = z.input<typeof approvePolicyInput>

export const policyDocumentInput = z.object({ topicId, version: z.coerce.number().int().min(1) })
export type PolicyDocumentInput = z.input<typeof policyDocumentInput>

/* Views ------------------------------------------------------------------- */

export interface PolicyRowView {
  topicId: PolicyTopicId
  always: boolean
  status: PolicyStatus
  sources: SourceView[]
  /** The title of the version in force, or of the waiting one before any approval. */
  title: string | null
  owner: ActorView | null
  approvedVersion: number | null
  approvedAt: string | null
  approvedBy: ActorView | null
  pendingVersion: number | null
  reviewDue: string | null
  daysToReview: number | null
}

export interface PoliciesView {
  today: string
  rows: PolicyRowView[]
  counts: { missing: number; overdue: number; awaiting: number; approved: number }
  rules: { approval: SourceView[]; review: SourceView[] }
  canPrepare: boolean
  canSign: boolean
}

export interface PolicyVersionView {
  id: string
  version: number
  title: string
  owner: ActorView
  ownerUserId: string
  body: string | null
  document: { sha256: string; size: number } | null
  reviewDue: string
  savedAt: string
  savedBy: ActorView
  approval: { approvedAt: string; approvedBy: ActorView; seniorManagement: SeniorManagementApproval | null } | null
}

export interface PolicyView {
  today: string
  row: PolicyRowView
  /** Newest first. */
  versions: PolicyVersionView[]
  /** The newest version, which the editor starts from and the approval acts on. */
  latest: PolicyVersionView | null
  members: MemberView[]
  rules: { approval: SourceView[]; review: SourceView[] }
  canPrepare: boolean
  canSign: boolean
}

function rowView(entry: PolicyEntry): PolicyRowView {
  const shown = entry.approved?.record ?? entry.pending
  return {
    topicId: entry.topic.id,
    always: entry.topic.always,
    status: entry.status,
    sources: sourceViews(entry.topic.sources),
    title: shown?.title ?? null,
    owner: shown === null || shown === undefined ? null : actorView(shown.ownerUserId),
    approvedVersion: entry.approved?.record.version ?? null,
    approvedAt: entry.approved?.approval.approvedAt ?? null,
    approvedBy: entry.approved === null ? null : actorView(entry.approved.approval.approvedBy),
    pendingVersion: entry.pending?.version ?? null,
    reviewDue: entry.reviewDue,
    daysToReview: entry.daysToReview,
  }
}

function rules() {
  return { approval: sourceViews(POLICY_RULES.approval), review: sourceViews(POLICY_RULES.review) }
}

async function register(ctx: Ctx) {
  const stored = await readProgramme(ctx)
  return { versions: policyVersions(stored), approvals: policyApprovals(stored) }
}

/** The register: every topic the sources name and where its policy stands. */
export async function policiesForOfficer(ctx: Ctx): Promise<PoliciesView> {
  await requireProgrammeReader(ctx)
  const { versions, approvals } = await register(ctx)
  const rows = policyRegister(versions, approvals, today(ctx)).map(rowView)
  return {
    today: today(ctx),
    rows,
    counts: {
      missing: rows.filter((row) => row.status === 'missing' && row.always).length,
      overdue: rows.filter((row) => row.status === 'review_overdue').length,
      awaiting: rows.filter((row) => row.status === 'awaiting_approval').length,
      approved: rows.filter((row) => row.status === 'approved' || row.status === 'review_due_soon').length,
    },
    rules: rules(),
    ...(await programmeAbilities(ctx)),
  }
}

/** One topic: its versions, newest first, with the text or the document of each. */
export async function policyForOfficer(ctx: Ctx, input: PolicyForOfficerInput): Promise<PolicyView> {
  await requireProgrammeReader(ctx)
  const data = parse(policyForOfficerInput, input)
  const topic = policyTopic(data.topicId)
  if (topic === null) throw notFound()
  const { versions, approvals } = await register(ctx)
  const entry = policyEntry(topic, versions, approvals, today(ctx))
  const views: PolicyVersionView[] = entry.versions
    .map(({ record, approval }) => ({
      id: record.id,
      version: record.version,
      title: record.title,
      owner: actorView(record.ownerUserId),
      ownerUserId: record.ownerUserId,
      body: record.body,
      document: record.document === null ? null : { sha256: record.document.sha256, size: record.document.size },
      reviewDue: record.reviewDue,
      savedAt: record.savedAt,
      savedBy: actorView(record.savedBy),
      approval: approval === null ? null : { approvedAt: approval.approvedAt, approvedBy: actorView(approval.approvedBy), seniorManagement: approval.seniorManagement },
    }))
    .reverse()
  return {
    today: today(ctx),
    row: rowView(entry),
    versions: views,
    latest: views[0] ?? null,
    members: await membersHere(ctx),
    rules: rules(),
    ...(await programmeAbilities(ctx)),
  }
}

/** Where a policy document lives. Nothing a person typed is part of it: the name is the content's hash. */
export function policyDocumentPath(orgId: string, sha256: string): string {
  return `programme/${orgId}/policies/${sha256}.pdf`
}

/** "Save version". A new version of the topic's policy, written or uploaded. It waits for the named officer's approval. */
export async function savePolicyVersion(ctx: Ctx, input: SavePolicyVersionInput): Promise<{ versionId: string; version: number }> {
  const user = await requireProgrammeWriter(ctx)
  const data = parse(savePolicyVersionInput, input)
  const members = await membersHere(ctx)
  if (!members.some((member) => member.userId === data.ownerUserId)) throw new UseCaseError('invalid_input', 'Choose an owner from your team', ['ownerUserId: Choose someone on your team'])
  const { versions } = await register(ctx)
  const own = versions.filter((row) => row.topicId === data.topicId).sort((a, b) => a.version - b.version)
  const latest = own[own.length - 1] ?? null
  if ((latest?.id ?? null) !== data.basedOnVersionId) throw new UseCaseError('conflict', 'A newer version was saved since you opened this policy. Reload the page to see it.')

  let document = null
  if (data.document === 'keep') {
    if (latest?.document === null || latest?.document === undefined) throw new UseCaseError('invalid_input', 'There is no earlier document to keep. Upload a PDF.', ['document'])
    document = latest.document
  } else if (data.document !== undefined) {
    const { bytes } = data.document
    if (bytes.byteLength === 0) throw new UseCaseError('invalid_input', 'This file is empty. Choose the document again.', ['document'])
    if (bytes.byteLength > POLICY_UPLOAD_MAX_BYTES) throw new UseCaseError('invalid_input', 'This file is larger than 10 MB. Upload a smaller copy.', ['document'])
    if (!PDF_MAGIC.every((byte, index) => bytes[index] === byte)) throw new UseCaseError('invalid_input', 'This file is not a PDF. Upload a PDF.', ['document'])
    const sha256 = sha256Hex(bytes)
    const stored = await ctx.gateways.storage.put({ path: policyDocumentPath(ctx.orgId, sha256), bytes, contentType: 'application/pdf' })
    if (stored.sha256 !== sha256) throw new UseCaseError('conflict', 'The stored file does not match what was sent. Upload it again.')
    document = { path: stored.path, sha256, size: stored.size, contentType: 'application/pdf' as const }
  }

  const version = (latest?.version ?? 0) + 1
  const versionId = await appendProgramme(
    ctx,
    {
      type: 'policy.version',
      topicId: data.topicId,
      version,
      title: data.title,
      ownerUserId: data.ownerUserId,
      body: data.body !== undefined && data.body.trim() !== '' ? data.body : null,
      document,
      reviewDue: data.reviewDue,
      savedBy: user.userId,
      at: ctx.now.toISOString(),
    },
    { kind: 'programme.policy.saved', summary: `Policy version ${version} saved`, subjectId: `policy:${data.topicId}` },
  )
  return { versionId, version }
}

/** "Approve policy". The named officer approves the newest version of a topic's policy. */
export async function approvePolicy(ctx: Ctx, input: ApprovePolicyInput): Promise<{ version: number }> {
  const user = await requireProgrammeSigner(ctx)
  const data = parse(approvePolicyInput, input)
  const { versions, approvals } = await register(ctx)
  const own = versions.filter((row) => row.topicId === data.topicId).sort((a, b) => a.version - b.version)
  const target = own.find((row) => row.id === data.versionId)
  if (target === undefined) throw notFound()
  if (own[own.length - 1]?.id !== target.id) throw new UseCaseError('conflict', 'A newer version was saved. Reload the page and approve that one.')
  if (approvals.some((row) => row.versionId === target.id)) throw new UseCaseError('conflict', 'This version is already approved.')
  await appendProgramme(
    ctx,
    { type: 'policy.approval', topicId: data.topicId, versionId: target.id, version: target.version, seniorManagement: data.seniorManagement, approvedBy: user.userId, at: ctx.now.toISOString() },
    { kind: 'programme.policy.approved', summary: `Policy version ${target.version} approved`, subjectId: `policy:${data.topicId}` },
  )
  return { version: target.version }
}

/**
 * The PDF of one policy version, for the people who may read the register.
 * Read back from storage and checked against the hash on record first: a
 * changed file is refused.
 */
export async function policyDocumentForOfficer(ctx: Ctx, input: PolicyDocumentInput): Promise<{ bytes: Uint8Array; fileName: string }> {
  await requireProgrammeReader(ctx)
  const data = parse(policyDocumentInput, input)
  const { versions } = await register(ctx)
  const record = versions.find((row) => row.topicId === data.topicId && row.version === data.version)
  if (record === undefined || record.document === null) throw notFound()
  if (record.document.path !== policyDocumentPath(ctx.orgId, record.document.sha256)) throw notFound()
  const bytes = await ctx.gateways.storage.get(record.document.path)
  if (bytes === null) throw notFound()
  if (sha256Hex(bytes) !== record.document.sha256) throw new UseCaseError('blocked', 'This document no longer matches its record', ['The stored file differs from the one approved. It is not served.'])
  return { bytes, fileName: `policy-${data.topicId.replace(/_/g, '-')}-v${record.version}.pdf` }
}
