/**
 * Where the compliance programme is kept: as rows of the append-only
 * `riskAssessments` collection, with `subjectType: 'programme'`.
 *
 * Why there: that collection already has every property the programme needs.
 * It has no update and no remove (brief, section 2 rule 2), so every save,
 * sign-off, approval and completion is a new row and nothing is rewritten.
 * maskOfficerMaterial (./officer-mask.ts) already hides it from agents,
 * viewers, developers, link holders and system actors and refuses their
 * writes, so the business risk ratings never reach anyone outside compliance
 * (brief, section 2 rule 3) without a new rule in the store. A dedicated
 * table is proposed in docs/OPEN_QUESTIONS.md; until it exists, this file is
 * the one place that knows the shape, and nothing else reads these rows.
 *
 * A party's risk assessment uses `subjectType: 'party'`. Code that lists the
 * collection for parties filters by subject, so the two never mix.
 */
import type { Role } from './roles'
import type { NewStoreRow, RiskAssessmentRow } from './store'
import type { BraContent, BraRevision, BraSignOff, RiskLevel, SeniorManagementApproval } from './programme-risk'
import type { CompletionRecord, CourseRecord, TrainingContentId } from './programme-training'
import type { PolicyApprovalRecord, PolicyDocument, PolicyTopicId, PolicyVersionRecord } from './programme-policies'

export const PROGRAMME_SUBJECT = 'programme'
export const PROGRAMME_ENGINE_VERSION = 'programme/1'

export type ProgrammeRecord =
  | { type: 'bra.revision'; version: number; content: BraContent; savedBy: string; at: string }
  | { type: 'bra.signoff'; revisionId: string; version: number; reviewDue: string; seniorManagement: SeniorManagementApproval | null; signedBy: string; overall: RiskLevel; at: string }
  | {
      type: 'policy.version'
      topicId: PolicyTopicId
      version: number
      title: string
      ownerUserId: string
      body: string | null
      document: PolicyDocument | null
      reviewDue: string
      savedBy: string
      at: string
    }
  | { type: 'policy.approval'; topicId: PolicyTopicId; versionId: string; version: number; seniorManagement: SeniorManagementApproval | null; approvedBy: string; at: string }
  | { type: 'training.course'; courseId: string; title: string; content: TrainingContentId[]; roles: Role[]; dueBy: string | null; repeatMonths: number | null; savedBy: string; at: string }
  | { type: 'training.completion'; courseId: string; userId: string; completedOn: string; evidence: string; recordedBy: string; at: string }

export type ProgrammeRecordType = ProgrammeRecord['type']

const TYPES: readonly ProgrammeRecordType[] = ['bra.revision', 'bra.signoff', 'policy.version', 'policy.approval', 'training.course', 'training.completion']

/** The subject a record is filed under, so a list can ask for one kind. */
export function programmeSubjectId(record: ProgrammeRecord): string {
  switch (record.type) {
    case 'bra.revision':
    case 'bra.signoff':
      return 'business'
    case 'policy.version':
    case 'policy.approval':
      return `policy:${record.topicId}`
    case 'training.course':
    case 'training.completion':
      return `course:${record.courseId}`
  }
}

/** The row to append for a record. `packVersion` is the organisation's sector pack version at the time. */
export function programmeRow(record: ProgrammeRecord, packVersion: string, evidenceEventId: string | null = null): NewStoreRow<RiskAssessmentRow> {
  const isSignOff = record.type === 'bra.signoff'
  return {
    subjectType: PROGRAMME_SUBJECT,
    subjectId: programmeSubjectId(record),
    score: 0,
    rating: isSignOff ? record.overall : 'none',
    factors: [{ weight: 0, reason: record.type, evidenceEventId, record }],
    engineVersion: PROGRAMME_ENGINE_VERSION,
    packVersion,
  }
}

export interface StoredProgrammeRecord {
  id: string
  record: ProgrammeRecord
}

/** The programme records among a list of rows. Rows of any other subject, or of an unknown shape, are skipped. */
export function readProgrammeRows(rows: readonly RiskAssessmentRow[]): StoredProgrammeRecord[] {
  const out: StoredProgrammeRecord[] = []
  for (const row of rows) {
    if (row.subjectType !== PROGRAMME_SUBJECT || row.engineVersion !== PROGRAMME_ENGINE_VERSION) continue
    const record = row.factors[0]?.['record'] as ProgrammeRecord | undefined
    if (record === undefined || record === null || typeof record !== 'object' || !TYPES.includes(record.type)) continue
    out.push({ id: row.id, record })
  }
  /* Stable: rows saved at the same instant keep the order they were appended in. */
  return out.sort((a, b) => a.record.at.localeCompare(b.record.at))
}

/* Typed views --------------------------------------------------------------- */

export function braRevisions(stored: readonly StoredProgrammeRecord[]): BraRevision[] {
  return stored.flatMap(({ id, record }) => (record.type === 'bra.revision' ? [{ id, version: record.version, content: record.content, savedBy: record.savedBy, savedAt: record.at }] : []))
}

export function braSignOffs(stored: readonly StoredProgrammeRecord[]): BraSignOff[] {
  return stored.flatMap(({ id, record }) =>
    record.type === 'bra.signoff'
      ? [{ id, revisionId: record.revisionId, version: record.version, signedBy: record.signedBy, signedAt: record.at, reviewDue: record.reviewDue, seniorManagement: record.seniorManagement }]
      : [],
  )
}

export function policyVersions(stored: readonly StoredProgrammeRecord[]): PolicyVersionRecord[] {
  return stored.flatMap(({ id, record }) =>
    record.type === 'policy.version'
      ? [{ id, topicId: record.topicId, version: record.version, title: record.title, ownerUserId: record.ownerUserId, body: record.body, document: record.document, reviewDue: record.reviewDue, savedBy: record.savedBy, savedAt: record.at }]
      : [],
  )
}

export function policyApprovals(stored: readonly StoredProgrammeRecord[]): PolicyApprovalRecord[] {
  return stored.flatMap(({ id, record }) =>
    record.type === 'policy.approval'
      ? [{ id, topicId: record.topicId, versionId: record.versionId, version: record.version, approvedBy: record.approvedBy, approvedAt: record.at, seniorManagement: record.seniorManagement }]
      : [],
  )
}

export function courseRecords(stored: readonly StoredProgrammeRecord[]): CourseRecord[] {
  return stored.flatMap(({ id, record }) =>
    record.type === 'training.course'
      ? [{ id, courseId: record.courseId, title: record.title, content: record.content, roles: record.roles, dueBy: record.dueBy, repeatMonths: record.repeatMonths, savedBy: record.savedBy, savedAt: record.at }]
      : [],
  )
}

export function completionRecords(stored: readonly StoredProgrammeRecord[]): CompletionRecord[] {
  return stored.flatMap(({ id, record }) =>
    record.type === 'training.completion'
      ? [{ id, courseId: record.courseId, userId: record.userId, completedOn: record.completedOn, evidence: record.evidence, recordedBy: record.recordedBy, recordedAt: record.at }]
      : [],
  )
}
