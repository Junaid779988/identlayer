/** Private file storage: local disk in local mode, private Supabase storage buckets in supabase mode. */
import { sha256Hex } from '@identlayer/core'
import fs from 'node:fs/promises'
import path from 'node:path'
import { NotConfiguredError, type StorageGateway, type StoredListing, type StoredObject } from './types'

/** A prefix to list under: a safe path with its trailing slash kept (`uploads/<org>/officer/`). */
function safePrefix(prefix: string): string {
  return prefix.endsWith('/') ? `${safeStoragePath(prefix.slice(0, -1))}/` : safeStoragePath(prefix)
}

/** Signed links expire in minutes (brief, section 10). Longer requests are cut to this. */
export const SIGNED_URL_MAX_TTL_SECONDS = 300

export class StoragePathError extends Error {
  constructor() {
    super('This storage path is not allowed')
    this.name = 'StoragePathError'
  }
}

/** A relative path with forward slashes and no way out of the store. */
export function safeStoragePath(input: string): string {
  if (typeof input !== 'string' || input.length === 0 || input.length > 512) throw new StoragePathError()
  if (/[\u0000-\u001f\\]/.test(input) || input.startsWith('/') || /^[A-Za-z]:/.test(input)) throw new StoragePathError()
  const parts = input.split('/')
  if (parts.some((part) => part.length === 0 || part === '.' || part === '..')) throw new StoragePathError()
  return parts.join('/')
}

/** Files on disk under `root` (in the app: `.data/uploads`). Every write returns the SHA-256 of what was stored. */
export function createLocalDiskStorage(root: string): StorageGateway {
  const resolve = (relative: string): string => path.join(root, ...safeStoragePath(relative).split('/'))
  return {
    async put(input): Promise<StoredObject> {
      const file = resolve(input.path)
      await fs.mkdir(path.dirname(file), { recursive: true })
      await fs.writeFile(file, input.bytes)
      return { path: safeStoragePath(input.path), sha256: sha256Hex(input.bytes), size: input.bytes.byteLength }
    },
    async get(relative) {
      try {
        return new Uint8Array(await fs.readFile(resolve(relative)))
      } catch (error) {
        if ((error as { code?: string }).code === 'ENOENT') return null
        throw error
      }
    },
    /* Local files have no public address. Pages stream them through the app. */
    async signedUrl() {
      return null
    },
    /* Every file under the prefix, with the time the file was last written (a stored path is never written again with other bytes). */
    async list(prefix) {
      const wanted = safePrefix(prefix)
      const found: StoredListing[] = []
      const walk = async (relative: string): Promise<void> => {
        let entries: import('node:fs').Dirent[]
        try {
          entries = await fs.readdir(path.join(root, ...relative.split('/').filter((part) => part.length > 0)), { withFileTypes: true })
        } catch (error) {
          if ((error as { code?: string }).code === 'ENOENT') return
          throw error
        }
        for (const entry of entries) {
          const child = relative.length === 0 ? entry.name : `${relative}/${entry.name}`
          if (entry.isDirectory()) await walk(child)
          else if (entry.isFile() && child.startsWith(wanted)) {
            const stat = await fs.stat(resolve(child))
            found.push({ path: child, size: stat.size, storedAt: stat.mtime.toISOString() })
          }
        }
      }
      const base = wanted.includes('/') ? wanted.slice(0, wanted.lastIndexOf('/')) : ''
      await walk(base)
      return found.sort((a, b) => (a.path < b.path ? -1 : 1))
    },
  }
}

/** In memory, for unit tests. */
export function createMemoryStorage(options: { now?: () => Date } = {}): StorageGateway & { paths(): string[] } {
  const files = new Map<string, Uint8Array>()
  const storedAt = new Map<string, string>()
  return {
    async list(prefix) {
      const wanted = safePrefix(prefix)
      return [...files.entries()]
        .filter(([key]) => key.startsWith(wanted))
        .map(([key, bytes]) => ({ path: key, size: bytes.byteLength, storedAt: storedAt.get(key) ?? null }))
        .sort((a, b) => (a.path < b.path ? -1 : 1))
    },
    async put(input) {
      const key = safeStoragePath(input.path)
      if (!storedAt.has(key)) storedAt.set(key, (options.now?.() ?? new Date()).toISOString())
      files.set(key, new Uint8Array(input.bytes))
      return { path: key, sha256: sha256Hex(input.bytes), size: input.bytes.byteLength }
    },
    async get(relative) {
      const bytes = files.get(safeStoragePath(relative))
      return bytes === undefined ? null : new Uint8Array(bytes)
    },
    async signedUrl() {
      return null
    },
    paths: () => [...files.keys()],
  }
}

