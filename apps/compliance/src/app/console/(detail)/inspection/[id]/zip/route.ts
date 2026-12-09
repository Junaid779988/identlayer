import { NextResponse } from 'next/server'
import { getContext } from '@/server/context'
import { downloadInspectionPack, UseCaseError } from '@/server/usecases'
import words from '@/messages/en/inspection.json'
import { recordId } from '@/components/shell/record'

/**
 * Download of an inspection pack's ZIP, with its manifest. Only the named officer or
 * deputy gets bytes; everyone else gets an empty 404, so the route does not
 * reveal that a pack exists. A pack that no longer matches its record is refused.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = recordId((await params).id)
  try {
    const ctx = await getContext('console')
    const file = await downloadInspectionPack(ctx, { packId: id, format: 'zip' })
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
