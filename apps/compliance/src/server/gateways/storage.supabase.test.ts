/**
 * Supabase storage in supabase mode (createSupabaseStorage), through the real
 * supabase-js client with a fake HTTP layer in place of the project.
 *
 * The fake answers the requests @supabase/storage-js 2.120.0 makes, read from
 * its source and types (node_modules/@supabase/storage-js/dist/index.mjs and
 * index.d.mts):
 *  - upload: POST <url>/storage/v1/object/<bucket>/<path>, the bytes as the
 *    body, headers `x-upsert` and `content-type`; it reads `Id` and `Key` from
 *    the JSON answer (uploadOrUpdate);
 *  - download: GET <url>/storage/v1/object/<bucket>/<path>, the bytes as the
 *    answer (download, BlobDownloadBuilder);
 *  - signed link: POST <url>/storage/v1/object/sign/<bucket>/<path> with
 *    `{ expiresIn }`, answered `{ signedURL }`, which the client prefixes with
 *    the storage address (createSignedUrl);
 *  - list: POST <url>/storage/v1/object/list/<bucket> with `{ prefix, limit,
 *    offset, sortBy }`, answered with an array of FileObject (`name` relative
 *    to the folder, `id` null for a folder, `created_at`, `metadata.size`)
 *    (list; leftovers pass, 11 December 2026);
 *  - an error: a non-2xx answer whose JSON `statusCode`, `code` and `message`
 *    become StorageApiError's fields (handleError).
 * The answers' own shapes beyond those fields are not confirmed against a
 * hosted project (open question 125).
 *
 * The checksum ledger runs in memory here, and on PGlite (private_files.objects)
 * in the last block.
 */
import { createStorageLedger } from '@identlayer/db'
import { createServerTestDatabase, createTestDatabase } from '@identlayer/db/testing'
import { sha256Hex } from '@identlayer/core'
import { describe, expect, it } from 'vitest'
import {
  bucketFor,
  createMemoryChecksums,
  createSupabaseStorage,
  OFFICER_BUCKET,
  RECORDS_BUCKET,
  SIGNED_URL_MAX_TTL_SECONDS,
  StorageIntegrityError,
  StorageOverwriteError,
  StoragePathError,
  storageClientFromEnv,
  type StorageChecksums,
} from './storage'
import { NotConfiguredError } from './types'

const PROJECT = 'https://demo-project.supabase.co'
const SERVICE_KEY = 'demo-service-role-key'
const ORG = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c01'
const PARTY = 'b2c3d4e5-f6a7-4b8c-9d0e-000000000001'

interface Seen {
  method: string
  path: string
  headers: Headers
  body: Uint8Array | null
}

