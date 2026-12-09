/**
 * The system port: the few operations that need more than the acting
 * person's own rights. Each one is narrow, takes no caller-supplied authority,
 * and returns nothing an agent, buyer or developer must not learn.
 *
 * It is built over the bare store, so it lives in src/server and is handed to
 * use-cases through `ctx.system`. Pages and actions never build one: they get
 * it from getContext() (src/server/context.ts).
 *
 * In `supabase` mode the same operations become database functions that run
 * with the service role. The interface stays as it is.
 */
import {
  hashCanonical,
  type Caller,
  type IssuedFileRow,
  type LinkRow,
  type OrganisationRow,
  type ReportRow,
  type ReportRowType,
  type ShareRow,
  type Store,
  type VerificationRow,
} from '@identlayer/core'

export interface ReportDraftSpec {
  type: ReportRowType
  dealId: string | null
  partyId: string | null
  triggerRuleId: string | null
  /** ISO date the report is due, or null when the pack gives no day count. */
  dueAt: string | null
  /** Ids of the payments behind the draft, used to tell a new trigger from one already reported. */
  paymentIds: string[]
  payload: Record<string, unknown>
}

export interface SharedFile {
  share: ShareRow
  file: IssuedFileRow
  fromOrg: { id: string; name: string }
}

export interface OrganisationOverview {
  id: string
  name: string
  type: OrganisationRow['type']
  plan: string | null
  sectorPackIds: string[]
  members: number
}

export interface PublicOrganisation {
  id: string
  name: string
  accentColour: string | null
}

export interface SystemPort {
  /**
   * Make sure a draft exists for each report the engine says a deal calls
   * for. Called after a payment is recorded, by whoever recorded it, which is
   * often an agent. It therefore returns nothing at all: the caller cannot
   * tell whether a draft was created, already existed, or was not needed.
   */
  syncReportDrafts(orgId: string, specs: readonly ReportDraftSpec[], at: Date): Promise<void>
  /** Find a party link by the hash of its token, in whichever organisation holds it. */
  findLinkByTokenHash(tokenHash: string): Promise<{ orgId: string; link: LinkRow } | null>
  /** Find the verification a provider reference belongs to, for webhooks. */
  findVerification(providerReference: string): Promise<{ orgId: string; verification: VerificationRow } | null>
  /** The name and accent colour a buyer sees on a link page. Nothing else about the organisation. */
  publicOrganisation(orgId: string): Promise<PublicOrganisation | null>
  /** What kind of organisation an id names, or null when there is none. Used to check who a file may be shared with. */
  organisationType(orgId: string): Promise<OrganisationRow['type'] | null>
  /** Files other organisations have shared with this one. */
  sharesTo(orgId: string): Promise<SharedFile[]>
  /** Organisations for the platform admin: names, types, plans and member counts. No officer-only content. */
  organisationsOverview(): Promise<OrganisationOverview[]>
  /** For the status page. */
  health(): Promise<{ organisations: number; eventChainsOk: boolean }>
}

/** Reports that are open: a new trigger of the same type on the same deal updates them instead of adding another. */
function isOpen(report: ReportRow): boolean {
  return report.status !== 'filed'
}

function covers(report: ReportRow, paymentIds: readonly string[]): boolean {
  const recorded = Array.isArray(report.payload['paymentIds']) ? (report.payload['paymentIds'] as unknown[]) : []
  return paymentIds.every((id) => recorded.includes(id))
}

