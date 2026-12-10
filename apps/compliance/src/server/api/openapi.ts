/**
 * The OpenAPI 3.1 document for /api/v1 (M14), served at
 * /api/v1/openapi.json and rendered at /app/settings/api/reference.
 *
 * Summaries, descriptions and field notes come from src/messages/en/api.json,
 * so the published document and the reference page say the same thing. The
 * shapes mirror the zod schemas of the API use-cases (apiDeals.ts,
 * apiWebhooks.ts) and the serialisers in @identlayer/core api-resources.ts;
 * src/server/api/openapi.test.ts checks they agree.
 */
import { API_ERROR_CODES, API_PAGE_DEFAULT_LIMIT, API_PAGE_MAX_LIMIT, API_SCOPES, PAYMENT_METHODS, WEBHOOK_EVENT_TYPES, type ApiScope } from '@identlayer/core'
import messages from '../../messages/en/api.json'

type Json = Record<string, unknown>

const words = messages.reference
const field = (name: keyof typeof words.fields) => words.fields[name]

export type OperationId = keyof typeof words.operations

export interface OperationSpec {
  id: OperationId
  method: 'get' | 'post' | 'delete'
  path: string
  scope: ApiScope
  pathParams: string[]
  query?: string[]
  body?: string
  success: { status: number; schema: string }
  errors: number[]
}

const PARTY_STATUSES = ['needs_link', 'link_expired', 'try_again', 'with_party', 'with_compliance'] as const
const DEAL_STATUSES = ['with_compliance', 'cleared', 'declined'] as const
const STEP_STATES = ['done', 'open', 'try_again', 'not_needed'] as const

/**
 * Expected payment methods, taken from core's list (PAYMENT_METHODS,
 * engine/payment-methods.ts) so the published enum cannot drift from what
 * CreateDeal accepts and the Deal answer returns. openapi.test.ts checks it.
 */
const expectedPaymentMethods = (description: string): Json => ({ type: 'array', uniqueItems: true, maxItems: PAYMENT_METHODS.length, items: { type: 'string', enum: [...PAYMENT_METHODS] }, description })

/** Every operation, in the order the reference shows them. */
export const OPERATIONS: readonly OperationSpec[] = [
  { id: 'listDeals', method: 'get', path: '/deals', scope: 'deals:read', pathParams: [], query: ['limit', 'cursor'], success: { status: 200, schema: 'DealPage' }, errors: [400, 401, 403, 429] },
  { id: 'createDeal', method: 'post', path: '/deals', scope: 'deals:write', pathParams: [], body: 'CreateDeal', success: { status: 201, schema: 'Deal' }, errors: [400, 401, 403, 409, 422, 429] },
  { id: 'getDeal', method: 'get', path: '/deals/{dealId}', scope: 'deals:read', pathParams: ['dealId'], success: { status: 200, schema: 'Deal' }, errors: [401, 403, 404, 429] },
  { id: 'addParty', method: 'post', path: '/deals/{dealId}/parties', scope: 'parties:write', pathParams: ['dealId'], body: 'AddParty', success: { status: 201, schema: 'Party' }, errors: [400, 401, 403, 404, 409, 422, 429] },
  { id: 'recordPayment', method: 'post', path: '/deals/{dealId}/payments', scope: 'deals:write', pathParams: ['dealId'], body: 'RecordPayment', success: { status: 201, schema: 'Payment' }, errors: [400, 401, 403, 404, 409, 422, 429] },
  { id: 'getParty', method: 'get', path: '/parties/{partyId}', scope: 'deals:read', pathParams: ['partyId'], success: { status: 200, schema: 'Party' }, errors: [401, 403, 404, 429] },
  { id: 'sendLink', method: 'post', path: '/parties/{partyId}/links', scope: 'links:write', pathParams: ['partyId'], body: 'SendLink', success: { status: 201, schema: 'Link' }, errors: [400, 401, 403, 404, 409, 422, 429] },
  { id: 'listWebhookEndpoints', method: 'get', path: '/webhook-endpoints', scope: 'webhooks:manage', pathParams: [], query: ['limit', 'cursor'], success: { status: 200, schema: 'WebhookEndpointPage' }, errors: [400, 401, 403, 429] },
  { id: 'createWebhookEndpoint', method: 'post', path: '/webhook-endpoints', scope: 'webhooks:manage', pathParams: [], body: 'CreateWebhookEndpoint', success: { status: 201, schema: 'NewWebhookEndpoint' }, errors: [400, 401, 403, 409, 422, 429] },
  { id: 'disableWebhookEndpoint', method: 'delete', path: '/webhook-endpoints/{endpointId}', scope: 'webhooks:manage', pathParams: ['endpointId'], success: { status: 200, schema: 'WebhookEndpoint' }, errors: [401, 403, 404, 429] },
]

