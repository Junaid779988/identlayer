import { serveOperation, methodNotAllowed } from '@/server/api/serve'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/** GET /api/v1/parties/{partyId}: where one party stands, in the agent's words. */
export const GET = (request: Request, { params }: { params: Promise<{ partyId: string }> }) => serveOperation(request, 'getParty', params)

/** Any other method: the same error shape as everything else. */
export { methodNotAllowed as POST, methodNotAllowed as PUT, methodNotAllowed as PATCH, methodNotAllowed as DELETE }
