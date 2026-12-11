import { API_ERROR_CODES, API_ERROR_STATUS, WEBHOOK_EVENT_TYPES, type WebhookEventType } from '@identlayer/core'
import { Link, PageHeader } from '@identlayer/ui'
import { getTranslations } from 'next-intl/server'
import NextLink from 'next/link'
import type { ReactNode } from 'react'
import { BackLink, Section } from '@/components/workspace/parts'
import { OPERATIONS, openApiDocument } from '@/server/api/openapi'
import { getPageContext } from '@/server/context'

type Schema = { type?: string | string[]; const?: unknown; enum?: unknown[]; format?: string; properties?: Record<string, Schema>; required?: string[]; description?: string; items?: Schema; $ref?: string; maxLength?: number; minimum?: number; maximum?: number }

const eventKey = (event: WebhookEventType) => event.replace('.', '_') as 'deal_created'

/** "string", "integer, 1 to 100", "one of: sale, purchase", "Deal" for a reference. */
function typeText(schema: Schema | undefined): string {
  if (schema === undefined) return ''
  if (schema.$ref !== undefined) return schema.$ref.split('/').pop() ?? ''
  if (schema.const !== undefined) return JSON.stringify(schema.const)
  if (schema.enum !== undefined) return schema.enum.map(String).join(' | ')
  const type = Array.isArray(schema.type) ? schema.type.join(' or ') : (schema.type ?? '')
  if (type === 'array') return `${typeText(schema.items)}[]`
  return schema.format !== undefined ? `${type} (${schema.format})` : type
}

function Code({ children }: { children: ReactNode }) {
  return <pre className="max-w-full overflow-x-auto rounded-evidence bg-mist p-4 font-mono text-caption text-ink">{children}</pre>
}

