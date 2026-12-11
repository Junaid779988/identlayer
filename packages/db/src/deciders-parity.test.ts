/**
 * The database's decider rule and core's agree (dbrule pass, 11 December
 * 2026). supabase/migrations/20261211110000_deciders_follow_approval.sql
 * states core decidersOf (packages/core/src/platform/deciders.ts) in SQL as
 * app.decides_for, which app.can_decide and app.is_officer_user(org, person,
 * true) read. For each case of a table the rows are written to a migrated
 * database, read back in the order the Postgres store lists them (created_at,
 * then id), passed to officerApprovalState and decidersOf, and the people
 * core says decide are compared with the people SQL says decide.
 *
 * On PGlite, and on a real server when IDENTLAYER_TEST_DATABASE_URL is set.
 */
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { approvedRowId, DECIDER_EVENT_KINDS, DecisionRefusedError, decidersOf, eventKindDecides, eventKindExportsPack, PACK_EXPORT_EVENT_KINDS, officerApprovalState, type OfficerApprovalRow, type OrgType, type Role } from '@identlayer/core'
import { acceptedApproval, DEAL, deputy, officer, ORG, owner, seedContractFixture } from './contract'
import { createPostgresStore } from './postgres-store'
import { createTestDatabase, type TestDatabase } from './testing/pglite'
import { createServerTestDatabase } from './testing/server'

type Person = string

/** One officer approval row, in the order written. */
type ApprovalStep =
  /** The platform records an accepted approval directly (a random id). */
  | { step: 'approved'; who: Person; kind?: 'officer' | 'deputy' }
  /** An owner's upload, waiting for the platform's check. */
  | { step: 'upload'; who: Person; kind?: 'officer' | 'deputy' }
  /** The platform accepts the latest upload (its id is approvedRowId of the upload). */
  | { step: 'accept'; sameTime?: 'upload id larger' | 'upload id smaller' | 'acceptance earlier in the same millisecond' }
  /** The platform returns the latest upload (an officer_approval.returned.<reason> event). */
  | { step: 'return' }

interface Case {
  name: string
  orgType?: OrgType
  members: ReadonlyArray<[Person, Role]>
  /** Desk people: their role at the desk, and whether the desk names them as the client's officer. */
  desk?: ReadonlyArray<[Person, Role, boolean]>
  approvals: readonly ApprovalStep[]
  /** Who decides, by both rules. */
  expected: readonly Person[]
}

const brokerage: ReadonlyArray<[Person, Role]> = [
  ['owner', 'owner'],
  ['admin', 'admin'],
  ['officer', 'officer'],
  ['officer2', 'officer'],
  ['deputy', 'deputy_officer'],
  ['agent', 'agent'],
  ['viewer', 'viewer'],
]

