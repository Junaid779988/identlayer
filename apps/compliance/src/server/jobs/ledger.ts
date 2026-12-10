/**
 * The scheduled jobs' log and their record of work done once. Append-only.
 *
 *  - memory: tests.
 *  - file: local mode, `jobs.json` in the data directory.
 *  - Postgres: supabase mode, `app.job_runs` and `app.job_marks`
 *    (supabase/migrations/20261210210000_retention_and_jobs.sql), as the
 *    service role.
 *
 * Nothing in it names a person: counts, job names, run keys and work keys
 * made of ids and stages only.
 */
import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { sqlState, type SqlClient } from '@identlayer/db'

export type JobPhase = 'started' | 'finished' | 'failed'

export interface JobRunRecord {
  runId: string
  job: string
  runKey: string
  phase: JobPhase
  /** Numbers only. */
  counts: Record<string, number>
  at: string
}

export interface JobLedger {
  /** Append one phase of a run. A phase is written once per run. */
  record(row: JobRunRecord): Promise<void>
  /** Every phase recorded for a job and run key, oldest first. */
  runs(job: string, runKey: string): Promise<JobRunRecord[]>
  /** The latest phases of all jobs, newest first. */
  recent(limit: number): Promise<JobRunRecord[]>
  /** Which of these work keys are recorded as done. */
  marked(keys: readonly string[]): Promise<Set<string>>
  /** Record a work key as done. `already` when it was. */
  mark(key: string, job: string, at: string): Promise<'marked' | 'already'>
}

interface LedgerFile {
  runs: JobRunRecord[]
  marks: Array<{ key: string; job: string; at: string }>
}

function fromFile(load: () => LedgerFile, save: (next: LedgerFile) => void): JobLedger {
  /* One write at a time in this process. */
  let queue: Promise<unknown> = Promise.resolve()
  const serial = <T>(fn: () => T): Promise<T> => {
    const run = queue.then(fn)
    queue = run.catch(() => undefined)
    return run
  }
  return {
    record(row) {
      return serial(() => {
        const data = load()
        if (data.runs.some((existing) => existing.runId === row.runId && existing.phase === row.phase)) throw new Error('This run phase is already recorded')
        save({ ...data, runs: [...data.runs, { ...row, counts: { ...row.counts } }] })
      })
    },
    async runs(job, runKey) {
      return load().runs.filter((row) => row.job === job && row.runKey === runKey)
    },
    async recent(limit) {
      return [...load().runs].reverse().slice(0, limit)
    },
    async marked(keys) {
      const all = new Set(load().marks.map((row) => row.key))
      return new Set(keys.filter((key) => all.has(key)))
    },
    mark(key, job, at) {
      return serial(() => {
        const data = load()
        if (data.marks.some((row) => row.key === key)) return 'already' as const
        save({ ...data, marks: [...data.marks, { key, job, at }] })
        return 'marked' as const
      })
    },
  }
}

const EMPTY = (): LedgerFile => ({ runs: [], marks: [] })

export function createMemoryJobLedger(): JobLedger {
  let data = EMPTY()
  return fromFile(
    () => data,
    (next) => {
      data = next
    },
  )
}

export function createFileJobLedger(file: string): JobLedger {
  return fromFile(
    () => {
      try {
        const parsed = JSON.parse(fs.readFileSync(/*turbopackIgnore: true*/ file, 'utf8')) as Partial<LedgerFile>
        return { runs: parsed.runs ?? [], marks: parsed.marks ?? [] }
      } catch {
        return EMPTY()
      }
    },
    (next) => {
      fs.mkdirSync(path.dirname(file), { recursive: true })
      const temporary = `${file}.${process.pid}.tmp`
      fs.writeFileSync(temporary, JSON.stringify(next, null, 2), 'utf8')
      fs.renameSync(temporary, file)
    },
  )
}

const AS_SERVICE = `select set_config('request.jwt.claims', $1::text, true), set_config('role', 'service_role', true)`
const SERVICE_CLAIMS = JSON.stringify({ role: 'service_role' })
const AT = `to_char(at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as at`

type Query = (sql: string, params?: ReadonlyArray<string | null>) => Promise<Array<Record<string, unknown>>>

/** Runs one statement group as the service role. Shared with the purge port (./deps.ts). */
export function asService(client: () => SqlClient | Promise<SqlClient>) {
  return <T>(fn: (query: Query) => Promise<T>): Promise<T> =>
    Promise.resolve(client()).then((sql) =>
      sql.transaction(async (tx) => {
        await tx.query(AS_SERVICE, [SERVICE_CLAIMS])
        return fn((text, params = []) => tx.query(text, params))
      }),
    )
}

function decodeRun(row: Record<string, unknown>): JobRunRecord {
  const counts = typeof row['counts'] === 'string' ? (JSON.parse(row['counts']) as Record<string, number>) : ((row['counts'] ?? {}) as Record<string, number>)
  return { runId: String(row['run_id']), job: String(row['job']), runKey: String(row['run_key']), phase: row['phase'] as JobPhase, counts, at: String(row['at']) }
}

export function createPostgresJobLedger(client: () => SqlClient | Promise<SqlClient>): JobLedger {
  const run = asService(client)
  return {
    async record(row) {
      await run((query) =>
        query(`insert into app.job_runs (run_id, job, run_key, phase, counts, at) values ($1::text::uuid, $2::text, $3::text, $4::text, $5::text::jsonb, $6::text::timestamptz)`, [
          row.runId,
          row.job,
          row.runKey,
          row.phase,
          JSON.stringify(row.counts),
          row.at,
        ]),
      )
    },
    runs(job, runKey) {
      return run(async (query) => (await query(`select run_id::text, job, run_key, phase, counts, ${AT} from app.job_runs where job = $1::text and run_key = $2::text order by seq`, [job, runKey])).map(decodeRun))
    },
    recent(limit) {
      return run(async (query) => (await query(`select run_id::text, job, run_key, phase, counts, ${AT} from app.job_runs order by seq desc limit $1::text::integer`, [String(limit)])).map(decodeRun))
    },
    marked(keys) {
      if (keys.length === 0) return Promise.resolve(new Set<string>())
      return run(async (query) => new Set((await query(`select key from app.job_marks where key = any($1::text::text[])`, [`{${keys.map((key) => `"${key.replace(/["\\]/g, '')}"`).join(',')}}`])).map((row) => String(row['key']))))
    },
    async mark(key, job, at) {
      try {
        return await run(async (query) => {
          const inserted = await query(`insert into app.job_marks (key, job, at) values ($1::text, $2::text, $3::text::timestamptz) on conflict (key) do nothing returning key`, [key, job, at])
          return inserted.length === 0 ? ('already' as const) : ('marked' as const)
        })
      } catch (error) {
        if (sqlState(error) === '23505') return 'already'
        throw error
      }
    },
  }
}

export function newRunId(): string {
  return randomUUID()
}