function FieldTable({ schema, words }: { schema: Schema; words: { field: string; type: string; notes: string; required: string; optional: string } }) {
  const required = new Set(schema.required ?? [])
  return (
    <div className="max-w-full overflow-x-auto">
      <table className="w-full min-w-[32rem] table-fixed border-collapse text-start text-label">
        <colgroup>
          <col className="w-1/4" />
          <col className="w-1/3" />
          <col />
        </colgroup>
        <thead>
          <tr className="border-b border-line text-ink-2">
            <th scope="col" className="py-2 pe-4 text-start font-normal">
              {words.field}
            </th>
            <th scope="col" className="py-2 pe-4 text-start font-normal">
              {words.type}
            </th>
            <th scope="col" className="py-2 text-start font-normal">
              {words.notes}
            </th>
          </tr>
        </thead>
        <tbody>
          {Object.entries(schema.properties ?? {}).map(([name, value]) => (
            <tr key={name} className="border-b border-line align-top">
              <th scope="row" className="py-2 pe-4 text-start font-mono font-normal break-words text-ink">
                {name}
              </th>
              <td className="py-2 pe-4 font-mono text-caption break-words text-ink-2">{typeText(value)}</td>
              <td className="py-2 text-ink-2">
                <span className="text-ink">{required.has(name) ? words.required : words.optional}</span>
                {value.description !== undefined ? `. ${value.description}` : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export default async function ApiReferencePage() {
  const page = await getPageContext('workspace')
  if (page === null) return null
  const t = await getTranslations('api')
  const document = openApiDocument(page.ctx.baseUrl) as { servers: { url: string }[]; components: { schemas: Record<string, Schema> } }
  const server = document.servers[0]?.url ?? ''
  const schemas = document.components.schemas
  const tableWords = { field: t('reference.field'), type: t('reference.type'), notes: t('reference.notes'), required: t('reference.required'), optional: t('reference.optional') }
  const intro = [
    ['intro', t('reference.introTitle'), t('reference.introBody')],
    ['keys', t('reference.authTitle'), t('reference.authBody')],
    ['errors', t('reference.errorsTitle'), t('reference.errorsBody')],
    ['pages', t('reference.pagingTitle'), t('reference.pagingBody')],
    ['retries', t('reference.idempotencyTitle'), t('reference.idempotencyBody')],
    ['limits', t('reference.limitsTitle'), t('reference.limitsBody')],
    ['status', t('reference.statusWords'), t('reference.statusWordsBody')],
  ] as const

  return (
    <div className="flex flex-col gap-16" data-testid="api-reference">
      <BackLink href="/app/settings/api">{t('reference.back')}</BackLink>
      <div className="flex flex-col gap-4">
        <PageHeader title={t('reference.title')} />
        <p className="max-w-reading text-body text-ink-2">{t('reference.subtitle')}</p>
        <dl className="grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)]">
          <dt className="text-label font-normal text-ink-2">{t('reference.baseUrl')}</dt>
          <dd className="min-w-0 font-mono text-label break-all text-ink" data-testid="base-url">
            {server}
          </dd>
          <dt className="text-label font-normal text-ink-2">{t('reference.openapi')}</dt>
          <dd className="min-w-0">
            <Link href="/api/v1/openapi.json" className="font-mono text-label break-all">
              /api/v1/openapi.json
            </Link>
          </dd>
        </dl>
      </div>

      <nav aria-labelledby="contents-title" className="flex flex-col gap-3">
        <h2 id="contents-title" className="text-label text-ink">
          {t('reference.contents')}
        </h2>
        <ul className="flex flex-wrap gap-x-6 gap-y-2">
          {intro.map(([id, title]) => (
            <li key={id}>
              <Link asChild quiet className="text-label">
                <NextLink href={`#${id}`}>{title}</NextLink>
              </Link>
            </li>
          ))}
          {OPERATIONS.map((operation) => (
            <li key={operation.id}>
              <Link asChild quiet className="text-label">
                <NextLink href={`#${operation.id}`}>{t(`reference.operations.${operation.id}.summary`)}</NextLink>
              </Link>
            </li>
          ))}
          <li>
            <Link asChild quiet className="text-label">
              <NextLink href="#webhooks">{t('reference.webhooksTitle')}</NextLink>
            </Link>
          </li>
        </ul>
      </nav>

      {intro.map(([id, title, body]) => (
        <Section key={id} id={id} title={title} description={body}>
          {id === 'keys' ? <Code>{`curl ${server}/deals \\\n  -H "Authorization: Bearer il_test_..."`}</Code> : null}
          {id === 'errors' ? (
            <>
              <Code>{JSON.stringify({ error: { code: 'insufficient_scope', message: 'This key does not have the scope this operation needs', details: ['scope: this operation needs deals:write'], requestId: 'req_...' } }, null, 2)}</Code>
              <ul className="flex flex-wrap gap-2" data-testid="error-codes">
                {API_ERROR_CODES.map((code) => (
                  <li key={code} className="rounded-full bg-mist px-3 py-1 font-mono text-caption text-ink-2">
                    {API_ERROR_STATUS[code]} {code}
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </Section>
      ))}

      {OPERATIONS.map((operation) => {
        const body = operation.body !== undefined ? schemas[operation.body] : undefined
        const success = schemas[operation.success.schema]
        return (
          <Section key={operation.id} id={operation.id} title={t(`reference.operations.${operation.id}.summary`)} description={t(`reference.operations.${operation.id}.description`)}>
            <div className="flex flex-col gap-6 rounded-index border border-line bg-canvas p-6 md:p-7" data-testid="operation" data-operation={operation.id}>
              <p className="font-mono text-label break-all text-ink">
                <span className="me-2 rounded-control bg-cobalt-50 px-2 py-1 text-cobalt-700">{operation.method.toUpperCase()}</span>
                /api/v1{operation.path}
              </p>
              <p className="text-label font-normal text-ink-2">
                {t('reference.scope')}: <span className="font-mono text-ink">{operation.scope}</span>
              </p>
              {operation.pathParams.length > 0 || (operation.query ?? []).length > 0 ? (
                <div className="flex flex-col gap-2">
                  <h3 className="text-label text-ink">{t('reference.parameters')}</h3>
                  <ul className="flex flex-col gap-1 text-label text-ink-2">
                    {operation.pathParams.map((name) => (
                      <li key={name}>
                        <span className="font-mono text-ink">{name}</span>. {t('reference.required')}
                      </li>
                    ))}
                    {(operation.query ?? []).map((name) => (
                      <li key={name}>
                        <span className="font-mono text-ink">{name}</span>. {t('reference.optional')}. {t(`reference.fields.${name as 'limit'}`)}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {body !== undefined ? (
                <div className="flex flex-col gap-2">
                  <h3 className="text-label text-ink">{t('reference.body')}</h3>
                  <FieldTable schema={body} words={tableWords} />
                </div>
              ) : null}
              <div className="flex flex-col gap-2">
                <h3 className="text-label text-ink">{t('reference.responses')}</h3>
                <p className="text-label text-ink-2">
                  <span className="font-mono text-ink">{operation.success.status}</span> {operation.success.schema}. {operation.errors.map(String).join(', ')}: Error
                </p>
                {success !== undefined && success.properties !== undefined && operation.success.schema !== 'DealPage' && operation.success.schema !== 'WebhookEndpointPage' ? <FieldTable schema={success} words={tableWords} /> : null}
              </div>
            </div>
          </Section>
        )
      })}

      <Section id="webhooks" title={t('reference.webhooksTitle')} description={t('reference.webhooksBody')}>
        <h3 className="text-body font-medium text-ink">{t('reference.events')}</h3>
        <ul className="flex flex-col gap-2" data-testid="event-types">
          {WEBHOOK_EVENT_TYPES.map((type) => (
            <li key={type} className="text-label text-ink-2">
              <span className="font-mono text-ink">{type}</span>. {t(`eventHint.${eventKey(type)}`)}
            </li>
          ))}
        </ul>
        <h3 className="text-body font-medium text-ink">{t('reference.signingTitle')}</h3>
        <p className="max-w-reading text-body text-ink-2">{t('reference.signingBody')}</p>
        <Code>
          {[
            'Identlayer-Signature: t=1765267200,v1=5f2b...',
            '',
            "const expected = hmacSha256Hex(secret, `${t}.${rawBody}`)",
            'const fresh = Math.abs(nowSeconds - t) <= 300',
            'const valid = fresh && timingSafeEqual(expected, v1)',
          ].join('\n')}
        </Code>
      </Section>
    </div>
  )
}
