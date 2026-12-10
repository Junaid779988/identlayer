/**
 * Team invitations in the database (`app.invitations`,
 * supabase/migrations/20261210260000_team_invitations_and_org_states.sql),
 * the database side of InvitationsPort in packages/core/src/platform/invitations.ts.
 *
 * Every call runs as the service role and joins an open `atomically`
 * (./sql.ts), so an invitation and its event, or an acceptance, its
 * membership and its event, commit together. The seat lock is the table's
 * insert trigger (`app.invitations_seat_lock`): it holds the organisation's
 * row, so two invitations at once are counted one after the other. A close
 * is one conditional update: two at once give one `closed`.
 */
import { randomUUID } from 'node:crypto'
import type { InvitationRow, InvitationsPort } from '@identlayer/core'
import { sqlState, type SqlClient } from './sql'

const AS_SERVICE = `select set_config('request.jwt.claims', $1::text, true), set_config('role', 'service_role', true)`
const SERVICE_CLAIMS = JSON.stringify({ role: 'service_role' })

const ISO = (column: string) => `to_char(${column} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as ${column}`
const COLUMNS = `id::text, org_id::text, email_hash, role::text, token_hash, invited_by, seat_limit::text, status, ${ISO('created_at')}, ${ISO('expires_at')}, ${ISO('closed_at')}, closed_by`

function decode(row: Record<string, unknown>): InvitationRow {
  const text = (name: string): string | null => (row[name] === null || row[name] === undefined ? null : String(row[name]))
  const limit = text('seat_limit')
  return {
    id: String(row['id']),
    orgId: String(row['org_id']),
    emailHash: String(row['email_hash']),
    role: String(row['role']) as InvitationRow['role'],
    tokenHash: String(row['token_hash']),
    invitedBy: String(row['invited_by']),
    seatLimit: limit === null ? null : Number(limit),
    status: String(row['status']) as InvitationRow['status'],
    createdAt: String(row['created_at']),
    expiresAt: String(row['expires_at']),
    closedAt: text('closed_at'),
    closedBy: text('closed_by'),
  }
}

export function createPostgresInvitations(client: () => SqlClient | Promise<SqlClient>): InvitationsPort {
  const run = <T>(fn: (query: (sql: string, params?: ReadonlyArray<string | null>) => Promise<Array<Record<string, unknown>>>) => Promise<T>): Promise<T> =>
    Promise.resolve(client()).then((sql) =>
      sql.transaction(async (tx) => {
        await tx.query(AS_SERVICE, [SERVICE_CLAIMS])
        return fn((text, params = []) => tx.query(text, params))
      }),
    )
  return {
    async create(input) {
      try {
        return await run(async (query) => {
          const [row] = await query(
            `insert into app.invitations (id, org_id, email_hash, role, token_hash, invited_by, seat_limit, expires_at)
             values ($1::text::uuid, $2::text::uuid, $3::text, $4::text::public.membership_role, $5::text, $6::text, $7::text::integer, $8::text::timestamptz)
             returning ${COLUMNS}`,
            [input.id ?? randomUUID(), input.orgId, input.emailHash, input.role, input.tokenHash, input.invitedBy, input.seatLimit === null ? null : String(input.seatLimit), input.expiresAt],
          )
          if (row === undefined) throw new Error('The invitation was not written')
          return { result: 'created' as const, invitation: decode(row) }
        })
      } catch (error) {
        const state = sqlState(error)
        if (state === 'ILT01') return { result: 'seats_full' }
        /* app.invitations_sender_may_invite (20261210284000_team_polish_review.sql): the sender may not send it now. */
        if (state === '42501' && /sender may not send/.test(error instanceof Error ? error.message : '')) return { result: 'not_inviter' }
        /* invitations_one_pending: the address already has a pending invitation here (or one written at the same moment). */
        if (state === '23505' && /invitations_one_pending/.test(error instanceof Error ? error.message : '')) return { result: 'already_invited' }
        throw error
      }
    },
    list(orgId) {
      return run(async (query) => (await query(`select ${COLUMNS} from app.invitations where org_id = $1::text::uuid order by created_at, id`, [orgId])).map(decode))
    },
    byTokenHash(tokenHash) {
      return run(async (query) => {
        const [row] = await query(`select ${COLUMNS} from app.invitations where token_hash = $1::text`, [tokenHash])
        return row === undefined ? null : decode(row)
      })
    },
    close(orgId, id, change) {
      return run(async (query) => {
        const closed = await query(
          `update app.invitations set status = $3::text, closed_by = $4::text
            where id = $1::text::uuid and org_id = $2::text::uuid and status = 'pending'
              and ($3::text <> 'accepted' or expires_at > clock_timestamp())
           returning id::text`,
          [id, orgId, change.status, change.by],
        )
        return closed.length === 1 ? ('closed' as const) : ('not_pending' as const)
      })
    },
  }
}