/**
 * Storage whose writes are held in memory until `flush`, for work whose rows
 * may still be refused after its files are built (robustness pass,
 * 10 December 2026). The desk's buyer file and inspection export build their
 * files, then the desk's line is written, and only then are the files put in
 * storage: a refused line leaves no stored file with no row. A read sees the
 * held bytes first. Nothing is written until `flush`, which puts every held
 * file in the order it was written; a failed put stops it and throws.
 */
export function holdStorageWrites(real: StorageGateway): { storage: StorageGateway; flush(): Promise<void>; held(): string[] } {
  const held = new Map<string, { bytes: Uint8Array; contentType?: string }>()
  return {
    storage: {
      async put(input) {
        const key = safeStoragePath(input.path)
        const bytes = new Uint8Array(input.bytes)
        held.set(key, input.contentType === undefined ? { bytes } : { bytes, contentType: input.contentType })
        return { path: key, sha256: sha256Hex(bytes), size: bytes.byteLength }
      },
      async get(relative) {
        const bytes = held.get(safeStoragePath(relative))?.bytes
        return bytes === undefined ? real.get(relative) : new Uint8Array(bytes)
      },
      /* A held file has no address yet. */
      async signedUrl(relative, ttlSeconds, options) {
        return held.has(safeStoragePath(relative)) ? null : real.signedUrl(relative, ttlSeconds, options)
      },
      /* What is stored: held files are not stored yet. */
      ...(real.list !== undefined ? { list: (prefix: string) => (real.list as (prefix: string) => Promise<StoredListing[]>)(prefix) } : {}),
    },
    async flush() {
      for (const [path, file] of held) await real.put(file.contentType === undefined ? { path, bytes: file.bytes } : { path, bytes: file.bytes, contentType: file.contentType })
      held.clear()
    },
    held: () => [...held.keys()],
  }
}

/* Supabase storage --------------------------------------------------------- */

/**
 * The two private buckets (supabase/migrations/20261210201100_private_storage.sql).
 * Officer material: what a party uploads, the officer approval document,
 * reused identity documents and inspection packs (which hold reports). The
 * organisation's records: buyer files, their PDFs and programme documents.
 */
export const OFFICER_BUCKET = 'identlayer-officer'
export const RECORDS_BUCKET = 'identlayer-records'
const RECORD_PREFIXES = new Set(['files', 'renditions', 'programme'])

/** The bucket a path belongs in, by its first segment. Anything not known to be a record is officer material, the narrower of the two. */
export function bucketFor(path: string): typeof OFFICER_BUCKET | typeof RECORDS_BUCKET {
  const first = safeStoragePath(path).split('/')[0] ?? ''
  return RECORD_PREFIXES.has(first) ? RECORDS_BUCKET : OFFICER_BUCKET
}

/** A stored file whose bytes do not match the checksum recorded when it was stored, or one the app has no record of storing. Nothing is returned. */
export class StorageIntegrityError extends Error {
  constructor(reason: 'mismatch' | 'unrecorded' | 'missing') {
    super(
      reason === 'mismatch'
        ? 'A stored file does not match its recorded checksum'
        : reason === 'unrecorded'
          ? 'A stored file has no recorded checksum'
          : 'A recorded file is missing from storage',
    )
    this.name = 'StorageIntegrityError'
  }
}

/** A path that already holds a different file. Files are never replaced (evidence is append-only). */
export class StorageOverwriteError extends Error {
  constructor() {
    super('A different file is already stored at this path')
    this.name = 'StorageOverwriteError'
  }
}

/** Where the checksum of every stored file is kept (in supabase mode: private_files.objects, createStorageLedger in packages/db). */
export interface StorageChecksums {
  find(bucket: string, path: string): Promise<{ sha256: string; size: number } | null>
  record(entry: { bucket: string; path: string; sha256: string; size: number; contentType?: string | null }): Promise<'recorded' | 'exists'>
  /** Every recorded file of the bucket under the prefix, with when it was recorded (private_files.objects created_at). */
  list?(bucket: string, prefix: string): Promise<Array<{ path: string; size: number; storedAt: string }>>
}

