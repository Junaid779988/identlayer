/**
 * The store view for anyone who may not see officer-only content: agents,
 * viewers, developers, link holders and system actors.
 *
 * The bare store and scopeStoreToCaller already hide reports, filings and
 * officer-only events from them. This also hides what would give a sanctions
 * match, a rating or a written reason away through other collections:
 *
 *  - screenings read "completed" with no matches;
 *  - match decisions, risk assessments, enhanced checks, legal holds and
 *    retention events read as empty; match decisions and decisions may still be appended (the
 *    store underneath decides who may), the other three may not be written;
 *  - source of wealth is hidden, because it is asked for only when the rating
 *    is high; source of funds stays;
 *  - a decision shows which way it went, never why, and never which kind of
 *    refusal or which kind of proceed;
 *  - emergency access grants, and the access log rows of reads under them,
 *    read as absent: a grant's reason and what was read under it can name a
 *    report (./emergency-access.ts).
 *
 * Moved here from apps/compliance (src/server/org-store.ts) unchanged, so the
 * rule sits with the other store rules and is tested in core.
 */
import { OrgAccessError } from './scoped-store'
import { hideInspectionPacks } from './inspection'
import { isEmergencyRead } from './emergency-access'
import type { AccessLogRow, AppendOnlyCollection, DecisionRow, ReadableCollection, ScreeningRow, Store } from './store'

function refuse(): never {
  throw new OrgAccessError()
}

function maskScreening(row: ScreeningRow): ScreeningRow {
  return { ...row, result: 'completed', matches: [] }
}

/** A decision as an agent may see it: which way it went, never why, and never which kind of refusal. */
function maskDecision(row: DecisionRow): DecisionRow {
  const decision = row.decision === 'exit_relationship' ? 'decline' : row.decision === 'proceed_after_enhanced_checks' ? 'proceed' : row.decision
  return { ...row, decision, reason: '' }
}

/** Wrap a store so officer-only material is hidden. Put it on top of the scoped store of anyone who is not an officer, deputy or owner. */
export function maskOfficerMaterial(store: Store): Store {
  function hidden<T>(): ReadableCollection<T> {
    return { get: async () => null, list: async () => [] }
  }
  /* Inspection packs hold report material: hidden whole, with their access log rows (./inspection.ts). */
  const masked = hideInspectionPacks({
    ...store,
    screenings: {
      ...store.screenings,
      get: async (org, id) => {
        const row = await store.screenings.get(org, id)
        return row === null ? null : maskScreening(row)
      },
      list: async (org, where) => (await store.screenings.list(org, where)).map(maskScreening),
      insert: async (org, row) => maskScreening(await store.screenings.insert(org, row)),
      update: async (org, id, patch) => maskScreening(await store.screenings.update(org, id, patch)),
    },
    matchDecisions: { ...hidden(), append: store.matchDecisions.append },
    /* Source of wealth is asked for when the rating is high, so a row of it would give the rating away. Source of funds stays. */
    sourceOfFunds: {
      ...store.sourceOfFunds,
      get: async (org, id) => {
        const row = await store.sourceOfFunds.get(org, id)
        return row === null || row.kind === 'wealth' ? null : row
      },
      list: async (org, where) => (await store.sourceOfFunds.list(org, where)).filter((row) => row.kind !== 'wealth'),
    },
    riskAssessments: { ...hidden(), append: async () => refuse() },
    enhancedChecks: { ...hidden(), insert: async () => refuse(), update: async () => refuse(), remove: async () => refuse() },
    legalHolds: { ...hidden(), insert: async () => refuse(), update: async () => refuse(), remove: async () => refuse() },
    /* A retention event can be investigation_completed, inspection_completed or final_judgment: it would give an investigation away. */
    retentionEvents: { ...hidden(), insert: async () => refuse(), update: async () => refuse(), remove: async () => refuse() },
    decisions: {
      get: async (org, id) => {
        const row = await store.decisions.get(org, id)
        return row === null ? null : maskDecision(row)
      },
      list: async (org, where) => (await store.decisions.list(org, where)).map(maskDecision),
      append: store.decisions.append,
    },
    emergencyAccess: { ...hidden(), append: async () => refuse() },
  })
  const accessLog: AppendOnlyCollection<AccessLogRow> = {
    get: async (org, id) => {
      const row = await masked.accessLog.get(org, id)
      return row === null || isEmergencyRead(row) ? null : row
    },
    list: async (org, where) => (await masked.accessLog.list(org, where)).filter((row) => !isEmergencyRead(row)),
    append: async (org, row) => {
      if (isEmergencyRead(row)) refuse()
      return masked.accessLog.append(org, row)
    },
  }
  return { ...masked, accessLog }
}
