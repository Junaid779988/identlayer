/**
 * Where the list job keeps the lists it accepted, so the 80 per cent rule
 * (acceptSnapshot in packages/core/src/platform/lists.ts, brief section 12)
 * has the list in use to compare with on every run, on any instance (open
 * question 139; hardening, 10 December 2026).
 *
 *  - supabase: app.list_snapshots (20261210254200_list_snapshots.sql),
 *    append-only, as the service role. The latest is the last row written
 *    for the list.
 *  - local: `lists.json` in the data directory, so a restart keeps it too.
 *
 * Both check the version hash against the entries before keeping a
 * snapshot, and again when reading one back, so a snapshot that was changed
 * after it was accepted is never compared with.
 */
import 'server-only'
import fs from 'node:fs'
import path from 'node:path'
import { hashCanonical, type ListEntry, type ListSnapshot } from '@identlayer/core'
import type { SqlClient } from '@identlayer/db'
import { asService } from './ledger'
import type { ListSnapshotStore } from './run'

export class ListSnapshotIntegrityError extends Error {
  constructor() {
    super('A kept list snapshot does not match its version hash')
    this.name = 'ListSnapshotIntegrityError'
  }
}

function checked(snapshot: ListSnapshot): ListSnapshot {
  if (hashCanonical(snapshot.entries) !== snapshot.versionHash) throw new ListSnapshotIntegrityError()
  return snapshot
}

export function createPostgresListSnapshots(client: () => SqlClient | Promise<SqlClient>): ListSnapshotStore {
  const run = asService(client)
  return {
    async latest(listId) {
      const [row] = await run((query) =>
        query(
          `select list_id, source_url, to_char(fetched_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as fetched_at, version_hash, entries::text as entries
           from app.list_snapshots where list_id = $1::text order by ord desc limit 1`,
          [listId],
        ),
      )
      if (row === undefined) return null
      return checked({
        listId: String(row['list_id']),
        sourceUrl: row['source_url'] === null || row['source_url'] === undefined ? null : String(row['source_url']),
        fetchedAt: String(row['fetched_at']),
        entries: JSON.parse(String(row['entries'])) as ListEntry[],
        versionHash: String(row['version_hash']),
      })
    },
    async save(snapshot) {
      checked(snapshot)
      await run((query) =>
        query(
          `insert into app.list_snapshots (list_id, source_url, fetched_at, version_hash, entry_count, entries)
           values ($1::text, $2::text, $3::text::timestamptz, $4::text, $5::text::integer, $6::text::jsonb)`,
          [snapshot.listId, snapshot.sourceUrl, snapshot.fetchedAt, snapshot.versionHash, String(snapshot.entries.length), JSON.stringify(snapshot.entries)],
        ),
      )
    },
  }
}

/** Local mode: the latest accepted snapshot of each list in one file. */
export function createFileListSnapshots(file: string): ListSnapshotStore {
  /*
   * Only a file that is not there yet means "no list in use". A file that
   * cannot be read or parsed is an error: read as empty, it would let any
   * download through the 80 per cent rule and then overwrite the list in use
   * (review, 10 December 2026).
   */
  const read = (): Record<string, ListSnapshot> => {
    let text: string
    try {
      text = fs.readFileSync(/*turbopackIgnore: true*/ file, 'utf8')
    } catch (error) {
      if ((error as { code?: string }).code === 'ENOENT') return {}
      throw error
    }
    const parsed = JSON.parse(text) as unknown
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) throw new ListSnapshotIntegrityError()
    return parsed as Record<string, ListSnapshot>
  }
  return {
    async latest(listId) {
      const held = read()[listId]
      return held === undefined ? null : checked(held)
    },
    async save(snapshot) {
      checked(snapshot)
      const next = { ...read(), [snapshot.listId]: snapshot }
      fs.mkdirSync(path.dirname(file), { recursive: true })
      const temporary = `${file}.${process.pid}.tmp`
      fs.writeFileSync(temporary, JSON.stringify(next), 'utf8')
      fs.renameSync(temporary, file)
    },
  }
}

