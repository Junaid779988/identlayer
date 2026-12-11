/**
 * The app's ledger of the files it stored in Supabase storage: one row per
 * file with its SHA-256 and size (private_files.objects,
 * supabase/migrations/20261210201100_private_storage.sql). Written when a file
 * is stored, read before every read so the bytes can be checked. Append-only:
 * a second checksum for the same path is refused by the database (23505). Runs
 * as the service role; nobody signed in reaches it.
 */
import { sqlState, type SqlClient } from './sql'

export interface StoredChecksum {
  bucket: string
  path: string
  sha256: string
  size: number
}

export interface StorageLedger {
  find(bucket: string, path: string): Promise<StoredChecksum | null>
  /** Records a new file. `exists` when the path already has a checksum (the caller compares it). */
  record(entry: StoredChecksum & { contentType?: string | null }): Promise<'recorded' | 'exists'>
  /**
   * Every recorded file of the bucket whose path starts with the prefix, with
   * when it was recorded (created_at). Read-only; for the platform's list of
   * officer approval documents no approval names (shares leftovers pass,
   * 11 December 2026).
   */
  list(bucket: string, prefix: string): Promise<Array<{ path: string; size: number; storedAt: string }>>
}

export function createStorageLedger(client: SqlClient): StorageLedger {
  const asService = <T>(fn: (query: (text: string, params: Array<string | null>) => Promise<Array<Record<string, unknown>>>) => Promise<T>) =>
    client.transaction(async (tx) => {
      await tx.query(`select set_config('request.jwt.claims', $1::text, true), set_config('role', 'service_role', true)`, [JSON.stringify({ role: 'service_role' })])
      return fn((text, params) => tx.query(text, params))
    })
  return {
    async find(bucket, path) {
      const rows = await asService((query) => query(`select bucket, path, sha256, size::text as size from private_files.objects where bucket = $1::text and path = $2::text`, [bucket, path]))
      const [row] = rows
      return row === undefined ? null : { bucket: String(row['bucket']), path: String(row['path']), sha256: String(row['sha256']), size: Number(row['size']) }
    },
    async list(bucket, prefix) {
      /* starts_with, not like: a prefix holding % or _ is matched as written. */
      const rows = await asService((query) =>
        query(`select path, size::text as size, created_at as stored_at from private_files.objects where bucket = $1::text and starts_with(path, $2::text) order by path`, [bucket, prefix]),
      )
      return rows.map((row) => ({ path: String(row['path']), size: Number(row['size']), storedAt: new Date(row['stored_at'] as string | Date).toISOString() }))
    },
    async record(entry) {
      try {
        await asService((query) =>
          query(`insert into private_files.objects (bucket, path, sha256, size, content_type) values ($1::text, $2::text, $3::text, $4::text::bigint, $5::text)`, [
            entry.bucket,
            entry.path,
            entry.sha256,
            String(entry.size),
            entry.contentType ?? null,
          ]),
        )
        return 'recorded'
      } catch (error) {
        if (sqlState(error) === '23505') return 'exists'
        throw error
      }
    },
  }
}
