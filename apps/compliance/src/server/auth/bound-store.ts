/**
 * The store a signed-in person works on in `supabase` mode: every statement
 * runs as that person (`authenticated`, with their user id and the assurance
 * level Supabase Auth gave this session), so row-level security decides what
 * comes back and what may be written, underneath the app's own scoping.
 *
 * The app still wraps it the same way as in local mode (ctx-factory.ts:
 * scopeStoreToCaller, maskOfficerMaterial, guardDecidedStatus,
 * guardAccountRecords). The database is the second, independent check.
 *
 * The system port is not built on this store: it is the server's own
 * identity (the service role) for the few narrow operations that need more
 * than the person's rights (src/server/system.ts).
 */
import { createPostgresStore, type SqlClient } from '@identlayer/db'
import type { Store } from '@identlayer/core'

export interface BoundPerson {
  userId: string
  /** From Supabase Auth for this session (provider.currentUser), never from the browser. */
  aal: 'aal1' | 'aal2'
}

export function storeBoundToPerson(client: SqlClient, person: BoundPerson): Store {
  return createPostgresStore(client, {
    identity: { kind: 'user', userId: person.userId, aal: person.aal },
    /* The methods that take a caller run as that caller. Only the bound person has a level from this session. */
    callerAal: (caller) => (caller.userId === person.userId ? person.aal : 'aal1'),
  })
}
