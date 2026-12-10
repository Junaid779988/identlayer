/**
 * Where each regulatory statement on the three sector pages comes from.
 * Message key under `marketing.sectors` to rows of
 * docs/regulatory/requirements.json. Row ids are never printed. sectors.test.ts
 * fails if a key or a row disappears, or if a row is not from the document
 * its footnote names.
 */
export const TRACE = {
  'dpms.who.p1': ['DG-001'],
  'dpms.who.notes.n1': ['DG-001'],
  'dpms.scope.rule': ['ER-016', 'DP-001', 'DP-002'],
  'dpms.scope.notes.n2': ['ER-016'],
  'dpms.scope.notes.n3': ['DP-001', 'DP-002'],
  'dpms.parties.rule': ['DP-164', 'DP-115'],
  'dpms.parties.notes.n4': ['DP-164'],
  'dpms.parties.notes.n5': ['DP-115'],
  'dpms.report.rule': ['DP-192', 'DP-194', 'DP-196', 'DP-035'],
  'dpms.report.notes.n6': ['DP-192', 'DP-194', 'DP-196'],
  'dpms.report.notes.n7': ['DP-035'],
  'dpms.gold.rule': ['GS-001', 'GS-020', 'GS-028'],
  'dpms.gold.notes.n8': ['GS-001'],
  'dpms.gold.notes.n9': ['GS-020', 'GS-028'],

  'csp.who.p1': ['DG-001'],
  'csp.who.notes.n1': ['DG-001'],
  'csp.scope.rule': ['ER-019', 'TC-002'],
  'csp.scope.notes.n2': ['ER-019', 'TC-002'],
  'csp.nominees.rule': ['DG-199', 'TC-039'],
  'csp.nominees.notes.n3': ['DG-199'],
  'csp.nominees.notes.n4': ['TC-039'],
  'csp.trusts.rule': ['ER-058'],
  'csp.trusts.notes.n5': ['ER-058'],
  'csp.staff.rule': ['TC-103', 'TC-104', 'ER-075'],
  'csp.staff.notes.n6': ['TC-103', 'TC-104', 'ER-075'],

  'auditors.who.p1': ['DG-001'],
  'auditors.who.notes.n1': ['DG-001'],
  'auditors.scope.rule': ['ER-018', 'AA-004'],
  'auditors.scope.notes.n2': ['ER-018'],
  'auditors.scope.notes.n3': ['AA-004'],
  'auditors.secrecy.rule': ['FL-047', 'ER-074', 'ER-072', 'AA-075'],
  'auditors.secrecy.notes.n4': ['FL-047', 'ER-074'],
  'auditors.secrecy.notes.n5': ['ER-072'],
  'auditors.secrecy.notes.n6': ['AA-075'],
  'auditors.staff.rule': ['AA-082', 'AA-083', 'ER-075'],
  'auditors.staff.notes.n7': ['AA-082', 'AA-083', 'ER-075'],
} as const satisfies Record<string, readonly string[]>

/** The words a footnote uses for each source document (docs/regulatory/sources.json ids). The test checks each note names the documents of the rows it cites. */
export const NOTE_NAMES: Record<string, string> = {
  'dnfbp-guidelines': 'DNFBP guidelines',
  'cabinet-resolution-134-2025': 'Executive Regulations',
  'decree-law-10-2025': 'Decree-Law No. 10 of 2025',
  'dpms-supplemental': 'dealers in precious metals and stones, 2026',
  'circular-08-2021': 'Circular 08/AML/2021',
  'decree-68-2024': 'Ministerial Decree 68 of 2024',
  'gold-sourcing': 'responsible sourcing of gold',
  'tcsp-supplemental': 'trust and company service providers, 2026',
  'iaa-supplemental': 'independent accountants and auditors, 2026',
}