/** Supabase Storage as far as storage-js 2.120.0 talks to it. `errors` picks the status the project answers errors with. */
function fakeProject(options: { errors?: 'http' | 'status-400' } = {}) {
  const objects = new Map<string, Uint8Array>()
  const created = new Map<string, string>()
  const seen: Seen[] = []
  const error = (status: number, statusCode: string, code: string, message: string) =>
    new Response(JSON.stringify({ statusCode, code, error: code, message }), {
      status: options.errors === 'status-400' ? 400 : status,
      headers: { 'content-type': 'application/json' },
    })
  const fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const request = new Request(input, init)
    const url = new URL(request.url)
    const body = request.method === 'GET' || request.method === 'HEAD' ? null : new Uint8Array(await request.arrayBuffer())
    seen.push({ method: request.method, path: decodeURI(url.pathname), headers: request.headers, body })
    if (url.origin !== PROJECT) return error(404, '404', 'NotFound', 'Unknown host')
    if (request.headers.get('authorization') !== `Bearer ${SERVICE_KEY}`) return error(403, '403', 'Unauthorized', 'Invalid key')
    const route = decodeURI(url.pathname).replace(/^\/storage\/v1\//, '')
    if (request.method === 'POST' && route.startsWith('object/list/')) {
      const bucket = route.slice('object/list/'.length)
      const { prefix, limit, offset } = JSON.parse(new TextDecoder().decode(body ?? new Uint8Array())) as { prefix: string; limit: number; offset: number }
      const folder = `${bucket}/${prefix === '' ? '' : `${prefix}/`}`
      const names = new Map<string, Record<string, unknown>>()
      for (const [key, value] of objects) {
        if (!key.startsWith(folder)) continue
        const rest = key.slice(folder.length)
        const name = rest.split('/')[0] ?? rest
        if (rest.includes('/')) names.set(name, { name, id: null, created_at: null, updated_at: null, last_accessed_at: null, metadata: null })
        else names.set(name, { name, id: `demo-id-${name}`, created_at: created.get(key) ?? null, updated_at: null, last_accessed_at: null, metadata: { size: value.byteLength, mimetype: 'application/pdf' } })
      }
      return Response.json([...names.values()].sort((a, b) => (String(a['name']) < String(b['name']) ? -1 : 1)).slice(offset, offset + limit))
    }
    if (request.method === 'POST' && route.startsWith('object/sign/')) {
      const key = route.slice('object/sign/'.length)
      if (!objects.has(key)) return error(404, '404', 'NoSuchKey', 'Object not found')
      const { expiresIn } = JSON.parse(new TextDecoder().decode(body ?? new Uint8Array())) as { expiresIn: number }
      return Response.json({ signedURL: `/object/sign/${key}?token=demo-token-${expiresIn}` })
    }
    if (request.method === 'POST' && route.startsWith('object/')) {
      const key = route.slice('object/'.length)
      if (objects.has(key) && request.headers.get('x-upsert') !== 'true') return error(409, '409', 'Duplicate', 'The resource already exists')
      objects.set(key, body ?? new Uint8Array())
      if (!created.has(key)) created.set(key, new Date().toISOString())
      return Response.json({ Id: `demo-${objects.size}`, Key: key })
    }
    if (request.method === 'GET' && route.startsWith('object/')) {
      const bytes = objects.get(route.slice('object/'.length))
      if (bytes === undefined) return error(404, '404', 'NoSuchKey', 'Object not found')
      return new Response(new Uint8Array(bytes).buffer as ArrayBuffer, { status: 200, headers: { 'content-type': 'application/octet-stream' } })
    }
    return error(400, '400', 'InvalidRequest', 'Not served by the fake')
  }
  return { objects, created, seen, fetch }
}

async function world(options: { errors?: 'http' | 'status-400'; checksums?: StorageChecksums } = {}) {
  const project = fakeProject(options)
  const client = await storageClientFromEnv({ SUPABASE_URL: PROJECT, SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY }, project.fetch as typeof fetch)
  const checksums = options.checksums ?? createMemoryChecksums()
  return { project, checksums, storage: createSupabaseStorage({ client, checksums }) }
}

const bytes = (text: string) => new TextEncoder().encode(text)
const upload = `uploads/${ORG}/${PARTY}/${sha256Hex(bytes('Demo statement'))}.pdf`

describe('Supabase storage: buckets', () => {
  it('keeps officer material and the organisation records apart, and unknown kinds with officer material', () => {
    for (const path of [upload, `uploads/${ORG}/officer/x.pdf`, `inspection/${ORG}/h/pack.json`, `inspection-zips/${ORG}/h/inspection.zip`, `reuse/${ORG}/${PARTY}/h.json`, `other/${ORG}/x`]) {
      expect(bucketFor(path), path).toBe(OFFICER_BUCKET)
    }
    for (const path of [`files/${ORG}/h/deal.json`, `renditions/${ORG}/h/buyer-file.pdf`, `programme/${ORG}/policies/h.pdf`]) expect(bucketFor(path), path).toBe(RECORDS_BUCKET)
    expect(() => bucketFor('../uploads/x')).toThrow(StoragePathError)
  })
})