const str = (description?: string, extra: Json = {}): Json => ({ type: 'string', ...(description ? { description } : {}), ...extra })
const nullable = (schema: Json): Json => ({ ...schema, type: [schema['type'] as string, 'null'] })
const enumOf = (values: readonly string[], description?: string): Json => ({ type: 'string', enum: [...values], ...(description ? { description } : {}) })
const ref = (name: string): Json => ({ $ref: `#/components/schemas/${name}` })

function schemas(): Record<string, Json> {
  const steps = { type: 'object', additionalProperties: false, required: ['identity', 'owners', 'sourceOfFunds', 'screening'], properties: Object.fromEntries(['identity', 'owners', 'sourceOfFunds', 'screening'].map((key) => [key, enumOf(STEP_STATES)])) }
  const link = { type: ['object', 'null'], additionalProperties: false, required: ['sentAt', 'expiresAt', 'open'], properties: { sentAt: str(undefined, { format: 'date-time' }), expiresAt: str(undefined, { format: 'date-time' }), open: { type: 'boolean' } } }
  const page = (item: string): Json => ({
    type: 'object',
    additionalProperties: false,
    required: ['data', 'hasMore', 'nextCursor'],
    properties: { data: { type: 'array', items: ref(item) }, hasMore: { type: 'boolean' }, nextCursor: nullable(str()) },
  })
  const endpoint: Json = {
    type: 'object',
    additionalProperties: false,
    required: ['object', 'id', 'url', 'description', 'events', 'status', 'createdAt'],
    properties: {
      object: { const: 'webhook_endpoint' },
      id: str(),
      url: str(field('url'), { format: 'uri' }),
      description: nullable(str(field('description'))),
      events: { type: 'array', items: enumOf(WEBHOOK_EVENT_TYPES) },
      status: enumOf(['enabled', 'disabled']),
      createdAt: str(undefined, { format: 'date-time' }),
    },
  }
  return {
    Error: {
      type: 'object',
      additionalProperties: false,
      required: ['error'],
      properties: {
        error: {
          type: 'object',
          additionalProperties: false,
          required: ['code', 'message', 'details', 'requestId'],
          properties: { code: enumOf(API_ERROR_CODES), message: str(), details: { type: 'array', items: str() }, requestId: str() },
        },
      },
    },
    Party: {
      type: 'object',
      additionalProperties: false,
      required: ['object', 'id', 'displayName', 'side', 'kind', 'status', 'waitingOn', 'steps', 'stepsDone', 'stepsTotal', 'link'],
      properties: {
        object: { const: 'party' },
        id: str(field('id')),
        displayName: str(field('displayName')),
        side: enumOf(['buyer', 'seller']),
        kind: enumOf(['individual', 'company', 'legal_arrangement']),
        status: enumOf(PARTY_STATUSES, words.statusWordsBody),
        waitingOn: enumOf(['you', 'party', 'compliance'], field('waitingOn')),
        steps: { ...steps, description: field('steps') },
        stepsDone: { type: 'integer', minimum: 0 },
        stepsTotal: { type: 'integer', minimum: 0 },
        link: { ...link, description: field('link') },
      },
    },
    Deal: {
      type: 'object',
      additionalProperties: false,
      required: ['object', 'id', 'type', 'emirate', 'community', 'unit', 'reference', 'tenure', 'priceAed', 'expectedPaymentMethods', 'status', 'next', 'waitingOn', 'parties', 'createdAt'],
      properties: {
        object: { const: 'deal' },
        id: str(field('id')),
        type: enumOf(['sale', 'purchase'], field('type')),
        emirate: nullable(str(field('emirate'))),
        community: nullable(str(field('community'))),
        unit: nullable(str(field('unit'))),
        reference: nullable(str(field('reference'))),
        tenure: enumOf(['freehold', 'leasehold', 'other', 'unknown'], field('tenure')),
        priceAed: { type: ['number', 'null'], description: field('priceAed') },
        expectedPaymentMethods: expectedPaymentMethods(field('expectedPaymentMethodsAnswer')),
        status: enumOf(DEAL_STATUSES, words.statusWordsBody),
        next: enumOf(['add_buyer', 'send_links', 'wait_for_parties', 'wait_for_compliance', 'finished'], field('next')),
        waitingOn: enumOf(['you', 'party', 'compliance', 'nobody'], field('waitingOn')),
        parties: { type: 'array', items: ref('Party') },
        createdAt: str(field('createdAt'), { format: 'date-time' }),
      },
    },
    Payment: {
      type: 'object',
      additionalProperties: false,
      required: ['object', 'id', 'dealId', 'method', 'amountAed', 'paidOn', 'recordedAt'],
      properties: {
        object: { const: 'payment' },
        id: str(),
        dealId: str(),
        method: enumOf(['bank_transfer', 'cheque', 'cash', 'virtual_asset', 'mortgage', 'other']),
        amountAed: { type: 'number' },
        paidOn: nullable(str(field('paidOn'), { format: 'date' })),
        recordedAt: str(undefined, { format: 'date-time' }),
      },
    },
    Link: {
      type: 'object',
      additionalProperties: false,
      required: ['object', 'id', 'partyId', 'dealId', 'url', 'expiresAt'],
      properties: { object: { const: 'link' }, id: str(), partyId: str(), dealId: nullable(str()), url: str(undefined, { format: 'uri' }), expiresAt: str(undefined, { format: 'date-time' }) },
    },
    WebhookEndpoint: endpoint,
    NewWebhookEndpoint: {
      ...endpoint,
      required: [...(endpoint['required'] as string[]), 'secret'],
      properties: { ...(endpoint['properties'] as Json), secret: str(messages.webhooks.secretShownOnce) },
    },
    DealPage: page('Deal'),
    WebhookEndpointPage: page('WebhookEndpoint'),
    CreateDeal: {
      type: 'object',
      additionalProperties: false,
      required: ['type', 'emirate', 'community', 'unit'],
      properties: {
        type: enumOf(['sale', 'purchase'], field('type')),
        emirate: str(field('emirate'), { minLength: 1, maxLength: 80 }),
        community: str(field('community'), { minLength: 1, maxLength: 120 }),
        unit: str(field('unit'), { minLength: 1, maxLength: 40 }),
        reference: nullable(str(field('reference'), { maxLength: 80 })),
        tenure: enumOf(['freehold', 'leasehold', 'other', 'unknown'], field('tenure')),
        priceAed: { type: ['number', 'null'], exclusiveMinimum: 0, description: field('priceAed') },
        expectedPaymentMethods: expectedPaymentMethods(field('expectedPaymentMethods')),
      },
    },
    AddParty: {
      type: 'object',
      additionalProperties: false,
      required: ['side', 'kind', 'displayName'],
      properties: {
        side: enumOf(['buyer', 'seller'], field('side')),
        kind: enumOf(['individual', 'company', 'legal_arrangement'], field('kind')),
        displayName: str(field('displayName'), { minLength: 1, maxLength: 200 }),
        residenceCountry: nullable(str(field('residenceCountry'), { minLength: 2, maxLength: 2 })),
        nationalityCountry: nullable(str(field('nationalityCountry'), { minLength: 2, maxLength: 2 })),
      },
    },
    SendLink: {
      type: 'object',
      additionalProperties: false,
      properties: {
        dealId: nullable(str(field('dealId'))),
        email: str(field('email'), { format: 'email' }),
        ttlHours: { type: 'integer', minimum: 1, maximum: 336, description: field('ttlHours') },
      },
    },
    RecordPayment: {
      type: 'object',
      additionalProperties: false,
      required: ['method', 'amountAed'],
      properties: {
        method: enumOf(['bank_transfer', 'cheque', 'cash', 'virtual_asset', 'mortgage', 'other'], field('method')),
        amountAed: { type: 'number', exclusiveMinimum: 0, description: field('amountAed') },
        paidOn: nullable(str(field('paidOn'), { format: 'date' })),
        payerPartyId: nullable(str(field('payerPartyId'))),
        thirdPartyPayer: { type: 'boolean', description: field('thirdPartyPayer') },
        virtualAssetConversion: enumOf(['none', 'from_virtual_asset', 'to_virtual_asset'], field('virtualAssetConversion')),
        anonymityEnhanced: { type: 'boolean', description: field('anonymityEnhanced') },
      },
    },
    CreateWebhookEndpoint: {
      type: 'object',
      additionalProperties: false,
      required: ['url', 'events'],
      properties: {
        url: str(field('url'), { format: 'uri', maxLength: 2048 }),
        events: { type: 'array', minItems: 1, items: enumOf(WEBHOOK_EVENT_TYPES), description: field('events') },
        description: nullable(str(field('description'), { maxLength: 200 })),
      },
    },
    Event: {
      type: 'object',
      additionalProperties: false,
      required: ['id', 'object', 'type', 'apiVersion', 'createdAt', 'data'],
      properties: { id: str(), object: { const: 'event' }, type: enumOf(WEBHOOK_EVENT_TYPES), apiVersion: { const: 'v1' }, createdAt: str(undefined, { format: 'date-time' }), data: { type: 'object' } },
    },
  }
}

