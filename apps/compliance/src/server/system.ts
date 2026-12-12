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
  compareRescreen,
  fileNumberFor,
  hashCanonical,
  latestVerification,
  PARTY_COUNTRY_RECORDED_EVENT,
  type PartyCountries,
  providerScreeningIsStale,
  type CandidateMatch,
  type Caller,
  type IssuedFileRow,
  type LinkRow,
  type OrganisationRow,
  type ReportRow,
  type ReportRowType,
  type RiskAssessmentRow,
  type ScreeningRow,
  type ShareRow,
  type Store,
  type VerificationRow,
} from '@identlayer/core'
import { createAccountSystem, developerStanding, refuseUnlessActive, type AccountSystemPort } from './system-account'
import { decidersFor } from './deciders'
import { BeneficiaryClassRecordedError, isClassRecordedRefusal } from './beneficiary-class'
import { PartyCountryMovedError } from './party-country'

/** What recordOwnerLink writes: who caused it, the summary and the hash of ownerLinkedPayload. */
export interface OwnerLinkEvent {
  actor: string
  summary: string
  payloadHash: string
  at: string
}

/**
 * The officer-only event that a stored rating went stale against the
 * high-risk country list (ratings pass, 11 December 2026). `payloadHash` is
 * the hash of `{ riskAssessmentId, reason }`, so it names the rating: the
 * record holds at most one per rating.
 */
export interface StaleRatingEvent {
  /** A party's rating (a customer, a client, a supplier) or a programme record's (a business risk sign-off, by its row id). */
  subjectType: 'party' | 'programme'
  subjectId: string
  actor: string
  summary: string
  payloadHash: string
  /** Other payload hashes that mean the same stale rating is already on record (the ratings pass's key, staleRatingKeysOnRecord in usecases/_countries.ts). Never written. */
  alsoRecordedAs?: readonly string[]
  at: string
}

export const STALE_RATING_EVENT = 'risk.reassessment_needed'

/** What recordBeneficiaryClass writes with the class: who recorded it, the summary and the hash of its payload. */
export interface BeneficiaryClassEvent {
  actor: string
  summary: string
  payloadHash: string
  at: string
}

export const BENEFICIARY_CLASS_EVENT = 'arrangement.beneficiary_class_recorded'

/** What recordPartyCountries writes with the countries: who set them, the summary that keeps the earlier values, and the hash of the change. */
export interface PartyCountryEvent {
  actor: string
  summary: string
  payloadHash: string
  at: string
}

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

export interface ProviderScreeningRefresh {
  partyId: string
  provider: string
  /** Pack lists the provider's answer covers, each stored as its own row with no candidate. */
  listsCovered: string[]
  /** The provider's own list id (`provider:<name>`), where every candidate is filed. */
  listId: string
  listVersionHash: string
  matches: CandidateMatch[]
  /** Why the provider was asked again: a review result or ongoing monitoring. */
  reason: 'review' | 'ongoing_aml'
  /** When the answer was read from the provider, its version (ScreeningRow.providerObservedAt). Null when the provider gives none. */
  observedAt: string | null
  /** `system:<name>` or a person's id, for the events. */
  actor: string
  at: Date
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
  /** Where the brokerage's logo is stored (workspaceSettings.ts), or null. Read back only through brandingLogo. */
  logoPath: string | null
  /** The organisation's settings as stored. Read through resolveWorkspaceSettings in core. */
  settings: Record<string, unknown>
}

