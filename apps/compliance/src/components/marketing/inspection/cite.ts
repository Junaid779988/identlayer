/**
 * Where each regulatory statement on the inspection and security pages comes
 * from (docs/site/v2/DIRECTION.md, sections 10.4 and 10.5). Message key under
 * `marketing` to the rows of docs/regulatory/requirements.json it rests on.
 * Row ids are for the build team and are never printed. cite.test.ts fails
 * if a key or a row goes missing.
 */
export const TRACE = {
  'inspection.programme.p1': ['DG-152', 'DG-108', 'DG-083'],
  'inspection.programme.notes.n1': ['DG-152'],
  'inspection.programme.notes.n2': ['DG-108'],
  'inspection.programme.notes.n3': ['DG-083'],
  'security.keep.kept': ['DG-343', 'DG-344'],
  'security.keep.notes.n1': ['DG-343'],
  'security.keep.notes.n2': ['DG-344'],
} as const satisfies Record<string, readonly string[]>
