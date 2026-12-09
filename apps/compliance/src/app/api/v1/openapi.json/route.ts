import { openApiDocument } from '@/server/api/openapi'
import { baseUrl } from '@/server/env'

export const dynamic = 'force-dynamic'

/** GET /api/v1/openapi.json: the OpenAPI 3.1 document. Public: it describes the API and holds no data. */
export function GET(): Response {
  return Response.json(openApiDocument(baseUrl()), { headers: { 'cache-control': 'public, max-age=300' } })
}
