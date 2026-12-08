/** Private file storage: local disk in local mode, Supabase storage behind a seam. */
import { sha256Hex } from '@identlayer/core'
import fs from 'node:fs/promises'
import path from 'node:path'
import { NotConfiguredError, type StorageGateway, type StoredObject } from './types'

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
  }
}

/** In memory, for unit tests. */
export function createMemoryStorage(): StorageGateway & { paths(): string[] } {
  const files = new Map<string, Uint8Array>()
  return {
    async put(input) {
      const key = safeStoragePath(input.path)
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
 * Seam for `supabase` mode. To fill in: a private bucket, uploads through the
 * service client, and `createSignedUrl(path, min(ttl, SIGNED_URL_MAX_TTL_SECONDS))`.
 * Callers already go through the StorageGateway interface, so nothing else changes.
 */
export function createSupabaseStorage(): StorageGateway {
  const refuse = (): never => {
    throw new NotConfiguredError('Supabase storage')
  }
  return { put: async () => refuse(), get: async () => refuse(), signedUrl: async () => refuse() }
}
