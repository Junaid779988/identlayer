/**
 * Where each regulatory statement on the home page comes from
 * (docs/site/v2/DIRECTION.md, section 11).
 *
 * `TRACE` maps a message key under `marketing.home` to the rows of
 * docs/regulatory/requirements.json it rests on. Row ids are for the build
 * team and are never printed. trace.test.ts fails if a key or a row goes
 * missing, so a statement cannot outlive its source.
 *
 * `CITE` holds the names of instruments and amounts the messages print as
 * placeholders. Instrument names are Title Case, which the message files'
 * sentence-case check rejects, and the cash line comes from the real estate
 * pack itself, so the site and the engine cannot disagree about it.
 */
import { REAR_CASH_THRESHOLD_AED } from '@identlayer/core'
import { formatNumber } from '@/i18n/format'

export const CITE = {
  cr134: 'Cabinet Resolution No. 134 of 2025',
  circular: 'Ministry Circular No. 5 of 2022',
  fiu: 'Financial Intelligence Unit',
  line: formatNumber(REAR_CASH_THRESHOLD_AED),
} as const

export const TRACE = {
  'files.p2': ['ER-038', 'ER-055', 'RE-030', 'ER-099', 'ER-100'],
  'files.notes.n1': ['ER-038'],
  'files.notes.n2': ['ER-055'],
  'files.notes.n3': ['RE-030'],
  'files.notes.n4': ['ER-099', 'ER-100'],
  'owners.body': ['ER-055'],
  'cash.title': ['CR-004', 'CR-005'],
  'cash.p1': ['CR-004', 'CR-005', 'CR-010', 'CR-008'],
  'cash.notes.n5': ['CR-004', 'CR-005', 'CR-010'],
  'cash.notes.n6': ['CR-008'],
  'cash.capOver': ['CR-004', 'CR-005'],
  'decide.p1': ['ER-093'],
  'decide.notes.n7': ['ER-093'],
  'record.notes.n4': ['ER-099', 'ER-100'],
  'readers.body': ['FL-058'],
  'readers.notes.n8': ['FL-058'],
} as const satisfies Record<string, readonly string[]>