describe('Supabase storage: writing', () => {
  it('uploads with the service key, never overwriting, into the right private bucket, and records the checksum', async () => {
    const { project, checksums, storage } = await world()
    const stored = await storage.put({ path: upload, bytes: bytes('Demo statement'), contentType: 'application/pdf' })
    expect(stored).toEqual({ path: upload, sha256: sha256Hex(bytes('Demo statement')), size: 14 })
    const [request] = project.seen
    expect(request?.method).toBe('POST')
    expect(request?.path).toBe(`/storage/v1/object/${OFFICER_BUCKET}/${upload}`)
    expect(request?.headers.get('x-upsert')).toBe('false')
    expect(request?.headers.get('content-type')).toBe('application/pdf')
    expect(request?.headers.get('authorization')).toBe(`Bearer ${SERVICE_KEY}`)
    expect(new TextDecoder().decode(request?.body ?? new Uint8Array())).toBe('Demo statement')
    expect(await checksums.find(OFFICER_BUCKET, upload)).toMatchObject({ sha256: stored.sha256, size: 14 })

    await storage.put({ path: `files/${ORG}/h/deal.json`, bytes: bytes('{}'), contentType: 'application/json' })
    expect(project.seen.at(-1)?.path).toBe(`/storage/v1/object/${RECORDS_BUCKET}/files/${ORG}/h/deal.json`)
  })

  it('stores the same file once, and refuses different bytes at a stored path', async () => {
    const { project, storage } = await world()
    await storage.put({ path: upload, bytes: bytes('Demo statement') })
    await storage.put({ path: upload, bytes: bytes('Demo statement') })
    expect(project.seen.filter((request) => request.method === 'POST')).toHaveLength(1)
    await expect(storage.put({ path: upload, bytes: bytes('Demo forged statement') })).rejects.toBeInstanceOf(StorageOverwriteError)
    expect(new TextDecoder().decode(project.objects.get(`${OFFICER_BUCKET}/${upload}`))).toBe('Demo statement')
  })

  for (const errors of ['http', 'status-400'] as const) {
    it(`after an upload whose record failed, keeps the same file and refuses another (errors as ${errors})`, async () => {
      const { project, checksums, storage } = await world({ errors })
      project.objects.set(`${OFFICER_BUCKET}/${upload}`, bytes('Demo statement'))
      await storage.put({ path: upload, bytes: bytes('Demo statement') })
      expect(await checksums.find(OFFICER_BUCKET, upload)).not.toBeNull()
      const other = `uploads/${ORG}/${PARTY}/other.pdf`
      project.objects.set(`${OFFICER_BUCKET}/${other}`, bytes('Demo planted file'))
      await expect(storage.put({ path: other, bytes: bytes('Demo statement') })).rejects.toBeInstanceOf(StorageOverwriteError)
      expect(await checksums.find(OFFICER_BUCKET, other)).toBeNull()
    })
  }

  it('reads a taken path from the error code alone (ResourceAlreadyExists, named in StorageApiError.code of storage-js 2.120.0)', async () => {
    const project = fakeProject()
    const fetchByCode = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const answer = await project.fetch(input, init)
      if (answer.status !== 409) return answer
      return new Response(JSON.stringify({ statusCode: '400', code: 'ResourceAlreadyExists', error: 'ResourceAlreadyExists', message: 'The resource already exists' }), {
        status: 400,
        headers: { 'content-type': 'application/json' },
      })
    }
    const client = await storageClientFromEnv({ SUPABASE_URL: PROJECT, SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY }, fetchByCode as typeof fetch)
    const checksums = createMemoryChecksums()
    const storage = createSupabaseStorage({ client, checksums })
    project.objects.set(`${OFFICER_BUCKET}/${upload}`, bytes('Demo statement'))
    await storage.put({ path: upload, bytes: bytes('Demo statement') })
    expect(await checksums.find(OFFICER_BUCKET, upload)).not.toBeNull()
    const other = `uploads/${ORG}/${PARTY}/other.pdf`
    project.objects.set(`${OFFICER_BUCKET}/${other}`, bytes('Demo planted file'))
    await expect(storage.put({ path: other, bytes: bytes('Demo statement') })).rejects.toBeInstanceOf(StorageOverwriteError)
  })

  it('refuses a path that climbs out before any request', async () => {
    const { project, storage } = await world()
    await expect(storage.put({ path: `uploads/${ORG}/../x.pdf`, bytes: bytes('x') })).rejects.toBeInstanceOf(StoragePathError)
    await expect(storage.get('/etc/passwd')).rejects.toBeInstanceOf(StoragePathError)
    expect(project.seen).toHaveLength(0)
  })
})

