import { NextResponse } from 'next/server'
import { getContext } from '@/server/context'
import { deskClientInSession } from '@/server/desk-session'
import { deskDownloadInspectionPack, UseCaseError } from '@/server/usecases'
import words from '@/messages/en/inspection.json'
import { recordId } from '@/components/shell/record'

/**
 * Download of an inspection pack's ZIP, with its manifest, for the client in the session.
 * Only the client's named officer or approved deputy gets bytes: the desk
 * use-case checks that, and downloadInspectionPack checks it again, checks the
 * pack against its record and writes the client's access log row and its
 * officer-only event. A pack of any other organisation is not there. Everyone
 * else gets an empty 404, so the route does not reveal that a pack exists.
 * A pack that no longer matches its record is refused with 409.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = recordId((await params).id)
  try {
    const ctx = await getContext('desk', await deskClientInSession())
    const file = await deskDownloadInspectionPack(ctx, { packId: id, format: 'zip' })
    return new NextResponse(Buffer.from(file.bytes), {
      headers: {
        'content-type': file.contentType,
        'content-disposition': `attachment; filename="${file.fileName}"`,
        'cache-control': 'private, no-store',
        'x-content-type-options': 'nosniff',
      },
    })
  } catch (error) {
    if (error instanceof UseCaseError && error.code === 'blocked') return new NextResponse(words.detail.changedTitle, { status: 409, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } })
    if (error instanceof UseCaseError) return new NextResponse(null, { status: 404, headers: { 'cache-control': 'no-store' } })
    throw error
  }
}
