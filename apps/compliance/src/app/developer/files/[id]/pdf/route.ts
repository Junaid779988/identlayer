import { NextResponse, type NextRequest } from 'next/server'
import { getContext } from '@/server/context'
import { buyerFilePdfForDeveloper, UseCaseError } from '@/server/usecases'
import { recordId } from '@/components/shell/record'

/**
 * "Download PDF" for a developer. The use-case checks the share, recomputes
 * the file's manifest and the PDF's own, and writes the read to the access
 * log. A file that is not shared answers 404, whether or not it exists; a file
 * that no longer matches its record is refused and the page says so.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const id = recordId((await params).id)
  try {
    const ctx = await getContext('developer')
    const pdf = await buyerFilePdfForDeveloper(ctx, { fileId: id })
    return new NextResponse(Buffer.from(pdf.bytes), {
      headers: {
        'content-type': 'application/pdf',
        'content-disposition': `attachment; filename="${pdf.fileName}"`,
        'cache-control': 'private, no-store',
        'x-content-type-options': 'nosniff',
      },
    })
  } catch (error) {
    if (error instanceof UseCaseError && error.code === 'blocked') {
      return NextResponse.redirect(new URL(`/developer/files/${encodeURIComponent(id)}?download=refused`, request.url), 303)
    }
    if (error instanceof UseCaseError) return new NextResponse(null, { status: 404, headers: { 'cache-control': 'no-store' } })
    throw error
  }
}