const CASES: Case[] = [
  { name: 'no approval at all', members: brokerage, approvals: [], expected: [] },
  { name: 'an accepted approval names the officer', members: brokerage, approvals: [{ step: 'approved', who: 'officer' }], expected: ['officer', 'deputy'] },
  {
    name: 'a former officer, after a newer approval names another',
    members: brokerage,
    approvals: [{ step: 'approved', who: 'officer' }, { step: 'approved', who: 'officer2' }],
    expected: ['officer2', 'deputy'],
  },
  {
    name: 'a newer upload waits for the check',
    members: brokerage,
    approvals: [{ step: 'approved', who: 'officer' }, { step: 'upload', who: 'officer2' }],
    expected: [],
  },
  {
    name: 'the newer upload was returned',
    members: brokerage,
    approvals: [{ step: 'approved', who: 'officer' }, { step: 'upload', who: 'officer2' }, { step: 'return' }],
    expected: [],
  },
  {
    name: 'the newer upload was accepted',
    members: brokerage,
    approvals: [{ step: 'approved', who: 'officer' }, { step: 'upload', who: 'officer2' }, { step: 'accept' }],
    expected: ['officer2', 'deputy'],
  },
  {
    name: 'an upload and its acceptance at the same time, the upload id larger',
    members: brokerage,
    approvals: [{ step: 'upload', who: 'officer' }, { step: 'accept', sameTime: 'upload id larger' }],
    expected: ['officer', 'deputy'],
  },
  {
    name: 'an upload and its acceptance at the same time, the upload id smaller',
    members: brokerage,
    approvals: [{ step: 'upload', who: 'officer' }, { step: 'accept', sameTime: 'upload id smaller' }],
    expected: ['officer', 'deputy'],
  },
  {
    /*
     * The store reads created_at to the millisecond (selectExpression in
     * tables.ts), so core sees these two at the same time and puts the
     * acceptance after its upload. The database holds microseconds; it must
     * read them as core does (critic of the dbrule pass).
     */
    name: 'an acceptance stamped a few microseconds before its upload, in the same millisecond',
    members: brokerage,
    approvals: [{ step: 'upload', who: 'officer' }, { step: 'accept', sameTime: 'acceptance earlier in the same millisecond' }],
    expected: ['officer', 'deputy'],
  },
  {
    name: 'a deputy row after the approval does not replace the officer',
    members: brokerage,
    approvals: [{ step: 'approved', who: 'officer' }, { step: 'upload', who: 'deputy', kind: 'deputy' }],
    expected: ['officer', 'deputy'],
  },
  {
    name: 'only deputy rows, none of kind officer',
    members: brokerage,
    approvals: [{ step: 'approved', who: 'deputy', kind: 'deputy' }],
    expected: [],
  },
  { name: 'an approval naming the agent', members: brokerage, approvals: [{ step: 'approved', who: 'agent' }], expected: ['deputy'] },
  { name: 'an approval naming the owner', members: brokerage, approvals: [{ step: 'approved', who: 'owner' }], expected: ['deputy'] },
  { name: 'an approval naming the deputy', members: brokerage, approvals: [{ step: 'approved', who: 'deputy' }], expected: ['deputy'] },
  {
    name: 'an approval naming someone with no role anywhere',
    members: brokerage,
    approvals: [{ step: 'approved', who: 'stranger' }],
    expected: ['deputy'],
  },
  {
    name: 'the approved desk officer the desk names',
    members: brokerage,
    desk: [['desk', 'officer', true], ['deskdep', 'deputy_officer', false]],
    approvals: [{ step: 'approved', who: 'desk' }],
    expected: ['desk', 'deputy'],
  },
  {
    name: 'a desk officer the desk names, whom no accepted approval names',
    members: brokerage,
    desk: [['desk', 'officer', true]],
    approvals: [{ step: 'approved', who: 'officer' }],
    expected: ['officer', 'deputy'],
  },
  {
    name: 'an approved desk officer the desk does not name',
    members: brokerage,
    desk: [['desk', 'officer', false]],
    approvals: [{ step: 'approved', who: 'desk' }],
    expected: ['deputy'],
  },
  {
    name: 'a desk deputy, named and approved',
    members: brokerage,
    desk: [['deskdep', 'deputy_officer', true]],
    approvals: [{ step: 'approved', who: 'deskdep' }],
    expected: ['deputy'],
  },
  {
    name: 'the approved desk officer while a newer upload waits',
    members: brokerage,
    desk: [['desk', 'officer', true]],
    approvals: [{ step: 'approved', who: 'desk' }, { step: 'upload', who: 'officer' }],
    expected: [],
  },
  {
    name: 'a brokerage with no deputy',
    members: [['owner', 'owner'], ['officer', 'officer']],
    approvals: [{ step: 'approved', who: 'officer' }],
    expected: ['officer'],
  },
  {
    name: 'a developer organisation decides for nobody',
    orgType: 'developer',
    members: [['owner', 'owner']],
    approvals: [{ step: 'approved', who: 'owner' }],
    expected: [],
  },
]