export interface SystemPort extends AccountSystemPort {
  /**
   * Make sure a draft exists for each report the engine says a deal calls
   * for. Called after a payment is recorded, by whoever recorded it, which is
   * often an agent. It therefore returns nothing at all: the caller cannot
   * tell whether a draft was created, already existed, or was not needed.
   */
  syncReportDrafts(orgId: string, specs: readonly ReportDraftSpec[], at: Date): Promise<void>
  /** Find a party link by the hash of its token, in whichever organisation holds it. */
  findLinkByTokenHash(tokenHash: string): Promise<{ orgId: string; link: LinkRow } | null>
  /** Find the newest verification a provider reference belongs to, for webhooks. */
  findVerification(providerReference: string): Promise<{ orgId: string; verification: VerificationRow } | null>
  /** The name and accent colour a buyer sees on a link page. Nothing else about the organisation. */
  publicOrganisation(orgId: string): Promise<PublicOrganisation | null>
  /** Whether a party gave this consent through its own link. Yes or no only: the link flow reads it, and the event history stays closed to link holders. */
  /**
   * The payload hashes of the `verification.owner_linked` events on a company,
   * read as the organisation's officer (officerReader: someone who may
   * decide for it now, core decidersOf). Only hashes: the owner-link
   * write checks it under the organisation's lock so a link is recorded once
   * whoever writes it, a link holder who reads no events included (review of
   * the sumsub pass, 10 December 2026: Sumsub's companyStructureChanged
   * webhook for our own link call could land between the call and the link
   * holder's write, and the link holder could not see the webhook's
   * officer-only event). Nobody is told what it found.
   *
   * `null` when the organisation has no officer: the events are officer-only,
   * so nobody else is read as, the owner included (owner links pass, 10
   * December 2026; before, the owner was read as, who under row-level security
   * reads no officer-only event outside a brokerage, so a recorded link could
   * be written again). A caller defers, as the companyStructureChanged
   * webhook does (`deferred_no_officer`, question 246): the record is the
   * pending reconcile, run the moment a first officer is named.
   */
  ownerLinkHashes(orgId: string, companyId: string): Promise<string[] | null>
  /**
   * The one write of a `verification.owner_linked` event (owner links pass,
   * 10 December 2026). Always officer-only, as the companyStructureChanged
   * webhook writes its links: every path that records an owner link (a link
   * holder's check, an officer's retry, "Screen again" on the console or the
   * desk, the daily job, the first officer's run, the webhook) comes here
   * through recordOwnerLinkOnce (usecases/_providerOwners.ts). Inside one
   * transaction under the organisation's lock: the company's link hashes are
   * read as the officer and the event is written only when the record does
   * not hold `payloadHash`. With no officer it writes nothing and answers
   * `deferred_no_officer`. Refused, like every write, while the platform
   * holds the organisation (question 246).
   */
  recordOwnerLink(orgId: string, companyId: string, event: OwnerLinkEvent): Promise<'recorded' | 'already_recorded' | 'deferred_no_officer'>
  /**
   * The one write of a `risk.reassessment_needed` event (ratings pass, 11
   * December 2026): a stored rating found on read to need a new assessment
   * because of the high-risk country list. Officer-only and append-only,
   * written by the system (`event.actor`), never as whoever happened to read.
   * Like recordOwnerLink: inside one transaction under the organisation's
   * lock, the subject's events of this kind are read as the officer and the
   * event is written only when none carries `payloadHash`, so two readers at
   * once write it once. With no officer it writes nothing and answers
   * `deferred_no_officer`. Refused, like every write, while the platform
   * holds the organisation.
   */
  recordStaleRating(orgId: string, event: StaleRatingEvent): Promise<'recorded' | 'already_recorded' | 'deferred_no_officer'>
  /**
   * The one write of a trust's class of beneficiaries (ER-058; trusts on
   * every surface pass, 11 December 2026): the column and its
   * `arrangement.beneficiary_class_recorded` event in one transaction, as the
   * server. Signed-in people may not write the column themselves
   * (20261211233100_trust_class_writes.sql revokes their grant), so the class
   * never reaches the record without its event. The use case
   * (recordBeneficiaryClass) decides who may write it first. Throws
   * BeneficiaryClassRecordedError when a class is already recorded, including
   * for the losing side of two sends at once. Refused, like every write,
   * while the platform holds the organisation.
   */
  recordBeneficiaryClass(orgId: string, partyId: string, beneficiaryClass: string, event: BeneficiaryClassEvent): Promise<void>
  /**
   * The one write of a party's countries after it was recorded (countries
   * pass, 11 December 2026): the two columns and their
   * `party.country_recorded` event (core PARTY_COUNTRY_RECORDED_EVENT) in one
   * transaction, as the server. Signed-in people may not update the columns
   * themselves (20261211262000_party_country_writes.sql revokes their grant),
   * so a country never changes without its event, whose summary keeps the
   * earlier value. The use case (recordPartyCountry) decides who may write and
   * what changes first; `expected` is the row as it read it, and a row that
   * changed in between is refused with PartyCountryMovedError rather than
   * overwritten. Refused, like every write, while the platform holds the
   * organisation.
   */
  recordPartyCountries(orgId: string, partyId: string, expected: PartyCountries, next: PartyCountries, event: PartyCountryEvent): Promise<void>
  /**
   * A party's stored ratings, read by the server for recordPartyCountry only
   * (countries pass): a link holder's own store never reads ratings, yet a
   * country the holder corrects must still mark the newest rating as needing
   * a new assessment. Never returned to the caller of the use case.
   */
  ratingsOfParty(orgId: string, partyId: string): Promise<RiskAssessmentRow[]>
  consentRecorded(orgId: string, partyId: string, kind: 'checks' | 'share_with_developer'): Promise<boolean>
  /**
   * Whether the organisation has someone the system reads consents and
   * shared files as (officerReader: someone who may decide for it now, core
   * decidersOf; officers pass). Yes or no only, no name (doors pass, 11 December 2026):
   * with none, a link holder's consent reads as not given (question 265), so
   * the screens that send links say so first.
   */
  officerNamed(orgId: string): Promise<boolean>
  /** What kind of organisation an id names, or null when there is none. Used to check who a file may be shared with. */
  organisationType(orgId: string): Promise<OrganisationRow['type'] | null>
  /** Files other organisations have shared with this one. A share the brokerage has withdrawn is left out. */
  sharesTo(orgId: string): Promise<SharedFile[]>
  /**
   * Issued files in any organisation, found by root hash, by file number, or
   * by what they were issued about. For verifying a file and for reading one
   * that was shared: the use-case decides what of it anyone sees.
   */
  findIssuedFiles(query: { rootHash?: string; fileNumber?: string; kind?: string; subjectId?: string; orgId?: string }): Promise<Array<{ fromOrg: { id: string; name: string }; file: IssuedFileRow }>>
  /** The developer organisations a brokerage can share a buyer file with: ids and names only. */
  /** Developer organisations a brokerage may share a buyer file with: not those that made themselves through sign-up (open question 144). */
  developerOrganisations(): Promise<Array<{ id: string; name: string }>>
  /** Organisations for the platform admin: names, types, plans and member counts. No officer-only content. */
  organisationsOverview(): Promise<OrganisationOverview[]>
  /** For the status page. */
  health(): Promise<{ organisations: number; eventChainsOk: boolean }>
  /**
   * Store one screening result for a party the use-case has already looked up
   * for the person asking (partyFor). Screening rows hold what a provider or
   * a list snapshot answered, so they are written by the server, never by a
   * person (in supabase mode only the service role may insert them, under
   * row-level security). Returns nothing: whoever triggered the screening, an
   * agent included, learns nothing from it. Refused for a party that is not
   * in the organisation.
   */
  recordScreening(orgId: string, row: Pick<ScreeningRow, 'partyId' | 'listId' | 'listVersionHash' | 'result' | 'matches' | 'providerObservedAt'>): Promise<void>
  /**
   * Store the provider's screening again after the provider said something
   * changed (a review result, or ongoing monitoring), for a party the
   * use-case has already looked up. Sets the new candidates against the last
   * screening on the provider's own list and the match decisions on record
   * (core's compareRescreen), writes one row per list, and appends officer-only
   * events: `screening.provider_refreshed` always, `screening.possible_match`
   * for a first screening with candidates, and `screening.monitoring_alert`
   * when a later one brings a new candidate or a changed entry. It decides
   * nothing, and the webhook that prompted it answers the same either way.
   *
   * Answers `superseded`, writing no row and no alert, when a newer answer
   * from the provider is already kept for the party (two refreshes at the
   * same moment): the newer answer stands. The store refuses the older one
   * too (StaleProviderScreeningError), for the race this check cannot see.
   */
  recordProviderScreeningRefresh(orgId: string, input: ProviderScreeningRefresh): Promise<'recorded' | 'superseded'>
  /**
   * Store the start of an identity check, and the provider's reference on the
   * party, for a party the use-case has already looked up for the person
   * asking (partyFor). Like a screening, a check row holds what the provider
   * answered, so the server writes it, never a person: in supabase mode
   * nobody signed in may insert a verification or set a party's provider
   * reference, so nobody can write a passed check for themselves. Returns the
   * new row's id only. Refused while the platform team holds the
   * organisation, and for a party that is not in it.
   */
  recordVerificationStart(orgId: string, row: Pick<VerificationRow, 'partyId' | 'provider' | 'providerReference' | 'level'>): Promise<{ id: string }>
  /**
   * Store the provider's answer on a check the use-case has already read for
   * the person asking. The same rules as recordVerificationStart.
   */
  recordVerificationResult(orgId: string, verificationId: string, result: Pick<VerificationRow, 'status' | 'reviewAnswer' | 'resultHash' | 'rejectType'>): Promise<void>
}