export function createSystemPort(store: Store): SystemPort {
  /**
   * The local store only lets someone who may see reports write one. The
   * system acts in the name of the organisation's officer, then its deputy,
   * then its owner, then a managed officer named for it. With none of them,
   * nobody could act on a draft anyway, and an officer-only event records why
   * none was created.
   */
  async function reportWriter(orgId: string): Promise<Caller | null> {
    const org = await store.organisations.get(orgId)
    if (org === null) return null
    const members = await store.memberships.list(orgId)
    for (const role of ['officer', 'deputy_officer', 'owner'] as const) {
      const member = members.find((row) => row.role === role)
      if (member) return { userId: member.userId, orgId, role, orgType: org.type }
    }
    for (const other of await store.organisations.list({ type: 'managed_service' })) {
      const assigned = (await store.managedAssignments.list(other.id, { clientOrgId: orgId })).find((row) => row.namedAsOfficer)
      if (!assigned) continue
      const membership = (await store.memberships.list(other.id, { userId: assigned.userId })).find(
        (row) => row.role === 'officer' || row.role === 'deputy_officer',
      )
      if (membership) return { userId: assigned.userId, orgId: other.id, role: membership.role, orgType: 'managed_service' }
    }
    return null
  }

  return {
    async syncReportDrafts(orgId, specs, at) {
      if (specs.length === 0) return
      const writer = await reportWriter(orgId)
      const event = (subjectType: string, subjectId: string, kind: string, summary: string, payload: unknown) =>
        store.events.append(orgId, {
          subjectType,
          subjectId,
          kind,
          actor: 'system:triggers',
          summary,
          payloadHash: hashCanonical(payload),
          at: at.toISOString(),
          officerOnly: true,
        })
      for (const spec of specs) {
        const subject = spec.dealId ?? spec.partyId ?? orgId
        if (writer === null) {
          await event('report', subject, 'report.draft_not_created', `A ${spec.type} draft is needed but no officer is named for this organisation`, spec)
          continue
        }
        const existing = (await store.reports.list(writer, orgId, { type: spec.type })).filter(
          (report) => report.dealId === spec.dealId && report.partyId === spec.partyId,
        )
        const open = existing.find(isOpen)
        if (open) {
          if (covers(open, spec.paymentIds)) continue
          await store.reports.update(writer, orgId, open.id, {
            payload: { ...spec.payload, paymentIds: spec.paymentIds },
            dueAt: spec.dueAt ?? open.dueAt,
            /* New facts put a ready report back to draft, so the officer reads it again before filing. */
            status: 'draft',
          })
          await event('report', open.id, 'report.draft_updated', `${spec.type} draft updated after a new payment`, spec)
          continue
        }
        if (existing.some((report) => covers(report, spec.paymentIds))) continue
        const created = await store.reports.insert(writer, orgId, {
          type: spec.type,
          dealId: spec.dealId,
          partyId: spec.partyId,
          status: 'draft',
          triggerRuleId: spec.triggerRuleId,
          dueAt: spec.dueAt,
          holdUntil: null,
          goamlReference: null,
          filedBy: null,
          filedAt: null,
          payload: { ...spec.payload, paymentIds: spec.paymentIds },
        })
        await event('report', created.id, 'report.draft_created', `${spec.type} draft created from the recorded payments`, spec)
      }
    },

    async findLinkByTokenHash(tokenHash) {
      for (const org of await store.organisations.list()) {
        const [link] = await store.links.list(org.id, { tokenHash })
        if (link) return { orgId: org.id, link }
      }
      return null
    },

    async findVerification(providerReference) {
      for (const org of await store.organisations.list()) {
        const [verification] = await store.verifications.list(org.id, { providerReference })
        if (verification) return { orgId: org.id, verification }
      }
      return null
    },

    async publicOrganisation(orgId) {
      const org = await store.organisations.get(orgId)
      if (org === null) return null
      return { id: org.id, name: org.name, accentColour: org.branding.accentColour ?? null }
    },

    async organisationType(orgId) {
      return (await store.organisations.get(orgId))?.type ?? null
    },

    async sharesTo(orgId) {
      const found: SharedFile[] = []
      for (const org of await store.organisations.list()) {
        if (org.id === orgId) continue
        for (const share of await store.shares.list(org.id, { toOrgId: orgId })) {
          const file = await store.files.get(org.id, share.fileId)
          if (file) found.push({ share, file, fromOrg: { id: org.id, name: org.name } })
        }
      }
      return found.sort((a, b) => (a.share.createdAt < b.share.createdAt ? 1 : -1))
    },

    async organisationsOverview() {
      const overview: OrganisationOverview[] = []
      for (const org of await store.organisations.list()) {
        overview.push({
          id: org.id,
          name: org.name,
          type: org.type,
          plan: org.plan,
          sectorPackIds: [...org.sectorPackIds],
          members: (await store.memberships.list(org.id)).length,
        })
      }
      return overview.sort((a, b) => a.name.localeCompare(b.name))
    },

    async health() {
      const orgs = await store.organisations.list()
      let ok = true
      for (const org of orgs) ok = ok && (await store.events.verify(org.id)).ok
      return { organisations: orgs.length, eventChainsOk: ok }
    },
  }
}
