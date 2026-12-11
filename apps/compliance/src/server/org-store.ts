/**
 * Store views for actors who are not signed-in members.
 *
 * `scopeStoreToOrg` is for link holders and system actors (webhooks, jobs).
 * It fixes the organisation, refuses every other one, and closes everything
 * that needs an officer: no decisions, no match decisions, no reports, no
 * event history. Signed-in people use scopeStoreToCaller from
 * @identlayer/core instead.
 *
 * `maskOfficerMaterial` (now in @identlayer/core, platform/officer-mask.ts,
 * and re-exported here) goes on top of the scoped store of anyone who may not
 * see officer-only content. Link holders and system actors get it too.
 *
 * `guardDecidedStatus` goes on every store a use-case receives. A deal or a
 * party reads "cleared" or "declined" only when an officer's decision says
 * so: the write is refused unless the latest recorded decision on that deal
 * or party went the same way (ground rule 1, in the data layer).
 */
import {
  OrgAccessError,
  ReportAccessError,
  type AppendOnlyCollection,
  type DecisionsCollection,
  type MutableCollection,
  type ReadableCollection,
  type Store,
} from '@identlayer/core'

export { maskOfficerMaterial } from '@identlayer/core'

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
    files: { get: async () => null, list: async () => [], append: async () => refuse() },
    shares: { get: async () => null, list: async () => [], append: async () => refuse() },
    accessLog: closed(),
    retentionEvents: closed(),
    legalHolds: closed(),
    emergencyAccess: closed(),
  }
}

const DECIDED_STATUSES: Record<string, readonly string[]> = {
  cleared: ['proceed', 'proceed_after_enhanced_checks'],
  declined: ['decline', 'exit_relationship'],
}

/**
 * Refuses `status: 'cleared'` or `'declined'` on a deal or a party unless the
 * latest decision recorded for it went that way. `decisions` is read from the
 * bare store, because some actors' own view of decisions is closed.
 */
export function guardDecidedStatus(store: Store, decisions: Pick<DecisionsCollection, 'list'>): Store {
  function guarded<T extends { status: string }>(subjectType: 'deal' | 'party', inner: MutableCollection<T>): MutableCollection<T> {
    return {
      ...inner,
      async insert(org, row) {
        if (Object.hasOwn(DECIDED_STATUSES, (row as { status?: unknown }).status as string)) refuse()
        return inner.insert(org, row)
      },
      async update(org, id, patch) {
        const status = (patch as { status?: unknown }).status
        if (typeof status === 'string' && Object.hasOwn(DECIDED_STATUSES, status)) {
          const rows = await decisions.list(org, { subjectType, subjectId: id })
          const latest = [...rows].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))[0]
          if (latest === undefined || !DECIDED_STATUSES[status]?.includes(latest.decision)) refuse()
        }
        return inner.update(org, id, patch)
      },
    }
  }
  return { ...store, deals: guarded('deal', store.deals), parties: guarded('party', store.parties) }
}
