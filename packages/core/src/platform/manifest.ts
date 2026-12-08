/**
 * Manifests for issued buyer files and inspection packs.
 *
 * A manifest lists every entry of an issued file with its path, size in bytes
 * and SHA-256. The root hash is the SHA-256 of the canonical JSON (./hash.ts)
 * of `{ version, entries }` with entries sorted by path. Before a file is
 * served, verifyManifest reads every entry again and refuses on any difference
 * (brief, section 15).
 */
import { hashCanonical, isSha256Hex, sha256Hex } from './hash'

export const MANIFEST_VERSION = 1

export interface ManifestEntry {
  /** Path inside the pack, with forward slashes, for example `documents/passport.pdf`. */
  path: string
  /** Size in bytes. */
  size: number
  sha256: string
}

export interface Manifest {
  version: typeof MANIFEST_VERSION
  /** Sorted by path. */
  entries: ManifestEntry[]
  rootHash: string
}

export interface ManifestSource {
  path: string
  bytes: Uint8Array
}

export class ManifestError extends Error {
  /** The entry that failed, or null when the manifest itself is wrong. */
  readonly entry: string | null
  constructor(message: string, entry: string | null) {
    super(message)
    this.name = 'ManifestError'
    this.entry = entry
  }
}

function comparePaths(a: ManifestEntry, b: ManifestEntry): number {
  return a.path < b.path ? -1 : a.path > b.path ? 1 : 0
}

/** Longest path a manifest accepts, in UTF-16 code units. */
export const MANIFEST_PATH_MAX_LENGTH = 1024

/** C0 and C1 control characters, including NUL, which cuts a path short in many storage layers. */
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f-\u009f]/
/** A Windows drive prefix such as `C:`, which makes a path absolute on that system. */
const DRIVE_PREFIX = /^[A-Za-z]:/

function checkPath(path: unknown): asserts path is string {
  if (typeof path !== 'string') throw new ManifestError('An entry has no path', null)
  if (path.length === 0) throw new ManifestError('An entry has an empty path', path)
  if (path.length > MANIFEST_PATH_MAX_LENGTH) throw new ManifestError('An entry path is too long', null)
  if (CONTROL_CHARACTERS.test(path)) throw new ManifestError('An entry path contains a control character', null)
  if (
    path.startsWith('/') ||
    DRIVE_PREFIX.test(path) ||
    path.includes('\\') ||
    path.split('/').some((part) => part === '..' || part === '.' || part === '' || part !== part.trim())
  ) {
    throw new ManifestError(`Entry path "${path}" must be relative, with forward slashes and no dot segments`, path)
  }
  /* The root hash is taken over NFC text (./hash.ts), so a path in another form would not be told apart. */
  if (path !== path.normalize('NFC')) {
    throw new ManifestError(`Entry path "${path}" is not in Unicode NFC`, path)
  }
}

/** Two paths that differ only by case name the same file on storage that ignores case. */
function pathKey(path: string): string {
  return path.toLowerCase()
}

/** Root hash over entries sorted by path. */
export function computeRootHash(entries: readonly ManifestEntry[]): string {
  const sorted = entries
    .map((entry) => ({ path: entry.path, size: entry.size, sha256: entry.sha256 }))
    .sort(comparePaths)
  return hashCanonical({ version: MANIFEST_VERSION, entries: sorted })
}

/** Build a manifest from entries that already carry their size and hash. */
export function manifestFromEntries(entries: readonly ManifestEntry[]): Manifest {
  if (entries.length === 0) throw new ManifestError('A manifest needs at least one entry', null)
  const seen = new Set<string>()
  const sorted: ManifestEntry[] = []
  for (const entry of entries) {
    if (entry === null || typeof entry !== 'object') throw new ManifestError('A manifest entry is not an object', null)
    checkPath(entry.path)
    if (seen.has(pathKey(entry.path))) throw new ManifestError(`Entry "${entry.path}" is listed twice`, entry.path)
    seen.add(pathKey(entry.path))
    if (!Number.isSafeInteger(entry.size) || entry.size < 0) {
      throw new ManifestError(`Entry "${entry.path}" has an invalid size`, entry.path)
    }
    if (typeof entry.sha256 !== 'string' || !isSha256Hex(entry.sha256)) {
      throw new ManifestError(`Entry "${entry.path}" has an invalid hash`, entry.path)
    }
    sorted.push({ path: entry.path, size: entry.size, sha256: entry.sha256 })
  }
  sorted.sort(comparePaths)
  return { version: MANIFEST_VERSION, entries: sorted, rootHash: computeRootHash(sorted) }
}