/** In memory, for tests. */
export function createMemoryChecksums(): StorageChecksums & { entries(): Array<{ bucket: string; path: string; sha256: string }> } {
  const rows = new Map<string, { bucket: string; path: string; sha256: string; size: number; storedAt: string }>()
  return {
    find: async (bucket, path) => rows.get(`${bucket}/${path}`) ?? null,
    async record(entry) {
      const key = `${entry.bucket}/${entry.path}`
      if (rows.has(key)) return 'exists'
      rows.set(key, { bucket: entry.bucket, path: entry.path, sha256: entry.sha256, size: entry.size, storedAt: new Date().toISOString() })
      return 'recorded'
    },
    list: async (bucket, prefix) =>
      [...rows.values()].filter((row) => row.bucket === bucket && row.path.startsWith(prefix)).map((row) => ({ path: row.path, size: row.size, storedAt: row.storedAt })),
    entries: () => [...rows.values()],
  }
}

/**
 * The part of supabase-js's storage client this gateway calls, as
 * @supabase/storage-js 2.120.0 types it (dist/index.d.mts, StorageFileApi):
 * `upload(path, fileBody, fileOptions)`, `download(path)` (a Blob) and
 * `createSignedUrl(path, expiresIn)`. Each answers `{ data, error }`.
 */
export interface StorageFileApiLike {
  /**
   * `list(path, options)` in storage-js 2.120.0 (StorageFileApi.list, dist/index.d.mts; POST
   * `object/list/<bucket>` with `{ prefix, limit, offset, sortBy }`, dist/index.mjs): the files
   * and folders directly inside a folder, 100 at a time by default. A folder's entry has
   * `id: null` and no metadata (FileObject).
   */
  list(path?: string, options?: { limit?: number; offset?: number; sortBy?: { column?: string; order?: string } }): Promise<{ data: StorageListEntryLike[] | null; error: StorageErrorLike | null }>
  upload(path: string, body: Uint8Array, options: { contentType?: string; upsert: boolean; cacheControl: string }): Promise<{ data: { path: string } | null; error: StorageErrorLike | null }>
  download(path: string): PromiseLike<{ data: Blob | null; error: StorageErrorLike | null }>
  createSignedUrl(path: string, expiresIn: number): Promise<{ data: { signedUrl: string } | null; error: StorageErrorLike | null }>
}

/** FileObject in storage-js 2.120.0 (dist/index.d.mts), the fields this gateway reads. `metadata.size` is the file's size in bytes (FileMetadata). */
export interface StorageListEntryLike {
  name: string
  id: string | null
  created_at: string | null
  metadata: { size?: number } | null
}

/** How many entries one list request asks for: storage-js's own default (DEFAULT_SEARCH_OPTIONS.limit, dist/index.mjs). */
const LIST_PAGE = 100

/** StorageApiError in storage-js 2.120.0: `status` (HTTP), `statusCode` and `code` (from the answer's body). */
interface StorageErrorLike {
  message: string
  status?: number
  statusCode?: string
  code?: string
}

export interface StorageClientLike {
  from(bucket: string): StorageFileApiLike
}

/**
 * Not found, read as storage-js 2.120.0 reads it in `exists()`: code
 * `NoSuchKey`, or HTTP 404. The `statusCode` "404" form is also taken.
 */
function notFound(error: StorageErrorLike): boolean {
  return error.code === 'NoSuchKey' || error.status === 404 || error.statusCode === '404'
}

/**
 * Already there: HTTP 409, `statusCode` "409", or the code `ResourceAlreadyExists`
 * (an upload with `upsert: false` to a taken path). The code is one the
 * StorageApiError.code comment of storage-js 2.120.0 names (dist/index.d.mts).
 * Whichever the project sends, the file there is downloaded and compared.
 */
function alreadyThere(error: StorageErrorLike): boolean {
  return error.status === 409 || error.statusCode === '409' || error.code === 'ResourceAlreadyExists'
}

class StorageRequestError extends Error {
  constructor(what: string, error: StorageErrorLike) {
    /* The provider's message names the path at most, never a key. */
    super(`Storage ${what} failed (${error.status ?? 'no status'}): ${error.message}`)
    this.name = 'StorageRequestError'
  }
}

export interface SupabaseStorageOptions {
  /** The storage client: supabase-js's `client.storage`. Built from the environment when left out. */
  client?: StorageClientLike
  /** Where checksums are kept. Defaults to private_files.objects on SUPABASE_DB_URL. */
  checksums?: StorageChecksums
}

