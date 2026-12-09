/**
 * Append-only, hash-chained evidence events, one chain per organisation.
 *
 * Chain rule (docs/SCHEMA_PROPOSAL.md, "Record"):
 *   hash = sha256(prevHash + canonical(event body))
 * where the event body is every field below except `prevHash` and `hash`, in
 * the canonical JSON form of ./hash.ts. The first event of an organisation
 * uses GENESIS_HASH as its `prevHash` and has `seq` 1.
 *
 * Nothing here updates or deletes: the only way to add to a chain is
 * appendEvent, which returns a new frozen record.
 */
import { canonicalJson, isSha256Hex, sha256Hex } from './hash'
import { roleSeesOfficerOnly, type ViewerRole } from './roles'

export const GENESIS_HASH = '0'.repeat(64)
export const SUMMARY_MAX_LENGTH = 200

export interface EventInput {
  orgId: string
  subjectType: string
  subjectId: string
  /** What happened, as a stable code such as `verification.completed`. */
  kind: string
  /** User id of the person who acted, or a system actor such as `system:cron`. */
  actor: string
  /** A short description with no personal data. See assertSummarySafe. */
  summary: string
  /** SHA-256 hex of the event's payload in canonical form. The payload itself is stored elsewhere. */
  payloadHash: string
  /** ISO 8601 UTC time. */
  at: string
  /** True for anything about a report. Hidden from everyone but officers and owners. */
  officerOnly: boolean
}

export interface EventRecord extends EventInput {
  seq: number
  prevHash: string
  hash: string
}

export class EventRejectedError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'EventRejectedError'
  }
}

/** Subject types that must always be officer-only, so no caller can forget the flag. */
export const OFFICER_ONLY_SUBJECT_TYPES: readonly string[] = ['report', 'report_filing']

/** Kinds that start with one of these are about a report, whatever subject they hang on. */
export const OFFICER_ONLY_KIND_PREFIXES: readonly string[] = ['report.', 'report_filing.']

/**
 * True when the subject type or the kind says the event is about a report.
 * Compared without regard to case or surrounding spaces, so "Report" and
 * "report " cannot slip past the rule.
 */
export function isReportEvent(event: { subjectType?: unknown; kind?: unknown }): boolean {
  const subjectType = typeof event.subjectType === 'string' ? event.subjectType.trim().toLowerCase() : ''
  const kind = typeof event.kind === 'string' ? event.kind.trim().toLowerCase() : ''
  return OFFICER_ONLY_SUBJECT_TYPES.includes(subjectType) || OFFICER_ONLY_KIND_PREFIXES.some((prefix) => kind.startsWith(prefix))
}

/**
 * Words that give a report away. An event that everyone can read must not
 * carry them in its kind or summary (brief, section 2 rule 3). Like
 * summaryProblems this catches obvious slips only: it cannot prove that a
 * summary says nothing about a report.
 */
const TIPPING_OFF_WORDS = /\bgo\s?aml\b|\bsuspicious\s+(?:transaction|activity)\b/i
/** Report type codes, matched in capitals only so ordinary words are left alone. */
const REPORT_TYPE_CODES = /\b(?:STR|SAR|REAR|DPMSR|HRCA?|CNMR|PNMR|AIFT?|RFIT?)\b/

/** True when text that every role can read mentions a report. */
export function mentionsReport(text: string): boolean {
  return TIPPING_OFF_WORDS.test(text) || REPORT_TYPE_CODES.test(text)
}

/** ISO 8601 UTC with a Z, as Date.prototype.toISOString writes it. */
const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?Z$/

const EMAIL = /[^\s@<>()]+@[^\s@<>()]+\.[^\s@<>()]+/
/** Seven or more digits, allowing spaces, dots and dashes between them: phone, passport and ID numbers. */
const LONG_NUMBER = /\d(?:[\s.\-]?\d){6,}/
/** Synthetic ID numbers start with DEMO- (brief, section 2 rule 5). They are still identifiers. */
const DEMO_ID = /\bDEMO-[A-Z0-9]/i

/**
 * Reasons a summary is unsafe, empty when it is fine.
 *
 * This is a guard against obvious slips, not proof that a summary is free of
 * personal data. Summaries should name what happened ("Identity check passed"),
 * never who it happened to: the subject is already in subjectType and subjectId.
 */