/** Reports that are open: a new trigger of the same type on the same deal updates them instead of adding another. */
function isOpen(report: ReportRow): boolean {
  return report.status !== 'filed'
}

function covers(report: ReportRow, paymentIds: readonly string[]): boolean {
  const recorded = Array.isArray(report.payload['paymentIds']) ? (report.payload['paymentIds'] as unknown[]) : []
  return paymentIds.every((id) => recorded.includes(id))
}

/** What a data mode may add to the system port. */
export interface SystemPortOptions {
  /** A direct read of the organisations a person belongs to (supabase mode: one query, ../auth/database.ts). */
  organisationsOfPerson?: (userId: string) => Promise<string[]>
  /** One database transaction around several writes (supabase mode: atomically on the shared client, ../auth/database.ts). */
  atomically?: <T>(fn: () => Promise<T>) => Promise<T>
  /** Holds an organisation's row until the open transaction ends (supabase mode: lockOrganisationRow, ../auth/database.ts). */
  lockOrganisation?: (orgId: string) => Promise<void>
  /** Holds the organisation's decider lock until the open transaction ends (supabase mode: lockDeciders, ../auth/database.ts). */
  lockDeciders?: (orgId: string) => Promise<void>
  /** Team invitations (supabase mode: app.invitations through createPostgresInvitations, ../auth/database.ts). Local mode: the local store's own. */
  invitations?: import('@identlayer/core').InvitationsPort
}