/**
 * `supabase` mode: two private buckets, uploads by the server with the
 * service role key, signed links of at most SIGNED_URL_MAX_TTL_SECONDS, and a
 * checksum check on every read.
 *
 *  - put: the bytes' SHA-256 is computed here. A path already recorded with
 *    the same bytes is not uploaded again; with different bytes it is refused
 *    (StorageOverwriteError). Uploads never overwrite (`upsert: false`); the
 *    checksum is recorded after the upload succeeds.
 *  - get: the recorded checksum is read first, then the file; bytes that do not
 *    match, a file with no record, or a recorded file that is gone, throw
 *    StorageIntegrityError. A path with neither answers null, as the local
 *    store does.
 *  - signedUrl: only for a recorded file whose stored bytes match its
 *    recorded checksum now (the same check as get, made before signing),
 *    for min(ttl, 300) seconds. What the link then serves is not checked
 *    again by the app: nothing but the server writes to these buckets (no
 *    write policy on storage.objects, 20261210201100_private_storage.sql),
 *    every upload is `upsert: false` so a stored path is never written again, so the
 *    bytes checked are the bytes served for the life of the link. A file
 *    changed in the project by someone holding the service role key in those
 *    five minutes is outside this guarantee (hardening, 10 December 2026).
 *
 * Built lazily: without SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (or
 * SUPABASE_DB_URL for the checksums) each call throws NotConfiguredError, as
 * the seam did.
 */
