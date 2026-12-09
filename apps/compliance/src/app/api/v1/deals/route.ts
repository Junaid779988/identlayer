import { serveOperation, methodNotAllowed } from '@/server/api/serve'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/** GET /api/v1/deals: the client's deals, newest first, one page at a time. */
export const GET = (request: Request) => serveOperation(request, 'listDeals')
/** POST /api/v1/deals: start a deal. */
export const POST = (request: Request) => serveOperation(request, 'createDeal')

/** Any other method: the same error shape as everything else. */
export { methodNotAllowed as PUT, methodNotAllowed as PATCH, methodNotAllowed as DELETE }
