/**
 * Two account rules, held in the store every use-case receives (not only in
 * the page and action gates):
 *
 *  1. The platform's records are the platform's. Nobody acting inside an
 *     organisation can write an officer approval that is already approved,
 *     or the events that only the platform writes (an approval accepted or
 *     returned, a suspension, read only, a reinstatement). Those go through
 *     the system port, on the bare store.
 *  2. The emergency switch. While an organisation is read only, nothing is
 *     written to it; while it is suspended, nothing is written to it either,
 *     and the refusal says nothing more than "not permitted". This holds for
 *     a signed-in person, a link holder and a webhook alike. Logging a read
 *     of a shared file is part of reading, so it stays open while read only.
 *
 * Reading a suspended organisation is closed where a context is made
 * (getPageContext, getLinkContext in ./context.ts).
 */
import { approvedRowId, EMERGENCY_EVENT, OFFICER_APPROVAL_EVENT, OrgAccessError, type OrganisationEmergencyState, type Store } from '@identlayer/core'
import { UseCaseError } from './usecases/_ctx'

/** What a person reads when the platform has set their organisation to read only. Plain words. */
export const READ_ONLY_REFUSAL = 'This organisation is read only for now. The platform team has paused changes. Nothing was saved.'

const PLATFORM_ONLY_KINDS = new Set<string>([OFFICER_APPROVAL_EVENT.approved, ...Object.values(EMERGENCY_EVENT)])

function platformOnlyKind(kind: string): boolean {
  /* An emergency access grant writes its own event, through the store (and the database trigger). Nobody appends one by hand. */
  return PLATFORM_ONLY_KINDS.has(kind) || kind.startsWith(OFFICER_APPROVAL_EVENT.returnedPrefix) || kind.startsWith('emergency_access.')
}

type StateOf = (orgId: string) => Promise<OrganisationEmergencyState>

const WRITES = new Set(['insert', 'update', 'remove', 'append'])

/** The organisation a call writes to: the first string argument (the caller comes first on decisions and reports). */
function orgArgument(args: unknown[]): string | null {
  for (const arg of args.slice(0, 2)) if (typeof arg === 'string') return arg
  return null
}

export function guardAccountRecords(store: Store, stateOf: StateOf): Store {
  async function refuseInEmergency(orgId: string | null, collection: string): Promise<void> {
    if (orgId === null) return
    const state = await stateOf(orgId)
    if (state === 'active') return
    if (state === 'read_only') {
      if (collection === 'accessLog') return
      throw new UseCaseError('blocked', 'Read only', [READ_ONLY_REFUSAL])
    }
    throw new UseCaseError('not_permitted', 'Not permitted')
  }

  const guarded: Record<string, unknown> = {}
  for (const [name, collection] of Object.entries(store) as [string, Record<string, unknown>][]) {
    const wrapped: Record<string, unknown> = { ...collection }
    for (const [method, fn] of Object.entries(collection)) {
      if (typeof fn !== 'function' || !WRITES.has(method)) continue
      wrapped[method] = async (...args: unknown[]) => {
        await refuseInEmergency(orgArgument(args), name)
        return (fn as (...inner: unknown[]) => unknown).apply(collection, args)
      }
    }
    guarded[name] = wrapped
  }

  const result = guarded as unknown as Store
  const officerApprovals = result.officerApprovals
  const events = result.events
  return {
    ...result,
    officerApprovals: {
      ...officerApprovals,
      async append(orgId, row) {
        if (row.approvedAt !== null) throw new OrgAccessError()
        /* Nor may it take the id the platform's approval of an earlier upload will use. */
        if ((await officerApprovals.list(orgId)).some((earlier) => approvedRowId(earlier.id) === row.id)) throw new OrgAccessError()
        return officerApprovals.append(orgId, row)
      },
    },
    events: {
      ...events,
      async append(orgId, event) {
        /* Nor an event about a grant, whatever its kind, as the database refuses (events_insert, 20261209140000_emergency_access_reads.sql). */
        if (platformOnlyKind(event.kind) || event.subjectType === 'emergency_access') throw new OrgAccessError()
        return events.append(orgId, event)
      },
    },
  }
}
