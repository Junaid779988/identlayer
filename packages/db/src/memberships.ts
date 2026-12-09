/**
 * Every organisation a signed-in person belongs to, for mapping a Supabase
 * session to a membership (apps/compliance/src/server/auth/session-map.ts).
 *
 * The memberships are read as the person themselves (role `authenticated`,
 * their user id, assurance level aal1), so row-level security decides what
 * comes back: their own rows, which they may read even before a second
 * factor. The organisation's name and type are then read with the service
 * role for those organisations only, because a privileged member may not
 * read their organisation's row until they have passed the second factor,
 * and the app needs the name to say so.
 */
import type { OrgType, Role } from '@identlayer/core'
import { isUuid, type SqlClient } from './sql'

export interface UserMembership {
  orgId: string
  role: Role
  mfaRequired: boolean
  orgType: OrgType
  orgName: string
  createdAt: string
  /** The organisation's first sector pack, which decides the home of a sector workspace. Null when it has none. */
  sectorPackId?: string | null
}

export async function membershipsForUser(client: SqlClient, userId: string): Promise<UserMembership[]> {
  if (!isUuid(userId)) return []
  const own = await client.transaction(async (tx) => {
    const claims = JSON.stringify({ sub: userId, role: 'authenticated', aal: 'aal1' })
    await tx.query(`select set_config('request.jwt.claims', $1::text, true), set_config('role', 'authenticated', true)`, [claims])
    return tx.query(
      `select org_id::text as "orgId", role::text as role, mfa_required::text as "mfaRequired",
         to_char(created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as "createdAt"
       from public.memberships where user_id = $1::text::uuid order by created_at, org_id`,
      [userId],
    )
  })
  if (own.length === 0) return []
  const orgIds = own.map((row) => String(row['orgId']))
  const orgs = await client.transaction(async (tx) => {
    await tx.query(`select set_config('request.jwt.claims', $1::text, true), set_config('role', 'service_role', true)`, [JSON.stringify({ role: 'service_role' })])
    return tx.query(`select id::text as id, type::text as type, name, sector_pack_ids[1] as "sectorPackId" from public.organisations where id = any(array(select jsonb_array_elements_text($1::text::jsonb))::uuid[])`, [
      JSON.stringify(orgIds),
    ])
  })
  const byId = new Map(orgs.map((row) => [String(row['id']), row]))
  const found: UserMembership[] = []
  for (const row of own) {
    const org = byId.get(String(row['orgId']))
    if (org === undefined) continue
    found.push({
      orgId: String(row['orgId']),
      role: String(row['role']) as Role,
      mfaRequired: row['mfaRequired'] === 'true',
      orgType: String(org['type']) as OrgType,
      orgName: String(org['name']),
      createdAt: String(row['createdAt']),
      sectorPackId: org['sectorPackId'] === null || org['sectorPackId'] === undefined ? null : String(org['sectorPackId']),
    })
  }
  return found
}