function suite(name: string, open: () => Promise<TestDatabase>) {
  describe(name, () => {
    let db: TestDatabase
    beforeAll(async () => {
      db = await open()
    })
    afterAll(async () => {
      await db.close()
    })

    for (const c of CASES) {
      it(c.name, async () => {
        const id = new Map<Person, string>()
        const person = (who: Person) => {
          let value = id.get(who)
          if (value === undefined) {
            value = randomUUID()
            id.set(who, value)
          }
          return value
        }
        const orgId = randomUUID()
        const deskId = randomUUID()
        const everyone = [...new Set([...c.members.map(([who]) => who), ...(c.desk ?? []).map(([who]) => who), ...c.approvals.flatMap((step) => ('who' in step ? [step.who] : []))])]
        for (const who of everyone) await db.superuser(`insert into auth.users (id) values ($1::uuid)`, [person(who)])
        await db.superuser(
          `insert into public.organisations (id, type, name, slug, sector_pack_ids) values ($1::uuid, $2::public.org_type, 'Demo Parity Brokerage', $3, '{}')`,
          [orgId, c.orgType ?? 'brokerage', `demo-parity-${orgId}`],
        )
        for (const [who, role] of c.members) {
          await db.superuser(`insert into public.memberships (org_id, user_id, role, mfa_required) values ($1::uuid, $2::uuid, $3::public.membership_role, $4::boolean)`, [
            orgId,
            person(who),
            role,
            String(role !== 'agent' && role !== 'viewer'),
          ])
        }
        if (c.desk !== undefined) {
          await db.superuser(`insert into public.organisations (id, type, name, slug, sector_pack_ids) values ($1::uuid, 'managed_service', 'Demo Parity Desk', $2, '{}')`, [
            deskId,
            `demo-parity-desk-${deskId}`,
          ])
          for (const [who, role, named] of c.desk) {
            await db.superuser(`insert into public.memberships (org_id, user_id, role, mfa_required) values ($1::uuid, $2::uuid, $3::public.membership_role, true)`, [deskId, person(who), role])
            await db.superuser(`insert into public.managed_assignments (managed_org_id, client_org_id, user_id, named_as_officer) values ($1::uuid, $2::uuid, $3::uuid, $4::boolean)`, [
              deskId,
              orgId,
              person(who),
              String(named),
            ])
          }
        }

        /* Each row a minute after the one before, from an hour ago, unless written at the same time as its upload. */
        let minute = 0
        let lastUpload: { id: string; who: Person; at: string } | null = null
        for (const step of c.approvals) {
          minute += 1
          const at = new Date(Date.now() - 3_600_000 + minute * 60_000).toISOString()
          if (step.step === 'approved' || step.step === 'upload') {
            let rowId = randomUUID()
            const next = c.approvals[c.approvals.indexOf(step) + 1]
            if (step.step === 'upload' && next?.step === 'accept' && (next.sameTime === 'upload id larger' || next.sameTime === 'upload id smaller')) {
              while ((rowId > approvedRowId(rowId)) !== (next.sameTime === 'upload id larger')) rowId = randomUUID()
            }
            /* 600 microseconds into the millisecond, so an acceptance can be stamped before it in the same millisecond. */
            const stamped = step.step === 'upload' && next?.step === 'accept' && next.sameTime === 'acceptance earlier in the same millisecond' ? at.replace('Z', '600Z') : at
            await db.superuser(
              `insert into public.officer_approvals (id, org_id, user_id, kind, moet_approval_reference, approved_at, created_at) values ($1::uuid, $2::uuid, $3::uuid, $4::public.officer_approval_kind, 'DEMO-PARITY', $5::timestamptz, $6::timestamptz)`,
              [rowId, orgId, person(step.who), step.kind ?? 'officer', step.step === 'approved' ? at : null, stamped],
            )
            if (step.step === 'upload') lastUpload = { id: rowId, who: step.who, at }
          } else if (step.step === 'accept') {
            if (lastUpload === null) throw new Error('nothing to accept')
            const when = step.sameTime === 'acceptance earlier in the same millisecond' ? lastUpload.at.replace('Z', '200Z') : step.sameTime !== undefined ? lastUpload.at : at
            await db.superuser(
              `insert into public.officer_approvals (id, org_id, user_id, kind, moet_approval_reference, approved_at, created_at) values ($1::uuid, $2::uuid, $3::uuid, 'officer', 'DEMO-PARITY', $4::timestamptz, $4::timestamptz)`,
              [approvedRowId(lastUpload.id), orgId, person(lastUpload.who), when],
            )
          } else {
            if (lastUpload === null) throw new Error('nothing to return')
            await db.superuser(
              `insert into public.events (org_id, subject_type, subject_id, kind, actor, summary, payload_hash) values ($1::uuid, 'officer_approval', $2::uuid, 'officer_approval.returned.unreadable', 'system:platform', 'Officer approval document returned', $3)`,
              [orgId, lastUpload.id, 'a'.repeat(64)],
            )
          }
        }

        /* Core, on the rows as the Postgres store lists them. */
        const rows = await db.superuser(
          `select id::text, user_id::text, kind::text, approved_at, created_at from public.officer_approvals where org_id = $1::uuid order by created_at, id`,
          [orgId],
        )
        const approvalRows: OfficerApprovalRow[] = rows.map((row) => ({
          id: String(row.id),
          orgId,
          userId: String(row.user_id),
          kind: row.kind as 'officer' | 'deputy',
          outsourced: false,
          moetApprovalReference: 'DEMO-PARITY',
          documentPath: null,
          approvedAt: row.approved_at === null ? null : new Date(row.approved_at as string).toISOString(),
          createdAt: new Date(row.created_at as string).toISOString(),
        }))
        const returns = await db.superuser(
          `select subject_id::text as id, created_at from public.events where org_id = $1::uuid and kind like 'officer\\_approval.returned.%'`,
          [orgId],
        )
        const approval = officerApprovalState(
          approvalRows,
          returns.map((row) => ({ submissionId: String(row.id), reason: 'unreadable' as const, at: new Date(row.created_at as string).toISOString() })),
        )
        const core = decidersOf({
          orgId,
          orgType: c.orgType ?? 'brokerage',
          members: c.members.map(([who, role]) => ({ userId: person(who), role })),
          desk: (c.desk ?? []).map(([who, deskRole, namedAsOfficer]) => ({ deskOrgId: deskId, userId: person(who), deskRole, namedAsOfficer })),
          approval,
        }).map((decider) => decider.userId)

        /* SQL, for every person in the case. */
        const sql: string[] = []
        for (const who of everyone) {
          const [answer] = await db.superuser(
            `select app.decides_for($1::uuid, $2::uuid) as decides, app.is_officer_user($1::uuid, $2::uuid, true) as guard`,
            [orgId, person(who)],
          )
          expect(answer?.guard, `${who}: the decision guards read the same rule`).toBe(answer?.decides)
          if (answer?.decides === true) sql.push(person(who))
        }

        const names = (ids: readonly string[]) => everyone.filter((who) => ids.includes(person(who))).sort()
        expect(names(core), 'core decidersOf').toEqual([...c.expected].sort())
        expect(names(sql), 'app.decides_for').toEqual(names(core))
      })
    }

    /* Writes pass: the event kinds only a decider writes are the same list in both (app.event_kind_decides, core eventKindDecides). */
    it('names the same event kinds as recording a decision, and the same pack kinds', async () => {
      const kinds = [
        ...DECIDER_EVENT_KINDS,
        ...PACK_EXPORT_EVENT_KINDS,
        'decision.recorded',
        'decision.hold_recorded',
        'decision.anything_later',
        'decisions.recorded',
        'note.added',
        'report.draft_created',
        'report.draft_not_created',
        'risk.assessed',
        'file.issued',
        'officer_approval.submitted',
        'inspection.previewed',
      ]
      for (const kind of kinds) {
        const [answer] = await db.superuser(`select app.event_kind_decides($1) as decides, app.event_kind_exports_pack($1) as pack`, [kind])
        expect(answer?.decides, kind).toBe(eventKindDecides(kind))
        expect(answer?.pack, kind).toBe(eventKindExportsPack(kind))
      }
    })
  })
}

