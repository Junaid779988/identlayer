/**
 * Who the people are, read from the database the app already holds, for the
 * accounts gateway and the system port in supabase mode
 * (apps/compliance/src/server/auth/accounts.ts, src/server/system.ts).
 *
 * Both run as the service role, the server's own identity, never as the
 * person asking: the use-cases above them decide who may ask (a platform
 * admin reading the name of an officer whose approval they check, an owner
 * naming a new officer, an owner approving a second factor reset). Nothing
 * here is reachable by a signed-in person through row-level security, and no
 * policy is opened for it.
 *
 *  - `auth.users` is Supabase Auth's own table of people: their id, email and
 *    the metadata given at sign-up or invitation (`raw_user_meta_data`, where
 *    the app puts `display_name`). Read only; Supabase Auth writes it.
 *  - `organisationIdsOfPerson` is one query over `memberships`, in place of
 *    reading every organisation and then its members.
 */
import { isUuid, type SqlClient, type SqlTx } from './sql'

export interface AuthPerson {
  userId: string
  email: string
  /** Empty when the person was given no name. */
  displayName: string
  createdAt: string
}

async function asServiceRole<T>(client: SqlClient, fn: (tx: SqlTx) => Promise<T>): Promise<T> {
  return client.transaction(async (tx) => {
    await tx.query(`select set_config('request.jwt.claims', $1::text, true), set_config('role', 'service_role', true)`, [JSON.stringify({ role: 'service_role' })])
    return fn(tx)
  })
}

const PERSON_COLUMNS = `id::text as "userId", coalesce(email, '') as email,
  coalesce(btrim(raw_user_meta_data ->> 'display_name'), '') as "displayName",
  to_char(created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as "createdAt"`

function person(row: Record<string, unknown>): AuthPerson {
  return { userId: String(row['userId']), email: String(row['email']), displayName: String(row['displayName']), createdAt: String(row['createdAt']) }
}

export interface AuthPeople {
  /** The person with this email, compared without case or surrounding spaces, or null. */
  findByEmail(email: string): Promise<AuthPerson | null>
  /** One person by id, or null. */
  get(userId: string): Promise<AuthPerson | null>
  /** Every person, oldest first. */
  list(): Promise<AuthPerson[]>
}

export function createAuthPeople(client: SqlClient): AuthPeople {
  return {
    async findByEmail(email) {
      const wanted = email.trim().toLowerCase()
      if (wanted.length === 0) return null
      const [row] = await asServiceRole(client, (tx) => tx.query(`select ${PERSON_COLUMNS} from auth.users where lower(email) = $1::text limit 1`, [wanted]))
      return row === undefined ? null : person(row)
    },
    async get(userId) {
      if (!isUuid(userId)) return null
      const [row] = await asServiceRole(client, (tx) => tx.query(`select ${PERSON_COLUMNS} from auth.users where id = $1::text::uuid`, [userId]))
      return row === undefined ? null : person(row)
    },
    async list() {
      const rows = await asServiceRole(client, (tx) => tx.query(`select ${PERSON_COLUMNS} from auth.users order by created_at, id`))
      return rows.map(person)
    },
  }
}

/** Every organisation the person holds a membership in, of any kind. One query, as the service role. */
export async function organisationIdsOfPerson(client: SqlClient, userId: string): Promise<string[]> {
  if (!isUuid(userId)) return []
  const rows = await asServiceRole(client, (tx) => tx.query(`select distinct org_id::text as "orgId" from public.memberships where user_id = $1::text::uuid order by 1`, [userId]))
  return rows.map((row) => String(row['orgId']))
}