/** Build a manifest from the bytes of each entry. */
export function buildManifest(sources: readonly ManifestSource[]): Manifest {
  return manifestFromEntries(
    sources.map((source) => ({ path: source.path, size: source.bytes.byteLength, sha256: sha256Hex(source.bytes) })),
  )
}

export type ManifestCheck =
  | { ok: true }
  | {
      ok: false
      /** Path of the entry that failed, or null when the manifest itself does not add up. */
      entry: string | null
      reason: string
    }

/** Reads the stored bytes of one entry. Returns null when the entry is not there. */
export type ReadEntry = (path: string) => Uint8Array | null | Promise<Uint8Array | null>

export interface VerifyManifestOptions {
  /**
   * The root hash recorded when the file was issued, kept apart from the
   * manifest (`files.root_hash`). Without it a manifest whose entries and root
   * hash were both rewritten still adds up, because the hash carries no secret.
   */
  expectedRootHash?: string
  /**
   * Every path now present in the stored pack. When given, a path that the
   * manifest does not list is refused, so nothing can be slipped into a pack.
   */
  storedPaths?: readonly string[] | (() => readonly string[] | Promise<readonly string[]>)
}

/**
 * Recompute everything and refuse on the first mismatch, naming the entry.
 * Checks, in order: the manifest's own shape and root hash, the recorded root
 * hash when given, each entry's presence, size and hash, and then, when the
 * stored paths are given, that storage holds nothing the manifest does not
 * list. Entries are read one at a time.
 */
export async function verifyManifest(manifest: Manifest, readEntry: ReadEntry, options: VerifyManifestOptions = {}): Promise<ManifestCheck> {
  let rebuilt: Manifest
  try {
    if (manifest === null || typeof manifest !== 'object' || !Array.isArray(manifest.entries)) {
      return { ok: false, entry: null, reason: 'Manifest is not readable' }
    }
    if (manifest.version !== MANIFEST_VERSION) {
      return { ok: false, entry: null, reason: 'Manifest version is not supported' }
    }
    rebuilt = manifestFromEntries(manifest.entries)
  } catch (error) {
    if (error instanceof ManifestError) return { ok: false, entry: error.entry, reason: error.message }
    throw error
  }
  if (rebuilt.rootHash !== manifest.rootHash) {
    return { ok: false, entry: null, reason: 'Root hash does not match the listed entries' }
  }
  if (options.expectedRootHash !== undefined && options.expectedRootHash !== rebuilt.rootHash) {
    return { ok: false, entry: null, reason: 'Root hash does not match the one recorded when the file was issued' }
  }
  for (const entry of rebuilt.entries) {
    const bytes = await readEntry(entry.path)
    if (bytes === null || bytes === undefined) return { ok: false, entry: entry.path, reason: `Entry "${entry.path}" is missing` }
    if (bytes.byteLength !== entry.size) {
      return { ok: false, entry: entry.path, reason: `Entry "${entry.path}" has changed size` }
    }
    if (sha256Hex(bytes) !== entry.sha256) {
      return { ok: false, entry: entry.path, reason: `Entry "${entry.path}" no longer matches its hash` }
    }
  }
  if (options.storedPaths !== undefined) {
    const stored = typeof options.storedPaths === 'function' ? await options.storedPaths() : options.storedPaths
    const listed = new Set(rebuilt.entries.map((entry) => entry.path))
    for (const path of stored) {
      if (!listed.has(path)) return { ok: false, entry: path, reason: `Entry "${path}" is in storage but not in the manifest` }
    }
  }
  return { ok: true }
}

/** verifyManifest that throws, for code paths that must not serve on failure. */
export async function assertManifest(manifest: Manifest, readEntry: ReadEntry, options: VerifyManifestOptions = {}): Promise<void> {
  const check = await verifyManifest(manifest, readEntry, options)
  if (!check.ok) throw new ManifestError(check.reason, check.entry)
}
