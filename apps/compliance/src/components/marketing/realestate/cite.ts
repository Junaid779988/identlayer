/**
 * Where each regulatory statement on /real-estate comes from
 * (docs/site/v2/DIRECTION.md, section 10.2). Message key under
 * `marketing.realEstate` to rows of docs/regulatory/requirements.json. Row
 * ids are never printed. cite.test.ts fails if a key or a row disappears.
 */
export const TRACE = {
  'who.p1': ['DG-001', 'RE-009'],
  'who.notes.n1': ['DG-001', 'RE-009'],
  'buyer.rule': ['RE-015', 'DG-192'],
  'buyer.notes.n2': ['RE-015', 'DG-192'],
  'owners.rule': ['DG-177', 'DG-178', 'DG-202', 'DG-203'],
  'owners.notes.n3': ['DG-177', 'DG-178', 'DG-202', 'DG-203'],
  'owners.below': ['DG-177'],
  'funds.rule': ['RE-030', 'RE-073'],
  'funds.notes.n4': ['RE-030', 'RE-073'],
  'screening.rule': ['RE-026', 'RE-052', 'TF-015'],
  'screening.notes.n5': ['RE-026', 'RE-052'],
  'screening.notes.n6': ['TF-015'],
  'report.rule': ['RE-112', 'RE-113', 'RE-114', 'CR-004', 'CR-005', 'CR-008', 'CR-010'],
  'report.does': ['CR-010'],
  'report.notes.n7': ['RE-112', 'RE-113', 'RE-114', 'CR-010'],
  'report.alt': ['CR-004', 'CR-005', 'CR-008', 'RE-114'],
  'kept.rule': ['DG-343', 'ER-100'],
  'kept.notes.n8': ['DG-343', 'ER-100'],
  'kept.alt': ['DG-343', 'ER-100'],
} as const satisfies Record<string, readonly string[]>
