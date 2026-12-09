import { NextResponse } from 'next/server'
import { getContext } from '@/server/context'
import { officerApprovalDocumentForPlatform, UseCaseError } from '@/server/usecases'
import { recordId } from '@/components/shell/record'

/**
 * The uploaded officer approval, opened by the platform team for its check.
 * Gated as admin. The use-case checks the path and the hash and records the
 * read. Served inline so it opens in the browser's own viewer.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ orgId: string; submissionId: string }> }) {
  const { orgId, submissionId } = await params
  try {
    const ctx = await getContext('admin')
    const document = await officerApprovalDocumentForPlatform(ctx, { orgId: recordId(orgId), submissionId: recordId(submissionId) })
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
    if (error instanceof UseCaseError) return new NextResponse(null, { status: error.code === 'not_permitted' ? 403 : 404, headers: { 'cache-control': 'no-store' } })
    throw error
  }
}