const EVENT_DATA: Record<(typeof WEBHOOK_EVENT_TYPES)[number], Json> = {
  'deal.created': { type: 'object', required: ['deal'], properties: { deal: ref('Deal') } },
  'party.link_completed': { type: 'object', required: ['dealId', 'party'], properties: { dealId: str(), party: ref('Party') } },
  'party.status_changed': { type: 'object', required: ['dealId', 'party', 'previousStatus'], properties: { dealId: str(), party: ref('Party'), previousStatus: { type: ['string', 'null'], enum: [...PARTY_STATUSES, null] } } },
  'payment.recorded': { type: 'object', required: ['dealId', 'payment'], properties: { dealId: str(), payment: ref('Payment') } },
}

const eventKey = (type: string) => type.replace('.', '_') as keyof typeof messages.event

const PARAM_SCHEMA: Record<string, Json> = {
  limit: { type: 'integer', minimum: 1, maximum: API_PAGE_MAX_LIMIT, default: API_PAGE_DEFAULT_LIMIT },
  cursor: { type: 'string' },
}

/** The OpenAPI 3.1 document. `serverUrl` is the app's public address. */
export function openApiDocument(serverUrl: string): Json {
  const paths: Record<string, Record<string, Json>> = {}
  for (const operation of OPERATIONS) {
    const text = words.operations[operation.id]
    const parameters = [
      ...operation.pathParams.map((name) => ({ name, in: 'path', required: true, schema: { type: 'string' } })),
      ...(operation.query ?? []).map((name) => ({ name, in: 'query', required: false, description: field(name as 'limit' | 'cursor'), schema: PARAM_SCHEMA[name] })),
      ...(operation.method === 'post' ? [{ name: 'Idempotency-Key', in: 'header', required: false, description: words.idempotencyBody, schema: { type: 'string', maxLength: 255 } }] : []),
    ]
    const responses: Record<string, Json> = {
      [String(operation.success.status)]: { description: operation.success.status === 201 ? words.response.created : words.response.ok, content: { 'application/json': { schema: ref(operation.success.schema) } } },
    }
    for (const status of operation.errors) responses[String(status)] = { $ref: `#/components/responses/E${String(status)}` }
    paths[operation.path] ??= {}
    const target = paths[operation.path] as Record<string, Json>
    target[operation.method] = {
      operationId: operation.id,
      summary: text.summary,
      description: text.description,
      'x-identlayer-scope': operation.scope,
      security: [{ apiKey: [] }],
      ...(parameters.length > 0 ? { parameters } : {}),
      ...(operation.body !== undefined ? { requestBody: { required: true, content: { 'application/json': { schema: ref(operation.body) } } } } : {}),
      responses,
    }
  }
  const errorResponses = Object.fromEntries(
    [400, 401, 403, 404, 409, 422, 429].map((status) => [`E${String(status)}`, { description: words.response.error, content: { 'application/json': { schema: ref('Error') } } }]),
  )
  return {
    openapi: '3.1.0',
    info: {
      title: 'identlayer API',
      version: '1',
      description: [words.introBody, words.authBody, words.errorsBody, words.pagingBody, words.idempotencyBody, words.limitsBody, words.statusWordsBody].join('\n\n'),
    },
    servers: [{ url: `${serverUrl}/api/v1` }],
    security: [{ apiKey: [] }],
    tags: [{ name: 'deals' }, { name: 'webhooks' }],
    paths,
    webhooks: Object.fromEntries(
      WEBHOOK_EVENT_TYPES.map((type) => [
        type,
        {
          post: {
            summary: messages.event[eventKey(type)],
            description: `${messages.eventHint[eventKey(type)]} ${words.signingBody}`,
            parameters: [{ name: 'Identlayer-Signature', in: 'header', required: true, schema: { type: 'string' } }],
            requestBody: { required: true, content: { 'application/json': { schema: { allOf: [ref('Event')], properties: { type: { const: type }, data: EVENT_DATA[type] } } } } },
            responses: { '200': { description: words.webhooksBody } },
          },
        },
      ]),
    ),
    components: {
      securitySchemes: { apiKey: { type: 'http', scheme: 'bearer', description: words.authBody } },
      schemas: schemas(),
      responses: errorResponses,
    },
    'x-identlayer-scopes': Object.fromEntries(API_SCOPES.map((scope) => [scope, messages.scope[scope.replace(':', '_') as keyof typeof messages.scope]])),
  }
}
