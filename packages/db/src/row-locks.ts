/**
 * Row locks for read-then-write work in supabase mode (hardening, 10 December
 * 2026). Called inside `atomically` (./sql.ts), the lock joins the one open
 * transaction and is held until it commits, so a second save of the same
 * organisation's settings waits, then reads what the first wrote. Outside
 * `atomically` it is released at once and does nothing useful.
 */
import { isUuid, type SqlClient } from './sql'

const AS_SERVICE = `select set_config('request.jwt.claims', $1::text, true), set_config('role', 'service_role', true)`
const SERVICE_CLAIMS = JSON.stringify({ role: 'service_role' })

/** Locks the organisation's row (`select ... for update`) as the service role. Does nothing for an id that is not a uuid. */
export async function lockOrganisationRow(client: SqlClient, orgId: string): Promise<void> {
  if (!isUuid(orgId)) return
  await client.transaction(async (tx) => {
    await tx.query(AS_SERVICE, [SERVICE_CLAIMS])
    await tx.query(`select id from public.organisations where id = $1::text::uuid for update`, [orgId])
  })
}
