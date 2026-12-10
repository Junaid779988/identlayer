import { NextResponse } from 'next/server'
import { getContext } from '@/server/context'
import { deskClientInSession } from '@/server/desk-session'
import { deskPartyDocument, UseCaseError } from '@/server/usecases'
import words from '@/messages/en/console.json'
import { recordId } from '@/components/shell/record'

/**
 * "Open document" on the party page of the client console. Only the client's
 * named officer or approved deputy gets bytes; the read is written to the
 * client's record (an officer-only event) and to the desk's record. Anyone
 * else, and any document that is not one of this party's, gets an empty 404.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string; sha256: string }> }) {
  const { id, sha256 } = await params
  try {
    const ctx = await getContext('desk', await deskClientInSession())
    const file = await deskPartyDocument(ctx, { partyId: recordId(id), sha256: recordId(sha256) })
    return new NextResponse(Buffer.from(file.bytes), {
      headers: {
        'content-type': file.contentType,
        'content-disposition': `attachment; filename="${file.fileName}"`,
        'cache-control': 'private, no-store',
        'x-content-type-options': 'nosniff',
        'content-security-policy': "sandbox; default-src 'none'",
      },
    })
  } catch (error) {
    if (error instanceof UseCaseError && error.code === 'blocked') return new NextResponse(words.funds.documentChanged, { status: 409, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } })
    if (error instanceof UseCaseError) return new NextResponse(null, { status: 404, headers: { 'cache-control': 'no-store' } })
    throw error
  }
}

/**
 * Without this, Next answers a HEAD with GET, which writes a `document.read`
 * event although nothing is sent. A read is logged only when the bytes go.
 */
export function HEAD() {
  return new NextResponse(null, { status: 405, headers: { allow: 'GET', 'cache-control': 'no-store' } })
}