export function summaryProblems(summary: string): string[] {
  const problems: string[] = []
  if (summary.trim().length === 0) problems.push('Summary is empty')
  if (summary.length > SUMMARY_MAX_LENGTH) problems.push(`Summary is longer than ${SUMMARY_MAX_LENGTH} characters`)
  if (/[\r\n]/.test(summary)) problems.push('Summary has more than one line')
  if (EMAIL.test(summary)) problems.push('Summary contains an email address')
  if (LONG_NUMBER.test(summary)) problems.push('Summary contains a long number that looks like a phone or ID number')
  if (DEMO_ID.test(summary)) problems.push('Summary contains an ID number')
  return problems
}

export function assertSummarySafe(summary: string): void {
  const problems = summaryProblems(summary)
  if (problems.length > 0) throw new EventRejectedError(problems.join('. '))
}

function body(event: EventRecord | (EventInput & { seq: number })): Record<string, unknown> {
  return {
    orgId: event.orgId,
    seq: event.seq,
    subjectType: event.subjectType,
    subjectId: event.subjectId,
    kind: event.kind,
    actor: event.actor,
    summary: event.summary,
    payloadHash: event.payloadHash,
    at: event.at,
    officerOnly: event.officerOnly,
  }
}

/** The hash an event with this body must carry after `prevHash`. */
export function computeEventHash(prevHash: string, event: EventInput & { seq: number }): string {
  return sha256Hex(prevHash + canonicalJson(body(event)))
}

function requireText(value: string, name: string): void {
  if (typeof value !== 'string' || value.length === 0) {
    throw new EventRejectedError(`Event ${name} is required`)
  }
}

/**
 * Build the next event of an organisation's chain.
 * `prev` is the latest event of the same organisation, or null for the first.
 */
export function appendEvent(prev: EventRecord | null, input: EventInput): EventRecord {
  requireText(input.orgId, 'orgId')
  requireText(input.subjectType, 'subjectType')
  requireText(input.subjectId, 'subjectId')
  requireText(input.kind, 'kind')
  requireText(input.actor, 'actor')
  if (typeof input.officerOnly !== 'boolean') {
    throw new EventRejectedError('Event officerOnly must be true or false')
  }
  if (!isSha256Hex(input.payloadHash)) {
    throw new EventRejectedError('Event payloadHash must be a SHA-256 hex digest')
  }
  if (typeof input.at !== 'string' || !ISO_UTC.test(input.at) || Number.isNaN(Date.parse(input.at))) {
    throw new EventRejectedError('Event time must be an ISO 8601 UTC time ending in Z')
  }
  assertSummarySafe(input.summary)
  if (isReportEvent(input) && !input.officerOnly) {
    throw new EventRejectedError('Events about a report must be officer-only')
  }
  if (!input.officerOnly && (mentionsReport(input.summary) || mentionsReport(input.kind))) {
    throw new EventRejectedError('An event that everyone can read must not mention a report')
  }
  if (prev !== null && prev.orgId !== input.orgId) {
    throw new EventRejectedError('The previous event belongs to another organisation')
  }
  const seq = prev === null ? 1 : prev.seq + 1
  const prevHash = prev === null ? GENESIS_HASH : prev.hash
  const record: EventRecord = {
    orgId: input.orgId,
    seq,
    subjectType: input.subjectType,
    subjectId: input.subjectId,
    kind: input.kind,
    actor: input.actor,
    summary: input.summary,
    payloadHash: input.payloadHash,
    at: input.at,
    officerOnly: input.officerOnly,
    prevHash,
    hash: computeEventHash(prevHash, { ...input, seq }),
  }
  return Object.freeze(record)
}

export interface ChainCheck {
  ok: boolean
  /** Index in the array of the first event that does not fit the chain, or null when the chain holds. */
  firstBrokenIndex: number | null
  reason: string | null
}

/**
 * What the caller knows about the chain from somewhere the events themselves
 * cannot reach. The hashes carry no secret, so anyone who can rewrite every
 * row can also recompute every hash: a chain that was rebuilt from scratch,
 * moved to another organisation as a whole, or cut short at the end still
 * links up. Only an outside anchor catches those three.
 */
