/**
 * Where every regulatory statement on the sector pages comes from.
 *
 * Keys are message keys under `marketing` in src/messages/en/marketing.json;
 * values are rows of docs/regulatory/requirements.json (see
 * docs/REGULATORY_MAP.md). Row ids are for the build team and are not printed
 * on the page. trace.test.ts fails if a key or a row goes missing, so a
 * statement cannot outlive its source.
 *
 * Words the pages take straight from a sector pack (the three report
 * triggers, the retention events, check names, document titles) are not
 * listed here: the pack carries their sources and its own tests pin them.
 */
export const TRACE = {
  'realEstate.who.scope': ['ER-015'],
  'realEstate.who.supervisor': ['DG-001', 'RE-009'],
  'realEstate.who.pack': ['DG-001'],
  'realEstate.asks.identity.rule': ['RE-015', 'DG-192', 'ER-051'],
  'realEstate.asks.owners.rule': ['DG-202', 'DG-177', 'DG-178', 'ER-055', 'ER-057'],
  'realEstate.asks.funds.rule': ['RE-030', 'ER-029', 'ER-067'],
  'realEstate.asks.screening.rule': ['RE-026', 'RE-052', 'TF-015'],
  'realEstate.asks.screening.does': ['TF-015'],
  'realEstate.report.lead': ['RE-112', 'RE-113', 'RE-114', 'CR-004', 'CR-008'],
  'realEstate.report.triggers.rear_cash': ['RE-112', 'CR-004'],
  'realEstate.report.triggers.rear_virtual_asset_payment': ['RE-113', 'CR-008'],
  'realEstate.report.triggers.rear_virtual_asset_conversion': ['RE-114'],
  'realEstate.report.after': ['SR-064'],
  'realEstate.kept.title': ['ER-100', 'DG-343'],
  'realEstate.kept.body': ['ER-100', 'DG-343'],
  'sectorPage.where.supervisor': ['DG-001'],
} as const satisfies Record<string, readonly string[]>

/**
 * Statements that rest on what the sources do not say, with the open question
 * in docs/OPEN_QUESTIONS.md that records it.
 */
export const TRACE_OPEN = {
  'realEstate.report.deadline': 4,
} as const