export function createSystemPort(store: Store, options: SystemPortOptions = {}): SystemPort {
  /**
   * Who reads officer-only data, and writes reports, for a system operation:
   * someone who may decide for the organisation now (see below). Never the owner or anyone else (owner links pass, 10 December
   * 2026): with none of them, null, and the caller defers.
   *
   * Report drafts (syncReportDrafts), a link holder's consent
   * (consentRecorded) and withdrawn shares (sharesTo) use it too (writer
   * pass, 11 December 2026). Before, they used a reportWriter that fell back
   * from the deputy to the owner before a named desk officer and read only
   * the first named desk assignment: report.draft_not_created could never
   * fire in an organisation with an owner, and a payment recorded by the
   * owner's agents put a ready report back to draft as the owner. Every
   * other report write goes through requireNamedOfficer, which refuses the
   * owner; brief 5 lets the owner draft reports and question 97 holds that
   * open, so until the owner answers it the system writes none as the owner
   * either (CLAUDE.md rule 1: a named officer decides).
   */
  async function officerReader(orgId: string): Promise<Caller | null> {
    /*
     * The first of the people who may decide for the organisation now (core
     * decidersOf through ../deciders.ts, officers pass, 11 December 2026):
     * the officer the latest accepted approval names, at the brokerage or as
     * its named desk officer, then its deputies. The same set officersOf
     * (jobs/run.ts) finds and requireNamedOfficer checks, so the webhook's
     * gate, this reader, the reminders and the decision gate agree. Before,
     * the first officer member was read as whatever the approval said, and
     * any named desk officer without one. With nobody (before the first
     * acceptance, or while a newer upload waits for its check, question 283)
     * the answer is null and the caller defers, as before with no officer.
     */
    const [first] = await decidersFor(store, orgId)
    return first === undefined ? null : { userId: first.userId, orgId: first.orgId, role: first.role, orgType: first.orgType }
  }

  async function ownerLinkHashesAsOfficer(orgId: string, companyId: string): Promise<string[] | null> {
    const reader = await officerReader(orgId)
    if (reader === null) return null
    const events = await store.events.list(reader, orgId, { subjectType: 'party', subjectId: companyId, kind: 'verification.owner_linked' })
    return events.flatMap((event) => ('payloadHash' in event && typeof event.payloadHash === 'string' ? [event.payloadHash] : []))
  }

  const account = createAccountSystem(store, options)

  return {
    /* Sign-up, the platform team's checks and the emergency switch: ./system-account.ts. */
    ...account,

    async recordScreening(orgId, row) {
      await refuseUnlessActive(await account.emergencyState(orgId))
      if ((await store.parties.get(orgId, row.partyId)) === null) throw new Error('No such party in this organisation')
      /* A provider's answer older than one already kept (a monitoring refresh got there first): the newer one stands. */
      if (row.providerObservedAt && providerScreeningIsStale(await store.screenings.list(orgId, { partyId: row.partyId, listId: row.listId }), row.providerObservedAt)) return
      await store.screenings.insert(orgId, {
        partyId: row.partyId,
        listId: row.listId,
        listVersionHash: row.listVersionHash,
        result: row.result,
        matches: row.matches,
        ...(row.providerObservedAt ? { providerObservedAt: row.providerObservedAt } : {}),
      })
    },

    async recordProviderScreeningRefresh(orgId, input) {
      await refuseUnlessActive(await account.emergencyState(orgId))
      if ((await store.parties.get(orgId, input.partyId)) === null) throw new Error('No such party in this organisation')
      const event = (kind: string, summary: string, payload: unknown) =>
        store.events.append(orgId, {
          subjectType: 'party',
          subjectId: input.partyId,
          kind,
          actor: input.actor,
          summary,
          payloadHash: hashCanonical(payload),
          at: input.at.toISOString(),
          officerOnly: true,
        })
      /* The rows and their events are one write. */
      return account.atomically(async () => {
        const earlier = (await store.screenings.list(orgId, { partyId: input.partyId }))
          .filter((row) => row.listId === input.listId)
          .sort((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0))
        /* A newer answer from the provider is already kept: it stands, and this one is not written (the store refuses it as well). */
        if (providerScreeningIsStale(earlier, input.observedAt)) return 'superseded' as const
        const previous = earlier[earlier.length - 1] ?? null
        const observed = input.observedAt !== null ? { providerObservedAt: input.observedAt } : {}
        const decisions = (await store.matchDecisions.list(orgId, { partyId: input.partyId })).map((row) => ({
          partyId: row.partyId,
          listEntryRef: row.listEntryReference,
          decision: row.decision,
          reason: row.reason,
          decidedBy: row.decidedBy,
          decidedAt: row.decidedAt,
          listEntryHash: row.listEntryHash,
        }))
        const compared = compareRescreen(previous?.matches ?? [], input.matches, decisions)
        for (const listId of input.listsCovered) {
          await store.screenings.insert(orgId, { partyId: input.partyId, listId, listVersionHash: input.listVersionHash, result: 'clear', matches: [], ...observed })
        }
        await store.screenings.insert(orgId, {
          partyId: input.partyId,
          listId: input.listId,
          listVersionHash: input.listVersionHash,
          result: input.matches.length > 0 ? 'possible_match' : 'clear',
          matches: input.matches,
          ...observed,
        })
        await event('screening.provider_refreshed', input.reason === 'ongoing_aml' ? 'Provider screening read again after ongoing monitoring' : 'Provider screening read after the identity review', {
          provider: input.provider,
          reason: input.reason,
          listVersionHash: input.listVersionHash,
          candidates: input.matches.length,
        })
        if (previous === null) {
          const open = compared.newMatches.length + compared.changedMatches.length
          if (open > 0) {
            await event('screening.possible_match', open === 1 ? 'One possible match needs a decision' : `${open} possible matches need a decision`, { partyId: input.partyId, found: open })
          }
        } else if (compared.anythingNew) {
          const refs = [...compared.newMatches, ...compared.changedMatches].map((match) => match.listEntryRef)
          await event(
            'screening.monitoring_alert',
            refs.length === 1 ? 'Ongoing monitoring found a new or changed possible match' : `Ongoing monitoring found ${refs.length} new or changed possible matches`,
            { provider: input.provider, newMatches: compared.newMatches.length, changedMatches: compared.changedMatches.length, listEntryRefs: refs },
          )
        }
        return 'recorded' as const
      })
    },

    async recordVerificationStart(orgId, row) {
      await refuseUnlessActive(await account.emergencyState(orgId))
      const party = await store.parties.get(orgId, row.partyId)
      if (party === null) throw new Error('No such party in this organisation')
      const verification = await store.verifications.insert(orgId, {
        partyId: row.partyId,
        provider: row.provider,
        providerReference: row.providerReference,
        level: row.level,
        status: 'pending',
        reviewAnswer: null,
        resultHash: null,
      })
      if (party.sumsubApplicantId !== row.providerReference) {
        await store.parties.update(orgId, party.id, { sumsubApplicantId: row.providerReference })
      }
      return { id: verification.id }
    },

    async recordVerificationResult(orgId, verificationId, result) {
      await refuseUnlessActive(await account.emergencyState(orgId))
      if ((await store.verifications.get(orgId, verificationId)) === null) throw new Error('No such check in this organisation')
      await store.verifications.update(orgId, verificationId, {
        status: result.status,
        reviewAnswer: result.reviewAnswer,
        resultHash: result.resultHash,
        rejectType: result.rejectType ?? null,
      })
    },

    async syncReportDrafts(orgId, specs, at) {
      if (specs.length === 0) return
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
      /*
       * Every draft and its event are one write, and the officer is picked
       * inside that write (calls pass, 11 December 2026): picked before it
       * opened, an officer removed by a transaction that ended in between
       * still wrote the drafts. report-writer-race.integration.test.ts.
       */
      await account.atomically(async () => {
        const writer = await officerReader(orgId)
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
      })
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
        /* The newest check on this applicant: a resubmission is a new check on the same applicant, and earlier ended checks stay as they were. */
        const verification = latestVerification(await store.verifications.list(org.id, { providerReference }))
        if (verification) return { orgId: org.id, verification }
      }
      return null
    },

    async publicOrganisation(orgId) {
      const org = await store.organisations.get(orgId)
      if (org === null) return null
      return { id: org.id, name: org.name, accentColour: org.branding.accentColour ?? null, logoPath: org.branding.logoPath ?? null, settings: org.settings ?? {} }
    },

    async consentRecorded(orgId, partyId, kind) {
      /* Read as an officer only, never the owner: with none, no consent is read (question 265). */
      const reader = await officerReader(orgId)
      if (reader === null) return false
      const events = await store.events.list(reader, orgId, { subjectType: 'party', subjectId: partyId, kind: `consent.${kind}` })
      return events.length > 0
    },

    async officerNamed(orgId) {
      return (await officerReader(orgId)) !== null
    },

    async ownerLinkHashes(orgId, companyId) {
      return ownerLinkHashesAsOfficer(orgId, companyId)
    },

    async recordOwnerLink(orgId, companyId, event) {
      await refuseUnlessActive(await account.emergencyState(orgId))
      return account.atomically(async () => {
        await account.lockOrganisation(orgId)
        const held = await ownerLinkHashesAsOfficer(orgId, companyId)
        if (held === null) return 'deferred_no_officer'
        if (held.includes(event.payloadHash)) return 'already_recorded'
        await store.events.append(orgId, {
          subjectType: 'party',
          subjectId: companyId,
          kind: 'verification.owner_linked',
          actor: event.actor,
          summary: event.summary,
          payloadHash: event.payloadHash,
          at: event.at,
          officerOnly: true,
        })
        return 'recorded'
      })
    },

    async recordStaleRating(orgId, event) {
      await refuseUnlessActive(await account.emergencyState(orgId))
      const held = async (): Promise<string[] | null> => {
        const reader = await officerReader(orgId)
        if (reader === null) return null
        const events = await store.events.list(reader, orgId, { subjectType: event.subjectType, subjectId: event.subjectId, kind: STALE_RATING_EVENT })
        return events.flatMap((row) => ('payloadHash' in row && typeof row.payloadHash === 'string' ? [row.payloadHash] : []))
      }
      const onRecord = (hashes: readonly string[]): boolean => [event.payloadHash, ...(event.alsoRecordedAs ?? [])].some((hash) => hashes.includes(hash))
      /* Read once without the lock: a rating already on record costs no lock on every read of a queue. */
      const before = await held()
      if (before === null) return 'deferred_no_officer'
      if (onRecord(before)) return 'already_recorded'
      return account.atomically(async () => {
        await account.lockOrganisation(orgId)
        const now = await held()
        if (now === null) return 'deferred_no_officer'
        if (onRecord(now)) return 'already_recorded'
        await store.events.append(orgId, { subjectType: event.subjectType, subjectId: event.subjectId, kind: STALE_RATING_EVENT, actor: event.actor, summary: event.summary, payloadHash: event.payloadHash, at: event.at, officerOnly: true })
        return 'recorded'
      })
    },

    async recordBeneficiaryClass(orgId, partyId, beneficiaryClass, event) {
      await refuseUnlessActive(await account.emergencyState(orgId))
      await account.atomically(async () => {
        const current = await store.parties.get(orgId, partyId)
        if (current === null || current.kind !== 'legal_arrangement') throw new Error('No such trust in this organisation')
        if ((current.beneficiaryClass ?? null) !== null) throw new BeneficiaryClassRecordedError()
        try {
          await store.parties.update(orgId, partyId, { beneficiaryClass })
        } catch (error) {
          /* The losing side of two sends at once: refused where it writes. */
          if (isClassRecordedRefusal(error)) throw new BeneficiaryClassRecordedError()
          throw error
        }
        await store.events.append(orgId, {
          subjectType: 'party',
          subjectId: partyId,
          kind: BENEFICIARY_CLASS_EVENT,
          actor: event.actor,
          summary: event.summary,
          payloadHash: event.payloadHash,
          at: event.at,
          officerOnly: false,
        })
      })
    },

    async recordPartyCountries(orgId, partyId, expected, next, event) {
      await refuseUnlessActive(await account.emergencyState(orgId))
      await account.atomically(async () => {
        /* Under the organisation's lock, so two corrections at once are read and written one after the other. */
        await account.lockOrganisation(orgId)
        const current = await store.parties.get(orgId, partyId)
        if (current === null) throw new Error('No such party in this organisation')
        if ((current.residenceCountry ?? null) !== expected.residenceCountry || (current.nationalityCountry ?? null) !== expected.nationalityCountry) throw new PartyCountryMovedError()
        await store.parties.update(orgId, partyId, { residenceCountry: next.residenceCountry, nationalityCountry: next.nationalityCountry })
        await store.events.append(orgId, {
          subjectType: 'party',
          subjectId: partyId,
          kind: PARTY_COUNTRY_RECORDED_EVENT,
          actor: event.actor,
          summary: event.summary,
          payloadHash: event.payloadHash,
          at: event.at,
          officerOnly: false,
        })
      })
    },

    async ratingsOfParty(orgId, partyId) {
      return (await store.riskAssessments.list(orgId, { subjectType: 'party', subjectId: partyId })).filter((row) => row.subjectType === 'party' && row.subjectId === partyId)
    },

    async organisationType(orgId) {
      return (await store.organisations.get(orgId))?.type ?? null
    },

    async sharesTo(orgId) {
      const found: SharedFile[] = []
      for (const org of await store.organisations.list()) {
        if (org.id === orgId) continue
        const shares = await store.shares.list(org.id, { toOrgId: orgId })
        if (shares.length === 0) continue
        /* A withdrawal is an event about the share. Read as the organisation's officer (never the owner); with nobody to read as, nothing is shown (question 265). */
        const reader = await officerReader(org.id)
        if (reader === null) continue
        const withdrawn = new Set((await store.events.list(reader, org.id, { subjectType: 'share', kind: 'file.share_withdrawn' })).map((event) => event.subjectId))
        for (const share of shares) {
          if (withdrawn.has(share.id)) continue
          const file = await store.files.get(org.id, share.fileId)
          if (file) found.push({ share, file, fromOrg: { id: org.id, name: org.name } })
        }
      }
      return found.sort((a, b) => (a.share.createdAt < b.share.createdAt ? 1 : -1))
    },

    async findIssuedFiles(query) {
      const found: Array<{ fromOrg: { id: string; name: string }; file: IssuedFileRow }> = []
      const orgs = query.orgId === undefined ? await store.organisations.list() : [await store.organisations.get(query.orgId)]
      for (const org of orgs) {
        if (org === null) continue
        const where: Partial<IssuedFileRow> = {}
        if (query.rootHash !== undefined) where.rootHash = query.rootHash
        if (query.kind !== undefined) where.kind = query.kind
        if (query.subjectId !== undefined) where.subjectId = query.subjectId
        for (const file of await store.files.list(org.id, where)) {
          if (query.fileNumber !== undefined && fileNumberFor(file.rootHash) !== query.fileNumber) continue
          found.push({ fromOrg: { id: org.id, name: org.name }, file })
        }
      }
      return found.sort((a, b) => (a.file.createdAt < b.file.createdAt ? -1 : 1))
    },

    async developerOrganisations() {
      /*
       * Developers a brokerage may share buyer files with. Not one that made
       * itself through sign-up: anyone can sign up as a developer under any
       * name, including a real developer's, and a buyer file holds the
       * buyer's identity. Those wait until the platform team makes or
       * confirms the organisation (open question 144). Read from the
       * organisation's own chain, as its owner.
       */
      const listed: Array<{ id: string; name: string }> = []
      for (const org of await store.organisations.list({ type: 'developer' })) {
        /* A self-made developer is listed once the platform team has confirmed it (/admin/developers; the database checks the same). */
        const standing = await developerStanding(store, org)
        if (standing.state !== 'platform_made' && standing.state !== 'confirmed') continue
        listed.push({ id: org.id, name: org.name })
      }
      return listed.sort((a, b) => a.name.localeCompare(b.name))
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