describe('Supabase storage: reading checks the checksum', () => {
  it('returns the bytes that were stored', async () => {
    const { project, storage } = await world()
    await storage.put({ path: upload, bytes: bytes('Demo statement') })
    expect(new TextDecoder().decode((await storage.get(upload)) ?? new Uint8Array())).toBe('Demo statement')
    expect(project.seen.at(-1)).toMatchObject({ method: 'GET', path: `/storage/v1/object/${OFFICER_BUCKET}/${upload}` })
  })

  for (const errors of ['http', 'status-400'] as const) {
    it(`refuses changed, unrecorded and lost files, and answers null for nothing (errors as ${errors})`, async () => {
      const { project, storage } = await world({ errors })
      await storage.put({ path: upload, bytes: bytes('Demo statement') })
      project.objects.set(`${OFFICER_BUCKET}/${upload}`, bytes('Demo statemenT'))
      await expect(storage.get(upload)).rejects.toBeInstanceOf(StorageIntegrityError)
      project.objects.set(`${OFFICER_BUCKET}/${upload}`, bytes('Demo statement and more'))
      await expect(storage.get(upload)).rejects.toThrow(/does not match/)

      const planted = `uploads/${ORG}/${PARTY}/planted.pdf`
      project.objects.set(`${OFFICER_BUCKET}/${planted}`, bytes('Demo planted file'))
      await expect(storage.get(planted)).rejects.toThrow(/no recorded checksum/)

      project.objects.delete(`${OFFICER_BUCKET}/${upload}`)
      await expect(storage.get(upload)).rejects.toThrow(/missing/)

      expect(await storage.get(`uploads/${ORG}/${PARTY}/never.pdf`)).toBeNull()
    })
  }
})

describe('Supabase storage: signed links', () => {
  it('expire in minutes: a longer request is cut to five minutes', async () => {
    const { project, storage } = await world()
    await storage.put({ path: upload, bytes: bytes('Demo statement') })
    const url = await storage.signedUrl(upload, 3600)
    expect(project.seen.at(-2)?.path).toBe(`/storage/v1/object/${OFFICER_BUCKET}/${upload}`)
    expect(url).toBe(`${PROJECT}/storage/v1/object/sign/${OFFICER_BUCKET}/${upload}?token=demo-token-${SIGNED_URL_MAX_TTL_SECONDS}`)
    const sign = project.seen.at(-1)
    expect(sign?.path).toBe(`/storage/v1/object/sign/${OFFICER_BUCKET}/${upload}`)
    expect(JSON.parse(new TextDecoder().decode(sign?.body ?? new Uint8Array()))).toEqual({ expiresIn: 300 })
    expect(await storage.signedUrl(upload, 60)).toContain('demo-token-60')
    expect(await storage.signedUrl(upload, 0)).toContain('demo-token-1')
    expect(await storage.signedUrl(upload, Number.NaN)).toContain('demo-token-300')
  })

  it('are given only for a file the app recorded', async () => {
    const { project, storage } = await world()
    project.objects.set(`${OFFICER_BUCKET}/${upload}`, bytes('Demo planted file'))
    expect(await storage.signedUrl(upload, 60)).toBeNull()
    expect(project.seen).toHaveLength(0)
  })
})