export function createSupabaseStorage(options: SupabaseStorageOptions = {}): StorageGateway {
  let client: Promise<StorageClientLike> | null = null
  let checksums: Promise<StorageChecksums> | null = null
  const storage = (): Promise<StorageClientLike> => {
    if (options.client !== undefined) return Promise.resolve(options.client)
    client ??= storageClientFromEnv().catch((error: unknown) => {
      client = null
      throw error
    })
    return client
  }
  const ledger = (): Promise<StorageChecksums> => {
    if (options.checksums !== undefined) return Promise.resolve(options.checksums)
    checksums ??= ledgerFromEnv().catch((error: unknown) => {
      checksums = null
      throw error
    })
    return checksums
  }

  async function download(bucket: string, path: string): Promise<Uint8Array | null> {
    const { data, error } = await (await storage()).from(bucket).download(path)
    if (error !== null) {
      if (notFound(error)) return null
      throw new StorageRequestError('download', error)
    }
    if (data === null) return null
    return new Uint8Array(await data.arrayBuffer())
  }

  return {
    async put(input): Promise<StoredObject> {
      const path = safeStoragePath(input.path)
      const bucket = bucketFor(path)
      const bytes = new Uint8Array(input.bytes)
      const sha256 = sha256Hex(bytes)
      const stored: StoredObject = { path, sha256, size: bytes.byteLength }
      const known = await (await ledger()).find(bucket, path)
      if (known !== null) {
        if (known.sha256 === sha256) return stored
        throw new StorageOverwriteError()
      }
      const { error } = await (await storage())
        .from(bucket)
        .upload(path, bytes, { contentType: input.contentType ?? 'application/octet-stream', upsert: false, cacheControl: '0' })
      if (error !== null) {
        if (!alreadyThere(error)) throw new StorageRequestError('upload', error)
        /* Stored before, but not recorded (a write that failed after the upload). Keep it only if it is the same file. */
        const there = await download(bucket, path)
        if (there === null || sha256Hex(there) !== sha256) throw new StorageOverwriteError()
      }
      const recorded = await (await ledger()).record({ bucket, path, sha256, size: bytes.byteLength, contentType: input.contentType ?? null })
      if (recorded === 'exists') {
        const now = await (await ledger()).find(bucket, path)
        if (now?.sha256 !== sha256) throw new StorageOverwriteError()
      }
      return stored
    },
    async get(relative) {
      const path = safeStoragePath(relative)
      const bucket = bucketFor(path)
      const known = await (await ledger()).find(bucket, path)
      const bytes = await download(bucket, path)
      if (known === null && bytes === null) return null
      if (known === null) throw new StorageIntegrityError('unrecorded')
      if (bytes === null) throw new StorageIntegrityError('missing')
      if (bytes.byteLength !== known.size || sha256Hex(bytes) !== known.sha256) throw new StorageIntegrityError('mismatch')
      return bytes
    },
    async signedUrl(relative, ttlSeconds, signOptions = {}) {
      const path = safeStoragePath(relative)
      const bucket = bucketFor(path)
      const known = await (await ledger()).find(bucket, path)
      const expected = signOptions.sha256
      /* With no ledger row, only a caller that names the bytes' hash gets a link, and only for bytes that have it. */
      if (known === null && expected === undefined) return null
      /* Verify before signing: a file that no longer matches its checksum, or is gone, gets no link. */
      const bytes = await download(bucket, path)
      if (bytes === null) {
        if (known === null) return null
        throw new StorageIntegrityError('missing')
      }
      if (known !== null && (bytes.byteLength !== known.size || sha256Hex(bytes) !== known.sha256)) throw new StorageIntegrityError('mismatch')
      if (expected !== undefined && sha256Hex(bytes) !== expected) throw new StorageIntegrityError('mismatch')
      const seconds = Math.max(1, Math.min(Math.floor(Number.isFinite(ttlSeconds) ? ttlSeconds : SIGNED_URL_MAX_TTL_SECONDS), SIGNED_URL_MAX_TTL_SECONDS))
      const { data, error } = await (await storage()).from(bucket).createSignedUrl(path, seconds)
      if (error !== null) {
        if (notFound(error)) return null
        throw new StorageRequestError('signing', error)
      }
      return data?.signedUrl ?? null
    },
    /*
     * What is stored under a prefix: the bucket's own objects in the prefix's folder, read against
     * the ledger (leftovers pass, 11 December 2026). Before, only the ledger was read, so a file
     * uploaded whose ledger row was never written (the write after the upload failed, or the server
     * stopped between them) was listed nowhere. Each object is listed with the ledger's size and time
     * where a row exists, else the bucket's (FileObject `metadata.size`, `created_at`), and
     * `recorded: false`. A ledger row whose object is gone is still listed, as recorded. Only the
     * folder the prefix names is read, not folders inside it: the officer document folder
     * (`uploads/<org>/officer/`) holds files only.
     */
    async list(prefix) {
      const wanted = safePrefix(prefix)
      const bucket = bucketFor(wanted.replace(/\/$/, ''))
      const checksums = await ledger()
      const rows = checksums.list === undefined ? [] : await checksums.list(bucket, wanted)
      const found = new Map<string, StoredListing>(rows.map((row) => [row.path, { path: row.path, size: row.size, storedAt: row.storedAt, recorded: true }]))
      const folder = wanted.endsWith('/') ? wanted.slice(0, -1) : wanted.includes('/') ? wanted.slice(0, wanted.lastIndexOf('/')) : ''
      const files = (await storage()).from(bucket)
      for (let offset = 0; ; offset += LIST_PAGE) {
        const { data, error } = await files.list(folder, { limit: LIST_PAGE, offset, sortBy: { column: 'name', order: 'asc' } })
        if (error !== null) throw new StorageRequestError('listing', error)
        const page = data ?? []
        for (const entry of page) {
          if (entry.id === null) continue
          const path = folder.length === 0 ? entry.name : `${folder}/${entry.name}`
          if (!path.startsWith(wanted) || found.has(path)) continue
          found.set(path, { path, size: entry.metadata?.size ?? 0, storedAt: entry.created_at, recorded: false })
        }
        if (page.length < LIST_PAGE) break
      }
      return [...found.values()].sort((a, b) => (a.path < b.path ? -1 : 1))
    },
  }
}

/** supabase-js's storage client on SUPABASE_URL with the service role key. Server only; the key never leaves the server. */
export async function storageClientFromEnv(env: Readonly<Record<string, string | undefined>> = process.env, fetchImpl?: typeof fetch): Promise<StorageClientLike> {
  const { isAcceptableProjectUrl, supabaseServiceRoleKey, SUPABASE_SETTINGS } = await import('../auth/config')
  const url = env[SUPABASE_SETTINGS.url]?.trim().replace(/\/+$/, '') ?? ''
  const serviceKey = supabaseServiceRoleKey(env)
  if (!isAcceptableProjectUrl(url) || serviceKey === null) throw new NotConfiguredError('Supabase storage (SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY)')
  const { createClient } = await import('@supabase/supabase-js')
  const supabase = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    ...(fetchImpl !== undefined ? { global: { fetch: fetchImpl } } : {}),
  })
  return supabase.storage as unknown as StorageClientLike
}

async function ledgerFromEnv(): Promise<StorageChecksums> {
  const [{ getSupabaseSqlClient }, { createStorageLedger }] = await Promise.all([import('../auth/database'), import('@identlayer/db')])
  return createStorageLedger(getSupabaseSqlClient())
}
