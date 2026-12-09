/**
 * The policies and procedures register: the topics the sources require a
 * written policy for, and where each one stands.
 *
 * The law and the Executive Regulations require internal policies, controls
 * and procedures approved by senior management and reviewed on an ongoing
 * basis (FL-055, ER-024, ER-081). The regulations name some of what they must
 * hold (ER-082, ER-084, ER-085, ER-086); the Guidelines and the real estate
 * guidance give a fuller list (DG-126, DG-170, RE-013). No source sets a
 * review interval (RE-014, DG-345), so the officer sets each review date.
 */
import type { GuidanceSource } from '../sectors/types'
import { programmeSource as s } from './programme-rows'
import { daysBetween, REVIEW_DUE_SOON_DAYS, type SeniorManagementApproval } from './programme-risk'

export const POLICY_TOPIC_IDS = [
  'risk_assessment',
  'customer_due_diligence',
  'suspicious_transactions',
  'confidentiality',
  'sanctions',
  'high_risk_countries',
  'employee_screening',
  'training',
  'record_keeping',
  'monitoring',
  'governance',
  'independent_audit',
  'third_party_reliance',
] as const
export type PolicyTopicId = (typeof POLICY_TOPIC_IDS)[number]

export interface PolicyTopic {
  id: PolicyTopicId
  /** False where the sources ask for the policy only if the business does the thing (relies on a third party). */
  always: boolean
  sources: GuidanceSource[]
}

export const POLICY_TOPICS: readonly PolicyTopic[] = [
  { id: 'risk_assessment', always: true, sources: [s('DG-126'), s('DG-170'), s('RE-012')] },
  { id: 'customer_due_diligence', always: true, sources: [s('ER-082'), s('DG-126'), s('DG-170'), s('DG-191'), s('DG-213'), s('RE-013')] },
  { id: 'suspicious_transactions', always: true, sources: [s('ER-082'), s('DG-126'), s('DG-269'), s('DG-281'), s('DG-306'), s('DG-307'), s('RE-013')] },
  { id: 'confidentiality', always: true, sources: [s('DG-323')] },
  { id: 'sanctions', always: true, sources: [s('TF-026'), s('TF-070'), s('DG-126')] },
  { id: 'high_risk_countries', always: true, sources: [s('DG-238')] },
  { id: 'employee_screening', always: true, sources: [s('ER-084'), s('DG-106'), s('DG-126')] },
  { id: 'training', always: true, sources: [s('ER-085'), s('DG-106'), s('DG-126'), s('RE-013')] },
  { id: 'record_keeping', always: true, sources: [s('DG-126'), s('DG-170'), s('DG-345'), s('RE-013')] },
  { id: 'monitoring', always: true, sources: [s('DG-206'), s('DG-283'), s('SR-030'), s('SR-031')] },
  { id: 'governance', always: true, sources: [s('ER-087'), s('DG-074'), s('RE-013'), s('RE-021')] },
  { id: 'independent_audit', always: true, sources: [s('ER-086'), s('DG-119'), s('DG-170'), s('SR-028')] },
  { id: 'third_party_reliance', always: false, sources: [s('DG-257')] },
]

/** The duties behind the register as a whole. */
export const POLICY_RULES = {
  approval: [s('FL-055'), s('ER-024'), s('ER-081'), s('DG-168')],
  review: [s('FL-055'), s('ER-024'), s('RE-014'), s('DG-345')],
} as const

export function policyTopic(id: string): PolicyTopic | null {
  return POLICY_TOPICS.find((topic) => topic.id === id) ?? null
}

/** A document stored for a policy version. The path names its hash; the browser's file name is never kept. */
export interface PolicyDocument {
  path: string
  sha256: string
  size: number
  contentType: 'application/pdf'
}

export interface PolicyVersionRecord {
  id: string
  topicId: PolicyTopicId
  version: number
  title: string
  /** The team member responsible for keeping the policy. */
  ownerUserId: string
  /** Written in the editor. Null when the policy is an uploaded document. */
  body: string | null
  document: PolicyDocument | null
  /** `YYYY-MM-DD`, set by the officer. No source gives an interval. */
  reviewDue: string
  savedBy: string
  savedAt: string
}

export interface PolicyApprovalRecord {
  id: string
  topicId: PolicyTopicId
  versionId: string
  version: number
  approvedBy: string
  approvedAt: string
  seniorManagement: SeniorManagementApproval | null
}

/** Where a topic stands, worst first. */
export type PolicyStatus = 'missing' | 'review_overdue' | 'awaiting_approval' | 'review_due_soon' | 'approved'

export interface PolicyEntry {
  topic: PolicyTopic
  status: PolicyStatus
  /** The latest approved version, or null. */
  approved: { record: PolicyVersionRecord; approval: PolicyApprovalRecord } | null
  /** A version saved after the latest approved one, waiting for approval. */
  pending: PolicyVersionRecord | null
  /** Every version, oldest first. */
  versions: Array<{ record: PolicyVersionRecord; approval: PolicyApprovalRecord | null }>
  /** The review date that counts: the approved version's, or the pending one's before any approval. */
  reviewDue: string | null
  daysToReview: number | null
}

const ORDER: Record<PolicyStatus, number> = { missing: 0, review_overdue: 1, awaiting_approval: 2, review_due_soon: 3, approved: 4 }

export function policyStatusRank(status: PolicyStatus): number {
  return ORDER[status]
}

/**
 * One topic's state. A past review date makes an approved policy overdue,
 * and a pending revision does not hide that: until the new version is
 * approved, the old one is what is in force.
 */
export function policyEntry(topic: PolicyTopic, versions: readonly PolicyVersionRecord[], approvals: readonly PolicyApprovalRecord[], today: string): PolicyEntry {
  const own = versions.filter((row) => row.topicId === topic.id).sort((a, b) => a.version - b.version || a.savedAt.localeCompare(b.savedAt))
  const approvalFor = (record: PolicyVersionRecord) => approvals.find((row) => row.versionId === record.id) ?? null
  const rows = own.map((record) => ({ record, approval: approvalFor(record) }))
  const approvedRows = rows.filter((row) => row.approval !== null)
  const lastApproved = approvedRows[approvedRows.length - 1] ?? null
  const last = rows[rows.length - 1] ?? null
  const pending = last !== null && last.approval === null ? last.record : null
  const reviewDue = lastApproved?.record.reviewDue ?? pending?.reviewDue ?? null
  const days = reviewDue === null ? null : daysBetween(today, reviewDue)
  let status: PolicyStatus
  if (last === null) status = 'missing'
  else if (lastApproved === null) status = days !== null && days < 0 ? 'review_overdue' : 'awaiting_approval'
  else if (days !== null && days < 0) status = 'review_overdue'
  else if (pending !== null) status = 'awaiting_approval'
  else if (days !== null && days <= REVIEW_DUE_SOON_DAYS) status = 'review_due_soon'
  else status = 'approved'
  return {
    topic,
    status,
    approved: lastApproved === null ? null : { record: lastApproved.record, approval: lastApproved.approval as PolicyApprovalRecord },
    pending,
    versions: rows,
    reviewDue,
    daysToReview: days,
  }
}

/** Every topic in register order. */
export function policyRegister(versions: readonly PolicyVersionRecord[], approvals: readonly PolicyApprovalRecord[], today: string): PolicyEntry[] {
  return POLICY_TOPICS.map((topic) => policyEntry(topic, versions, approvals, today))
}