describe('Supabase storage: signed links keep the checksum guarantee', () => {
  it('check the stored bytes before signing: a changed or missing file gets no link', async () => {
    const { project, storage } = await world()
    await storage.put({ path: upload, bytes: bytes('Demo statement') })
    project.objects.set(`${OFFICER_BUCKET}/${upload}`, bytes('Demo statement, changed'))
    const before = project.seen.length
    await expect(storage.signedUrl(upload, 60)).rejects.toThrow(/does not match/)
    expect(project.seen.slice(before).some((request) => request.path.includes('/object/sign/'))).toBe(false)
    project.objects.delete(`${OFFICER_BUCKET}/${upload}`)
    await expect(storage.signedUrl(upload, 60)).rejects.toThrow(/missing/)
    expect(project.seen.some((request) => request.path.includes('/object/sign/'))).toBe(false)
  })
})

describe('Supabase storage: listing reads the bucket against the ledger (leftovers pass)', () => {
  const officer = (text: string) => `uploads/${ORG}/officer/${sha256Hex(bytes(text))}.pdf`

  it('lists a file stored with no ledger row as not recorded, beside the recorded ones', async () => {
    const { project, storage } = await world()
    await storage.put({ path: officer('Demo recorded letter'), bytes: bytes('Demo recorded letter') })
    /* An upload whose ledger write never happened: in the bucket, not in the ledger. */
    project.objects.set(`${OFFICER_BUCKET}/${officer('Demo lost letter')}`, bytes('Demo lost letter'))
    project.created.set(`${OFFICER_BUCKET}/${officer('Demo lost letter')}`, '2026-12-01T08:00:00.000Z')
    project.objects.set(`${OFFICER_BUCKET}/uploads/${ORG}/other/demo.pdf`, bytes('Demo other'))
    const listed = await storage.list?.(`uploads/${ORG}/officer/`)
    expect(listed?.map(({ path, size, recorded }) => ({ path, size, recorded }))).toEqual(
      [
        { path: officer('Demo lost letter'), size: 16, recorded: false },
        { path: officer('Demo recorded letter'), size: 20, recorded: true },
      ].sort((a, b) => (a.path < b.path ? -1 : 1)),
    )
    expect(listed?.find((item) => item.recorded === false)?.storedAt).toBe('2026-12-01T08:00:00.000Z')
    const asked = project.seen.filter((request) => request.path === `/storage/v1/object/list/${OFFICER_BUCKET}`)
    expect(asked).toHaveLength(1)
    expect(JSON.parse(new TextDecoder().decode(asked[0]?.body ?? new Uint8Array()))).toMatchObject({ prefix: `uploads/${ORG}/officer`, limit: 100, offset: 0 })
  })

  it('reads every page of a long folder', async () => {
    const { project, storage } = await world()
    for (let i = 0; i < 205; i += 1) project.objects.set(`${OFFICER_BUCKET}/${officer(`Demo letter ${i}`)}`, bytes(`Demo letter ${i}`))
    expect(await storage.list?.(`uploads/${ORG}/officer/`)).toHaveLength(205)
    expect(project.seen.filter((request) => request.path === `/storage/v1/object/list/${OFFICER_BUCKET}`)).toHaveLength(3)
  })

  it('signs a file with no ledger row only for a caller that names its hash, and only when the bytes have it', async () => {
    const { project, storage } = await world()
    const path = officer('Demo lost letter')
    project.objects.set(`${OFFICER_BUCKET}/${path}`, bytes('Demo lost letter'))
    expect(await storage.signedUrl(path, 60)).toBeNull()
    expect(await storage.signedUrl(path, 900, { sha256: sha256Hex(bytes('Demo lost letter')) })).toContain(`token=demo-token-${SIGNED_URL_MAX_TTL_SECONDS}`)
    await expect(storage.signedUrl(path, 60, { sha256: sha256Hex(bytes('Demo other letter')) })).rejects.toBeInstanceOf(StorageIntegrityError)
    expect(await storage.signedUrl(officer('Demo never stored'), 60, { sha256: sha256Hex(bytes('Demo never stored')) })).toBeNull()
  })
})

