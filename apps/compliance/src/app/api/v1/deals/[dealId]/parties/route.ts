import { serveOperation, methodNotAllowed } from '@/server/api/serve'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/** POST /api/v1/deals/{dealId}/parties: add a buyer or seller. */
export const POST = (request: Request, { params }: { params: Promise<{ dealId: string }> }) => serveOperation(request, 'addParty', params)

/** Any other method: the same error shape as everything else. */
export { methodNotAllowed as GET, methodNotAllowed as PUT, methodNotAllowed as PATCH, methodNotAllowed as DELETE }
