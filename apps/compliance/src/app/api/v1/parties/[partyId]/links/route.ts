import { serveOperation, methodNotAllowed } from '@/server/api/serve'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/** POST /api/v1/parties/{partyId}/links: create the party's link, and email it when an address is given. */
export const POST = (request: Request, { params }: { params: Promise<{ partyId: string }> }) => serveOperation(request, 'sendLink', params)

/** Any other method: the same error shape as everything else. */
export { methodNotAllowed as GET, methodNotAllowed as PUT, methodNotAllowed as PATCH, methodNotAllowed as DELETE }
