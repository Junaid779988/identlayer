/**
 * Where the link flow sends one document. A route, not a server action, for
 * two reasons: the browser can show real upload progress for a plain request
 * body, and a server action's body is limited to 1 MB.
 *
 * The file is the raw body, its type the Content-Type header. The token in
 * the address is checked the same way the page checks it, and the party is
 * the one on the link: nothing in the request names a party or a path.
 * Every answer is JSON with a short code the screen has words for.
 */
import { NextResponse } from 'next/server'
import { getLinkContext } from '@/server/context'
import { UPLOAD_MAX_BYTES, UPLOAD_TYPES, uploadLinkDocument, UseCaseError, type UploadContentType } from '@/server/usecases'

export const dynamic = 'force-dynamic'

type Refusal = 'unavailable' | 'rate_limited' | 'type' | 'size' | 'empty' | 'mismatch' | 'failed'

const refuse = (reason: Refusal, status: number) => NextResponse.json({ ok: false, reason }, { status, headers: { 'cache-control': 'no-store' } })

/** Read at most `limit` bytes. Null when the body is longer, so a request that lies about its length is still stopped. */
async function readUpTo(body: ReadableStream<Uint8Array> | null, limit: number): Promise<Uint8Array | null> {
  if (body === null) return new Uint8Array(0)
  const reader = body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > limit) {
      await reader.cancel()
      return null
    }
    chunks.push(value)
  }
  const bytes = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.byteLength
  }
  return bytes
}

export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const opened = await getLinkContext(token)
  /* 200 for a link that does not open, like the page: the status says nothing about whether a link exists. */
  if (!opened.ok) return refuse(opened.reason, opened.reason === 'rate_limited' ? 429 : 200)

  const contentType = (request.headers.get('content-type') ?? '').split(';')[0]?.trim().toLowerCase() ?? ''
  if (!(contentType in UPLOAD_TYPES)) return refuse('type', 415)
  const declared = Number(request.headers.get('content-length') ?? '0')
  if (Number.isFinite(declared) && declared > UPLOAD_MAX_BYTES) return refuse('size', 413)
  const bytes = await readUpTo(request.body, UPLOAD_MAX_BYTES)
  if (bytes === null) return refuse('size', 413)
  if (bytes.byteLength === 0) return refuse('empty', 400)

  try {
    /* uploadLinkDocument takes the party from the link, and refuses before consent and on a link that asks nothing about money. */
    const stored = await uploadLinkDocument(opened.ctx, { contentType: contentType as UploadContentType, bytes })
    return NextResponse.json({ ok: true, document: { path: stored.path, sha256: stored.sha256, size: stored.size } }, { headers: { 'cache-control': 'no-store' } })
  } catch (error) {
    if (error instanceof UseCaseError && error.code === 'invalid_input') return refuse(error.details.includes('contentType') ? 'mismatch' : 'type', 400)
    if (error instanceof UseCaseError && error.code === 'blocked') return refuse('failed', 409)
    console.error('[link upload] unexpected error:', error instanceof Error ? error.name : 'unknown')
    return refuse('failed', 500)
  }
}
