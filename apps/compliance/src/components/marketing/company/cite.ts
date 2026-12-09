/**
 * Where each regulatory statement on pricing, about, contact and the legal
 * drafts comes from (docs/site/v2/DIRECTION.md, sections 10.6 to 10.11).
 * Message key under `marketing` to the rows of
 * docs/regulatory/requirements.json it rests on. Row ids are for the build
 * team and are never printed. cite.test.ts fails if a key or a row goes
 * missing.
 */
export const TRACE = {
  'pricing.lede': ['CR-004', 'CR-005', 'CR-008', 'ER-099', 'ER-100'],
  'pricing.notes.n1': ['CR-004', 'CR-005', 'CR-008'],
  'pricing.notes.n2': ['ER-099', 'ER-100'],
  'legal.privacy.sections.howLong.body': ['ER-099', 'ER-100'],
  'legal.privacy.notes.n1': ['ER-099', 'ER-100'],
} as const satisfies Record<string, readonly string[]>
