// retentionUntil: how long a record must be kept, from the pack's rule.

import type { RetentionEventKind, RuleSource, SectorPack } from '../sectors/types'
import { addYears, laterDate, parseIsoDate } from './businessDays'
import { assertBuilt } from './guard'
import type { IsoDate } from './types'

export interface RetentionEvent {
  kind: RetentionEventKind
  occurredOn: IsoDate
}

export interface RetentionRecord {
  events: RetentionEvent[]
  /** A later date an authority has required, when there is one. */
  extendedUntil?: IsoDate
}

export interface RetentionResult {
  /** Null while no event that starts the period has happened. The record must then be kept. */
  retainUntil: IsoDate | null
  /** The event the period runs from: the latest one. */
  basis: RetentionEvent | null
  explanation: string
  source: RuleSource
}

/**
 * The pack's period counted from the latest of the record's events. Recompute
 * whenever an event is added: a later inspection or judgment moves the date.
 * Events of a kind the pack does not list are ignored.
 */
export function retentionUntil(record: RetentionRecord, pack: SectorPack): RetentionResult {
  assertBuilt(pack)
  const rule = pack.retention
  if (!rule) throw new Error(`Sector pack ${pack.id} has no retention rule`)

  const kinds = new Set(rule.events.map((event) => event.kind))
  let basis: RetentionEvent | null = null
  for (const event of record.events) {
    if (!kinds.has(event.kind)) continue
    if (basis === null || parseIsoDate(event.occurredOn).getTime() > parseIsoDate(basis.occurredOn).getTime()) basis = event
  }

  if (basis === null) {
    return {
      retainUntil: null,
      basis: null,
      explanation: 'None of the events that start the retention period has happened yet. Keep the record.',
      source: rule.source,
    }
  }

  const fromRule = addYears(basis.occurredOn, rule.years)
  const label = rule.events.find((event) => event.kind === basis?.kind)?.text ?? basis.kind
  if (record.extendedUntil && laterDate(record.extendedUntil, fromRule) === record.extendedUntil && record.extendedUntil !== fromRule) {
    return {
      retainUntil: record.extendedUntil,
      basis,
      explanation: `An authority has required the record to be kept until ${record.extendedUntil}, later than the ${rule.years} years that end on ${fromRule}.`,
      source: rule.extension?.source ?? rule.source,
    }
  }
  return {
    retainUntil: fromRule,
    basis,
    explanation: `Keep until ${fromRule}: ${rule.years} years from the latest event on ${basis.occurredOn}. ${label}`,
    source: rule.source,
  }
}
