import { NextResponse } from 'next/server'
import { recordId } from '@/components/shell/record'
import { getContext } from '@/server/context'
import { unclaimedDocumentForPlatform, UseCaseError } from '@/server/usecases'

/**
 * The app's own five minute link to an unclaimed officer approval document
 * (leftovers pass, 11 December 2026), for a store with no signed address
 * (local mode). Gated as admin; the use-case serves it only to the person the
 * logged read names, while that read is at most five minutes old and the
 * document is still unclaimed, and only bytes that still hash to its name.
 * Served inline, read only, never cached.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ orgId: string; readId: string }> }) {
  const { orgId, readId } = await params
  try {
    const ctx = await getContext('admin')
    const document = await unclaimedDocumentForPlatform(ctx, { orgId: recordId(orgId), readId: recordId(readId) })
    return new NextResponse(Buffer.from(document.bytes), {
      headers: {
        'content-type': document.contentType,
        'content-disposition': 'inline',
        'cache-control': 'private, no-store',
        'x-content-type-options': 'nosniff',
        'content-security-policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
      },
    })
  } catch (error) {
    if (error instanceof UseCaseError) return new NextResponse(null, { status: error.code === 'not_permitted' ? 403 : error.code === 'conflict' ? 409 : 404, headers: { 'cache-control': 'no-store' } })
    throw error
  }
}