suite('the decider rule on PGlite', createTestDatabase)

const SERVER = process.env.IDENTLAYER_TEST_DATABASE_URL
if (SERVER) suite('the decider rule on a Postgres server', () => createServerTestDatabase(SERVER))

/**
 * The same through the Postgres store bound to each person (their own access
 * token, as through the Data API): a former officer and an officer while a
 * newer upload waits are refused by the database, not only by the app.
 */
function boundStore(name: string, open: () => Promise<TestDatabase>) {
  describe(name, () => {
    it('refuses a former officer and anyone while a newer upload waits', async () => {
      const db = await open()
      try {
        const service = createPostgresStore(db.client)
        await seedContractFixture({
          store: service,
          async addUsers(ids) {
            for (const userId of ids) await db.superuser(`insert into auth.users (id) values ($1::uuid) on conflict do nothing`, [userId])
          },
          close: async () => undefined,
        })
        const formerId = '00000000-0000-4000-8000-00000000f0f0'
        await db.superuser(`insert into auth.users (id) values ($1::uuid)`, [formerId])
        await service.memberships.insert(ORG, { userId: formerId, role: 'officer', mfaRequired: true })
        const former = { ...officer, userId: formerId }
        const bound = (userId: string) => createPostgresStore(db.client, { identity: { kind: 'user', userId, aal: 'aal2' }, callerAal: () => 'aal2' })
        const proceed = { subjectType: 'deal' as const, subjectId: DEAL, decision: 'proceed' as const, reason: 'Demo reason' }

        /* The fixture's accepted approval names the officer: they and the deputy decide, the other officer does not. */
        await expect(bound(formerId).decisions.append(former, ORG, proceed)).rejects.toBeInstanceOf(DecisionRefusedError)
        expect((await bound(officer.userId).decisions.append(officer, ORG, proceed)).officerUserId).toBe(officer.userId)

        /* A newer accepted approval names the other officer: the first is now a former officer. */
        await service.officerApprovals.append(ORG, acceptedApproval(formerId))
        await expect(bound(officer.userId).decisions.append(officer, ORG, proceed)).rejects.toBeInstanceOf(DecisionRefusedError)
        expect((await bound(formerId).decisions.append(former, ORG, proceed)).officerUserId).toBe(formerId)
        expect((await bound(deputy.userId).decisions.append(deputy, ORG, proceed)).officerUserId).toBe(deputy.userId)

        /* A newer upload waits: nobody. */
        await bound(owner.userId).officerApprovals.append(ORG, { ...acceptedApproval(officer.userId), approvedAt: null })
        for (const [caller, userId] of [[former, formerId], [deputy, deputy.userId], [officer, officer.userId]] as const) {
          await expect(bound(userId).decisions.append(caller, ORG, proceed)).rejects.toBeInstanceOf(DecisionRefusedError)
        }
      } finally {
        await db.close()
      }
    })
  })
}

boundStore('stores bound to a person follow the decider rule (PGlite)', createTestDatabase)
if (SERVER) boundStore('stores bound to a person follow the decider rule (Postgres server)', () => createServerTestDatabase(SERVER))
