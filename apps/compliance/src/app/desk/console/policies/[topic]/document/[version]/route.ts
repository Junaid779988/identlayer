import { NextResponse } from 'next/server'
import programmeWords from '@/messages/en/programme.json'
import { getContext } from '@/server/context'
import { deskClientInSession } from '@/server/desk-session'
import { deskPolicyDocument, UseCaseError } from '@/server/usecases'

/**
 * Download of one version of a client's policy PDF, from the client console.
 * Only the client's named officer or approved deputy gets bytes; everyone
 * else gets an empty 404. A file that no longer matches its hash is refused.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ topic: string; version: string }> }) {
  const { topic, version } = await params
  try {
    const ctx = await getContext('desk', await deskClientInSession())
    const file = await deskPolicyDocument(ctx, { topicId: topic as never, version })
    return new NextResponse(Buffer.from(file.bytes), {
      headers: {
        'content-type': 'application/pdf',
        'content-disposition': `attachment; filename="${file.fileName}"`,
        'cache-control': 'private, no-store',
        'x-content-type-options': 'nosniff',
      },
    })
  } catch (error) {
    if (error instanceof UseCaseError && error.code === 'blocked') return new NextResponse(programmeWords.policies.detail.documentChanged, { status: 409, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } })
    if (error instanceof UseCaseError) return new NextResponse(null, { status: 404, headers: { 'cache-control': 'no-store' } })
    throw error
  }
}
