/**
 * What the job routes run with, per data mode. Server only.
 *
 *  - local: the local store and gateways, the ledger in `jobs.json` in the
 *    data directory, no purge (always off), the demo list only, accepted
 *    list snapshots in `lists.json`.
 *  - supabase: the service role's store, the ledger in app.job_runs and
 *    app.job_marks, the purge as app.retention_purge (off until the owner
 *    approves), and each agent's update read through a store bound to the
 *    agent under row-level security, and accepted list snapshots in
 *    app.list_snapshots.
 */
import 'server-only'
import path from 'node:path'
import type { SqlClient } from '@identlayer/db'
import { getStore } from '../data'
import { baseUrl, dataDir, dataMode } from '../env'
import { getGateways } from '../gateways'
import { demoDisplayName } from '../personas'
import { createSystemPort } from '../system'
import { getSupabasePersonStore, getSupabaseSqlClient, getSupabaseSystemOptions } from '../auth/database'
import { runWebhookJob } from '../api/jobs'
import { asService, createFileJobLedger, createPostgresJobLedger, type JobLedger } from './ledger'
import { createFileListSnapshots, createPostgresListSnapshots } from './list-snapshots'
import { CONFIRMED_LIST_SOURCES, PURGE_OFF, type JobDeps, type ListSnapshotStore, type PurgePort } from './run'

/** app.retention_purge and app.retention_purge_enabled (20261210210000_retention_and_jobs.sql), as the service role. */
export function createPostgresPurge(client: () => SqlClient | Promise<SqlClient>): PurgePort {
  const run = asService(client)
  return {
    enabled: () => run(async (query) => (await query(`select app.retention_purge_enabled() as on`))[0]?.['on'] === true),
    purge: ({ orgId, subjectType, subjectId, requestedBy }) =>
      run(async (query) => {
        const [row] = await query(`select app.retention_purge($1::text::uuid, $2::text::public.subject_kind, $3::text::uuid, $4::text) as r`, [orgId, subjectType, subjectId, requestedBy])
        const raw = row?.['r']
        const answer = (typeof raw === 'string' ? JSON.parse(raw) : raw) as { outcome: 'purged' | 'refused'; refusal?: string }
        return answer
      }),
  }
}

/**
 * Local mode: a local account's address, or for a demo person (who has no
 * account) a reserved `.invalid` address, so the outbox shows what each of
 * them would get. Nothing is sent in local mode.
 */
async function localAddress(userId: string): Promise<string | null> {
  const account = await getGateways().accounts.get(userId)
  if (account !== null && account.email.includes('@')) return account.email
  return demoDisplayName(userId) === null ? null : `${userId}@demo.identlayer.invalid`
}

const slot = globalThis as unknown as { __identlayerJobLedger?: JobLedger; __identlayerListSnapshots?: ListSnapshotStore }

export async function getJobDeps(): Promise<JobDeps> {
  const store = await getStore()
  const supabase = dataMode() === 'supabase'
  /* The list in use is kept outside the process, so the 80 per cent rule has it on every run and instance (question 139). */
  slot.__identlayerListSnapshots ??= supabase ? createPostgresListSnapshots(() => getSupabaseSqlClient()) : createFileListSnapshots(path.join(dataDir(), 'lists.json'))
  if (!supabase) slot.__identlayerJobLedger ??= createFileJobLedger(path.join(dataDir(), 'jobs.json'))
  const webhooks = async () => {
    const result = await runWebhookJob()
    return { organisations: result.organisations, events: result.events, tried: result.tried }
  }
  return {
    store,
    gateways: getGateways(),
    system: createSystemPort(store, supabase ? getSupabaseSystemOptions() : {}),
    baseUrl: baseUrl(),
    now: new Date(),
    ledger: supabase ? createPostgresJobLedger(() => getSupabaseSqlClient()) : slot.__identlayerJobLedger!,
    ...(supabase ? { storeFor: (caller: { userId: string }) => getSupabasePersonStore({ userId: caller.userId, aal: 'aal1' }) } : {}),
    purge: supabase ? createPostgresPurge(() => getSupabaseSqlClient()) : PURGE_OFF,
    ...(supabase ? {} : { addressOf: localAddress }),
    listSources: CONFIRMED_LIST_SOURCES,
    listSnapshots: slot.__identlayerListSnapshots,
    webhooks,
  }
}
