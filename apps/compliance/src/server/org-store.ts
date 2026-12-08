/**
 * Store views for actors who are not signed-in members.
 *
 * `scopeStoreToOrg` is for link holders and system actors (webhooks, jobs).
 * It fixes the organisation, refuses every other one, and closes everything
 * that needs an officer: no decisions, no match decisions, no reports, no
 * event history. Signed-in people use scopeStoreToCaller from
 * @identlayer/core instead.
 *
 * `maskOfficerMaterial` goes on top of the scoped store of anyone who may not
 * see officer-only content. Core already hides reports, filings and
 * officer-only events from them. This also hides what would give a sanctions
 * match or a written reason away through other collections: screening
 * matches, match decisions, risk assessments, enhanced checks, legal holds
 * and the wording of decisions.
 */
import {
  OrgAccessError,
  ReportAccessError,
  type AppendOnlyCollection,
  type DecisionRow,
  type MutableCollection,
  type ReadableCollection,
  type ScreeningRow,
  type Store,
} from '@identlayer/core'

function refuse(): never {
  throw new OrgAccessError()
}

export function scopeStoreToOrg(store: Store, orgId: string): Store {
  const ok = (candidate: string): boolean => candidate === orgId

  function readable<T>(inner: ReadableCollection<T>): ReadableCollection<T> {
    return {
      get: async (org, id) => (ok(org) ? inner.get(org, id) : null),
      list: async (org, where) => (ok(org) ? inner.list(org, where) : []),
    }
  }
  function mutable<T>(inner: MutableCollection<T>): MutableCollection<T> {
    return {
      ...readable(inner),
      insert: async (org, row) => (ok(org) ? inner.insert(org, row) : refuse()),
      update: async (org, id, patch) => (ok(org) ? inner.update(org, id, patch) : refuse()),
      remove: async () => refuse(),
    }
  }
  function appendOnly<T>(inner: AppendOnlyCollection<T>): AppendOnlyCollection<T> {
    return { ...readable(inner), append: async (org, row) => (ok(org) ? inner.append(org, row) : refuse()) }
  }
  function closed<T>(): MutableCollection<T> & AppendOnlyCollection<T> {
    return {
      get: async () => null,
      list: async () => [],
      insert: async () => refuse(),
      update: async () => refuse(),
      remove: async () => refuse(),
      append: async () => refuse(),
    }
  }

  return {
    organisations: {
      get: async (id) => (ok(id) ? store.organisations.get(id) : null),
      list: async () => [],
      insert: async () => refuse(),
      update: async () => refuse(),
    },
    memberships: closed(),
    managedAssignments: closed(),
    officerApprovals: closed(),
    parties: mutable(store.parties),
    partyLinks: mutable(store.partyLinks),
    deals: mutable(store.deals),
    dealParties: mutable(store.dealParties),
    payments: mutable(store.payments),
    links: mutable(store.links),
    verifications: mutable(store.verifications),
    screenings: mutable(store.screenings),
    matchDecisions: closed(),
    sourceOfFunds: mutable(store.sourceOfFunds),
    riskAssessments: appendOnly(store.riskAssessments),
    enhancedChecks: closed(),
    decisions: { get: async () => null, list: async () => [], append: async () => refuse() },
    reports: {
      get: async () => null,
      list: async () => [],
      insert: async () => {
        throw new ReportAccessError()
      },
      update: async () => {
        throw new ReportAccessError()
      },
    },
    reportFilings: {
      list: async () => [],
      append: async () => {
        throw new ReportAccessError()
      },
    },
    events: {
      append: async (org, event) => (ok(org) ? store.events.append(org, event) : refuse()),
      list: async () => [],
      verify: async () => refuse(),
    },
    files: closed(),
    shares: closed(),
    accessLog: closed(),
    retentionEvents: closed(),
    legalHolds: closed(),
  }
}

function maskScreening(row: ScreeningRow): ScreeningRow {
  return { ...row, result: 'completed', matches: [] }
}

/** A decision as an agent may see it: which way it went, never why, and never which kind of refusal. */
function maskDecision(row: DecisionRow): DecisionRow {
  const decision = row.decision === 'exit_relationship' ? 'decline' : row.decision === 'proceed_after_enhanced_checks' ? 'proceed' : row.decision
  return { ...row, decision, reason: '' }
}

export function maskOfficerMaterial(store: Store): Store {
  function hidden<T>(): ReadableCollection<T> {
    return { get: async () => null, list: async () => [] }
  }
  return {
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
    riskAssessments: { ...hidden(), append: async () => refuse() },
    enhancedChecks: { ...hidden(), insert: async () => refuse(), update: async () => refuse(), remove: async () => refuse() },
    legalHolds: { ...hidden(), insert: async () => refuse(), update: async () => refuse(), remove: async () => refuse() },
    decisions: {
      get: async (org, id) => {
        const row = await store.decisions.get(org, id)
        return row === null ? null : maskDecision(row)
      },
      list: async (org, where) => (await store.decisions.list(org, where)).map(maskDecision),
      append: store.decisions.append,
    },
  }
}
