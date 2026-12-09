/**
 * The context an API request runs in (M14). One place, beside the other
 * actors' contexts in ../ctx-factory.ts, decides what the API client may
 * see. It is the store view of a link holder or a webhook, plus one thing an
 * agent reads and they do not: which way an officer's decision went, so a
 * deal can read `cleared` or `declined`. Then, always, maskOfficerMaterial:
 * a decision shows its direction and never its reason or kind, screenings
 * read "completed" with no matches, and ratings, checks, reports and
 * officer-only events are closed (FL-064, ER-075: no tipping off).
 *
 * The caller is the brokerage's API client (../usecases/_api.ts), a user
 * actor with the `agent` role, so every use-case applies the agent's rules:
 * own deals only, no decisions, nothing officer-only.
 */
import { OrgAccessError, type Store } from '@identlayer/core'
import { guardAccountRecords } from '../account-store'
import type { CtxBase } from '../ctx-factory'
import { guardDecidedStatus, maskOfficerMaterial, scopeStoreToOrg } from '../org-store'
import { createSystemPort } from '../system'
import { API_CLIENT_USER_ID, type Ctx } from '../usecases'

/** Decisions of this organisation, readable and never writable. maskOfficerMaterial then removes all but the direction. */
function withReadableDecisions(scoped: Store, bare: Store, orgId: string): Store {
  return {
    ...scoped,
    decisions: {
      get: async (org, id) => (org === orgId ? bare.decisions.get(org, id) : null),
      list: async (org, where) => (org === orgId ? bare.decisions.list(org, where) : []),
      append: async () => {
        throw new OrgAccessError()
      },
    },
  }
}

export function buildApiCtx(base: CtxBase, orgId: string): Ctx {
  const system = base.system ?? createSystemPort(base.store)
  const masked = maskOfficerMaterial(withReadableDecisions(scopeStoreToOrg(base.store, orgId), base.store, orgId))
  const store = guardAccountRecords(guardDecidedStatus(masked, base.store.decisions), (id) => system.emergencyState(id))
  return {
    store,
    caller: { kind: 'user', userId: API_CLIENT_USER_ID, orgId, role: 'agent', orgType: 'brokerage' },
    orgId,
    now: base.now,
    gateways: base.gateways,
    system,
    baseUrl: base.baseUrl,
    ...(base.random ? { random: base.random } : {}),
  }
}