describe('Supabase storage: not configured', () => {
  it('fails closed without the project address and service key, and sends nothing', async () => {
    await expect(storageClientFromEnv({})).rejects.toBeInstanceOf(NotConfiguredError)
    await expect(storageClientFromEnv({ SUPABASE_URL: PROJECT })).rejects.toBeInstanceOf(NotConfiguredError)
    await expect(storageClientFromEnv({ SUPABASE_URL: 'http://demo.example', SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY })).rejects.toBeInstanceOf(NotConfiguredError)
    await expect(createSupabaseStorage({ checksums: createMemoryChecksums() }).put({ path: upload, bytes: bytes('x') })).rejects.toBeInstanceOf(NotConfiguredError)
  })
})

function ledgerSuite(name: string, open: typeof createTestDatabase) {
  describe(name, () => {
    it('records each file once in private_files.objects and checks reads against it', async () => {
      const db = await open()
      try {
        const { project, storage } = await world({ checksums: createStorageLedger(db.client) })
        await storage.put({ path: upload, bytes: bytes('Demo statement'), contentType: 'application/pdf' })
        await storage.put({ path: upload, bytes: bytes('Demo statement') })
        const rows = await db.superuser(`select bucket, path, sha256, size::text as size, content_type from private_files.objects`)
        expect(rows).toEqual([{ bucket: OFFICER_BUCKET, path: upload, sha256: sha256Hex(bytes('Demo statement')), size: '14', content_type: 'application/pdf' }])
        await expect(storage.put({ path: upload, bytes: bytes('Demo forged statement') })).rejects.toBeInstanceOf(StorageOverwriteError)
        project.objects.set(`${OFFICER_BUCKET}/${upload}`, bytes('Demo forged statement'))
        await expect(storage.get(upload)).rejects.toBeInstanceOf(StorageIntegrityError)
        const changed = await db.superuser(`update private_files.objects set sha256 = $1`, [sha256Hex(bytes('Demo forged statement'))]).then(() => 'changed', (error: { code?: string }) => error.code)
        expect(changed).toBe('IL001')
      } finally {
        await db.close()
      }
    }, 120_000)

    it('lists what was recorded under a prefix, with when, for the platform (shares leftovers pass)', async () => {
      const db = await open()
      try {
        const { storage } = await world({ checksums: createStorageLedger(db.client) })
        const officerDoc = `uploads/${ORG}/officer/${sha256Hex(bytes('Demo approval'))}.pdf`
        await storage.put({ path: officerDoc, bytes: bytes('Demo approval'), contentType: 'application/pdf' })
        await storage.put({ path: `uploads/${ORG}/other/demo.pdf`, bytes: bytes('Demo other') })
        await storage.put({ path: `files/${ORG}/demo.json`, bytes: bytes('Demo record') })
        const listed = await storage.list?.(`uploads/${ORG}/officer/`)
        expect(listed?.map(({ path, size }) => ({ path, size }))).toEqual([{ path: officerDoc, size: 13 }])
        expect(Number.isNaN(Date.parse(listed?.[0]?.storedAt ?? ''))).toBe(false)
        /* A prefix with a like wildcard is read as written. */
        expect(await storage.list?.(`uploads/${ORG}/%/`)).toEqual([])
      } finally {
        await db.close()
      }
    }, 120_000)
  })
}

ledgerSuite('Supabase storage: the checksum ledger (PGlite)', createTestDatabase)
const serverUrl = process.env['IDENTLAYER_TEST_DATABASE_URL']
if (serverUrl !== undefined && serverUrl.length > 0) ledgerSuite('Supabase storage: the checksum ledger (Postgres server)', () => createServerTestDatabase(serverUrl))
