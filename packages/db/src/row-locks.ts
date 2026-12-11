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

/**
 * Takes the organisation's decider lock (app.lock_deciders,
 * supabase/migrations/20261211121500_every_decider_write.sql), the lock every
 * officer approval row and every write the decider rule guards take (dbwrites
 * pass, 11 December 2026). Inside `atomically` a read
 * after it sees every approval row committed before it was granted. The
 * database refuses it outside READ COMMITTED (IL007,
 * 20261211190000_remaining_decider_writes.sql). Does nothing for an id that
 * is not a uuid.
 */
export async function lockDeciders(client: SqlClient, orgId: string): Promise<void> {
  if (!isUuid(orgId)) return
  await client.transaction(async (tx) => {
    /*
     * As the connection's own role (on Supabase `postgres`, the migration role
     * that owns the function): no API role, the service role included, may
     * call app.lock_deciders (supabase/tests/97_attack_catalogue.sql). The
     * next statement of the store sets its own role again (postgres-store.ts run).
     */
    await tx.query(`select set_config('request.jwt.claims', '', true), set_config('role', 'none', true)`)
    await tx.query(`select app.lock_deciders($1::text::uuid)`, [orgId])
  })
}