export interface ChainExpectation {
  /** The organisation the chain must belong to. */
  orgId?: string
  /** The latest event known to exist, kept outside the events table (for example in an issued file or a backup). */
  head?: { seq: number; hash: string }
}

/**
 * Check one organisation's events, given in `seq` order from the first event.
 * Returns the index of the first event whose shape, organisation, sequence
 * number, link or hash is wrong. With `expected`, also checks the organisation
 * and that the chain still reaches the known head with the same hash. When the
 * chain is too short to reach the head, `firstBrokenIndex` is the array length.
 */
export function verifyChain(events: readonly EventRecord[], expected: ChainExpectation = {}): ChainCheck {
  const broken = (index: number, reason: string): ChainCheck => ({ ok: false, firstBrokenIndex: index, reason })
  let prev: EventRecord | null = null
  for (let index = 0; index < events.length; index += 1) {
    const event = events[index]
    if (event === undefined || event === null || typeof event !== 'object') return broken(index, 'Event is missing')
    if (typeof event.orgId !== 'string' || event.orgId.length === 0) return broken(index, 'Event has no organisation')
    if (expected.orgId !== undefined && event.orgId !== expected.orgId) return broken(index, 'Event belongs to another organisation')
    if (typeof event.officerOnly !== 'boolean') return broken(index, 'Event officerOnly is not true or false')
    if (isReportEvent(event) && event.officerOnly !== true) return broken(index, 'Event about a report is not officer-only')
    const expectedSeq: number = prev === null ? 1 : prev.seq + 1
    const expectedPrev: string = prev === null ? GENESIS_HASH : prev.hash
    if (prev !== null && event.orgId !== prev.orgId) return broken(index, 'Event belongs to another organisation')
    if (event.seq !== expectedSeq) return broken(index, `Expected sequence number ${expectedSeq}`)
    if (event.prevHash !== expectedPrev) return broken(index, 'Previous hash does not match the event before it')
    let expectedHash: string
    try {
      expectedHash = computeEventHash(event.prevHash, event)
    } catch {
      return broken(index, 'Event cannot be written in canonical form')
    }
    if (event.hash !== expectedHash) return broken(index, 'Hash does not match the event content')
    if (expected.head !== undefined && event.seq === expected.head.seq && event.hash !== expected.head.hash) {
      return broken(index, 'Event does not match the known head of the chain')
    }
    prev = event
  }
  if (expected.head !== undefined && (prev === null || prev.seq < expected.head.seq)) {
    return broken(events.length, 'The chain ends before the known head')
  }
  return { ok: true, firstBrokenIndex: null, reason: null }
}

/**
 * Remove officer-only events for anyone who must not learn that a report
 * exists: agents, viewers, developers and admins. Only officer, deputy officer
 * and owner see them. The result is not a verifiable chain on its own, and it
 * must not be: sequence gaps are expected, so callers must not show `seq`,
 * `prevHash` or a count of hidden events to these roles. Use redactForRole for that.
 * Never show these roles a total taken before filtering either: count the
 * filtered array.
 */
export function filterForRole<T extends { officerOnly: boolean }>(events: readonly T[], role: ViewerRole): T[] {
  if (roleSeesOfficerOnly(role)) return [...events]
  return events.filter(visibleToEveryone)
}

/**
 * Fails closed: an event is shown to everyone only when `officerOnly` is
 * exactly `false` and neither its subject type nor its kind is about a
 * report. A row with the flag missing, null, or stored as text or a number is
 * hidden, as is a report event whose flag was wrongly cleared.
 */
function visibleToEveryone(event: { officerOnly: unknown; subjectType?: unknown; kind?: unknown }): boolean {
  return event.officerOnly === false && !isReportEvent(event)
}

export type RedactedEvent = Omit<EventRecord, 'seq' | 'prevHash' | 'hash'>

/**
 * filterForRole, then drop the chain fields for roles that had events removed,
 * so a gap in sequence numbers cannot hint that something was hidden.
 */
export function redactForRole(events: readonly EventRecord[], role: ViewerRole): Array<EventRecord | RedactedEvent> {
  if (roleSeesOfficerOnly(role)) return [...events]
  return events
    .filter(visibleToEveryone)
    .map(({ seq: _seq, prevHash: _prevHash, hash: _hash, ...rest }): RedactedEvent => rest)
}
