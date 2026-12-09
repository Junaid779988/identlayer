import { NextResponse } from 'next/server'
import { getContext } from '@/server/context'
import { deskClientInSession } from '@/server/desk-session'
import { deskBuyerFilePdf, UseCaseError } from '@/server/usecases'
import words from '@/messages/en/files.json'
import { recordId } from '@/components/shell/record'

/**
 * "Download PDF" of a buyer file, from the party page of the client console.
 * Only the client's named officer or approved deputy gets bytes, and the
 * download is written to the desk's record. The file and its PDF are checked
 * against their records first; a changed one is refused.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = recordId((await params).id)
  try {
    const ctx = await getContext('desk', await deskClientInSession())
    const pdf = await deskBuyerFilePdf(ctx, { fileId: id })
    return new NextResponse(Buffer.from(pdf.bytes), {
      headers: {
        'content-type': 'application/pdf',
        'content-disposition': `attachment; filename="${pdf.fileName}"`,
        'cache-control': 'private, no-store',
        'x-content-type-options': 'nosniff',
      },
    })
  } catch (error) {
    if (error instanceof UseCaseError && error.code === 'blocked') return new NextResponse(words.panel.downloadRefused, { status: 409, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } })
    if (error instanceof UseCaseError) return new NextResponse(null, { status: 404, headers: { 'cache-control': 'no-store' } })
    throw error
  }
}
