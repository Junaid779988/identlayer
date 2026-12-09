import { serveOperation, methodNotAllowed } from '@/server/api/serve'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/** GET /api/v1/deals/{dealId}: one deal, in the agent's words. */
export const GET = (request: Request, { params }: { params: Promise<{ dealId: string }> }) => serveOperation(request, 'getDeal', params)

/** Any other method: the same error shape as everything else. */
export { methodNotAllowed as POST, methodNotAllowed as PUT, methodNotAllowed as PATCH, methodNotAllowed as DELETE }
