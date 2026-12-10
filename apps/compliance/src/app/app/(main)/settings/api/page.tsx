import { API_SCOPES, WEBHOOK_EVENT_TYPES, type ApiScope, type WebhookEventType } from '@identlayer/core'
import { EmptyState, Link, OrbitIllustration, PageHeader, StatusPill, SummaryCard, TabsIllustration, ArcsIllustration, FilesIllustration, type Status } from '@identlayer/ui'
import { BookOpen } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import NextLink from 'next/link'
import type { ReactNode } from 'react'
import { CheckNowButton, ConfirmButton, CreateEndpointForm, CreateKeyForm, RedeliverButton, type SecretWords } from '@/components/api/ApiControls'
import { FormDisclosure, ReadOnlyNote, Section } from '@/components/workspace/parts'
import { formatDateTime, plural } from '@/i18n/format'
import { getApiDeps } from '@/server/api/deps'
import { getPageContext } from '@/server/context'
import { apiSettings, type WebhookDeliveryView } from '@/server/usecases'
import {
  checkWebhooksNowAction,
  createApiKeyAction,
  createWebhookEndpointAction,
  disableWebhookEndpointAction,
  redeliverWebhookAction,
  revokeApiKeyAction,
} from './actions'

type ApiT = Awaited<ReturnType<typeof getTranslations<'api'>>>

const scopeKey = (scope: ApiScope) => scope.replace(':', '_') as 'deals_read'
const eventKey = (event: WebhookEventType) => event.replace('.', '_') as 'deal_created'

const DELIVERY_PILL: Record<WebhookDeliveryView['state'], Status> = { pending: 'progress', delivered: 'cleared', retrying: 'hold', failed: 'declined' }

function errors(t: ApiT): Record<string, string> {
  return {
    invalid_input: t('error.invalid_input'),
    not_permitted: t('error.not_permitted'),
    not_found: t('error.not_found'),
    blocked: t('error.blocked'),
    conflict: t('error.conflict'),
    not_configured: t('error.not_configured'),
    error: t('error.error'),
  }
}

function Rows({ children, testId }: { children: ReactNode; testId: string }) {
  return (
    <ul className="flex flex-col divide-y divide-line rounded-index border border-line bg-canvas" data-testid={testId}>
      {children}
    </ul>
  )
}

function Row({ children, testId, ...data }: { children: ReactNode; testId: string } & Record<`data-${string}`, string>) {
  return (
    <li className="flex min-w-0 flex-col gap-3 p-4 md:flex-row md:p-6 md:items-start md:justify-between md:gap-6 md:[&>*:first-child]:flex-1" data-testid={testId} {...data}>
      {children}
    </li>
  )
}

function answerText(t: ApiT, attempt: WebhookDeliveryView['lastAttempt']): string {
  if (attempt === null) return t('deliveries.notTried')
  if (attempt.error === 'timeout') return t('deliveries.timeout')
  if (attempt.error === 'network') return t('deliveries.network')
  if (attempt.responseStatus !== null) return t('deliveries.httpStatus', { status: String(attempt.responseStatus) })
  return t('deliveries.noAnswer')
}

export default async function ApiSettingsPage() {
  const page = await getPageContext('workspace')
  if (page === null) return null
  const settings = await apiSettings(page.ctx, await getApiDeps())
  const t = await getTranslations('api')
  const errorWords = errors(t)
  const secretWords = (kind: 'keys' | 'webhooks'): SecretWords => ({
    label: kind === 'keys' ? t('keys.keyLabel') : t('webhooks.secretLabel'),
    shownOnce: kind === 'keys' ? t('keys.shownOnce') : t('webhooks.secretShownOnce'),
    copy: t(`${kind}.copy`),
    copied: t(`${kind}.copied`),
    copyFailed: t(`${kind}.copyFailed`),
    done: t(`${kind}.done`),
  })
  const referenceLink = (
    <Link asChild quiet className="inline-flex items-center gap-2 text-label">
      <NextLink href="/app/settings/api/reference">
        <BookOpen aria-hidden size={20} strokeWidth={1.75} />
        {t('page.referenceLink')}
      </NextLink>
    </Link>
  )
  const activeKeys = settings.keys.filter((key) => key.revokedAt === null)
  const liveEndpoints = settings.endpoints.filter((endpoint) => endpoint.disabledAt === null)

  /*
   * The create forms. With an empty list the toggle is the empty state's one button (brief 6.7),
   * centred under its sentence; it stays in the same place in the tree either way, so the key or
   * secret shown once after the first one is made is not lost when the list fills.
   */
  const keyCreate = (inEmptyState: boolean) => (
    <FormDisclosure label={t('keys.create')} description={t('keys.createDescription')} testId="create-key-disclosure" inEmptyState={inEmptyState}>
      <CreateKeyForm
        action={createApiKeyAction}
        scopes={API_SCOPES.map((scope) => ({ value: scope, label: t(`scope.${scopeKey(scope)}`) }))}
        words={{
          name: t('keys.name'),
          nameHint: t('keys.nameHint'),
          nameRequired: t('keys.nameRequired'),
          nameTaken: t('keys.nameTaken'),
          scopes: t('keys.scopes'),
          scopesHint: t('keys.scopesHint'),
          scopesRequired: t('keys.scopesRequired'),
          submit: t('keys.submit'),
          submitting: t('keys.submitting'),
          created: t('keys.created'),
          secret: secretWords('keys'),
          errors: errorWords,
        }}
      />
    </FormDisclosure>
  )
  const endpointCreate = (inEmptyState: boolean) => (
    <FormDisclosure label={t('webhooks.create')} description={t('webhooks.createDescription')} testId="create-endpoint-disclosure" inEmptyState={inEmptyState}>
      <CreateEndpointForm
        action={createWebhookEndpointAction}
        events={WEBHOOK_EVENT_TYPES.map((event) => ({ value: event, label: t(`event.${eventKey(event)}`), hint: t(`eventHint.${eventKey(event)}`) }))}
        words={{
          url: t('webhooks.url'),
          urlHint: t('webhooks.urlHint'),
          urlRequired: t('webhooks.urlRequired'),
          events: t('webhooks.events'),
          eventsRequired: t('webhooks.eventsRequired'),
          note: t('webhooks.note'),
          noteHint: t('webhooks.noteHint'),
          submit: t('webhooks.submit'),
          submitting: t('webhooks.submitting'),
          created: t('webhooks.created'),
          secret: secretWords('webhooks'),
          errors: errorWords,
        }}
      />
    </FormDisclosure>
  )

  return (
    <div className="flex flex-col gap-16">
      <div className="flex flex-col gap-4">
        <PageHeader title={t('page.title')} action={referenceLink} />
        <p className="max-w-reading text-body text-ink-2">{t('page.subtitle')}</p>
        <p className="max-w-reading text-label font-normal text-ink-2">{t('page.agentLevel')}</p>
        {settings.canManage && settings.mode === 'test' ? <p className="max-w-reading text-label font-normal text-ink-2">{t('page.testMode')}</p> : null}
      </div>

      {!settings.canManage ? (
        <ReadOnlyNote>{t('page.readOnly')}</ReadOnlyNote>
      ) : (
        <>
          <div className="grid gap-6 md:grid-cols-12" data-testid="api-summary">
            <SummaryCard className="md:col-span-6" tone="lagoon" label={t('page.summaryKeys')} figure={plural(activeKeys.length).n} note={t('page.summaryKeysNote', plural(settings.keys.length - activeKeys.length))} />
            <SummaryCard className="md:col-span-3" tone="lagoon" label={t('page.summaryEndpoints')} figure={plural(liveEndpoints.length).n} note={t('page.summaryEndpointsNote', plural(settings.deliveries.length))} />
            <SummaryCard className="md:col-span-3" tone="lagoon" label={t('page.summaryCalls')} figure={plural(settings.requests.length).n} note={t('page.summaryCallsNote')} />
          </div>

          <Section id="keys" title={t('keys.title')} description={t('keys.description')}>
            {settings.keys.length === 0 ? (
              <EmptyState illustration={<OrbitIllustration sector="lagoon" size={120} />} density="compact" message={t('keys.empty')} />
            ) : (
              <Rows testId="api-keys">
                {settings.keys.map((key) => (
                  <Row key={key.id} testId="api-key" data-name={key.name} data-state={key.revokedAt === null ? 'active' : 'revoked'}>
                    <div className="flex min-w-0 flex-col gap-2">
                      <div className="flex flex-wrap items-center gap-3">
                        <p className="text-body font-medium break-words text-ink">{key.name}</p>
                        <StatusPill size="sm" status={key.revokedAt === null ? 'cleared' : 'declined'} label={key.revokedAt === null ? t('keys.active') : t('keys.revoked')} />
                      </div>
                      <p className="text-label font-normal text-ink-2">
                        {t('keys.prefix')} <span className="font-mono text-ink">{key.prefix}</span>
                      </p>
                      <ul className="flex flex-wrap gap-2" aria-label={t('keys.scopes')}>
                        {key.scopes.map((scope) => (
                          <li key={scope} className="rounded-full bg-mist px-3 py-1 text-caption text-ink-2">
                            {t(`scope.${scopeKey(scope)}`)}
                          </li>
                        ))}
                      </ul>
                      <p className="max-w-none text-caption text-ink-2">
                        {key.createdByName !== null ? t('keys.createdBy', { name: key.createdByName, date: formatDateTime(key.createdAt) }) : t('keys.createdOn', { date: formatDateTime(key.createdAt) })}
                        {'. '}
                        <span data-testid="last-used">{key.lastUsedAt !== null ? t('keys.lastUsed', { date: formatDateTime(key.lastUsedAt) }) : t('keys.neverUsed')}</span>
                        {key.revokedAt !== null ? `. ${t('keys.revokedOn', { date: formatDateTime(key.revokedAt) })}` : null}
                      </p>
                    </div>
                    {key.revokedAt === null ? (
                      <div className="shrink-0">
                        <ConfirmButton
                          testId="revoke-key"
                          action={revokeApiKeyAction.bind(null, key.id)}
                          words={{
                            trigger: t('keys.revoke'),
                            title: t('keys.revokeTitle', { name: key.name }),
                            body: t('keys.revokeBody'),
                            confirm: t('keys.revokeConfirm'),
                            pending: t('keys.revoking'),
                            done: t('keys.revokedToast'),
                            cancel: t('keys.cancel'),
                            close: t('keys.close'),
                            errors: errorWords,
                          }}
                        />
                      </div>
                    ) : null}
                  </Row>
                ))}
              </Rows>
            )}
            {keyCreate(settings.keys.length === 0)}
          </Section>

          <Section
            id="webhooks"
            title={t('webhooks.title')}
            description={t('webhooks.description')}
            action={liveEndpoints.length > 0 ? <CheckNowButton action={checkWebhooksNowAction} words={{ label: t('webhooks.check'), pending: t('webhooks.checking'), errors: errorWords }} /> : undefined}
          >
            {settings.endpoints.length === 0 ? (
              <EmptyState illustration={<ArcsIllustration sector="lagoon" size={120} />} density="compact" message={t('webhooks.empty')} />
            ) : (
              <Rows testId="webhook-endpoints">
                {settings.endpoints.map((endpoint) => (
                  <Row key={endpoint.id} testId="webhook-endpoint" data-state={endpoint.disabledAt === null ? 'enabled' : 'disabled'}>
                    <div className="flex min-w-0 flex-col gap-2">
                      <div className="flex flex-wrap items-center gap-3">
                        <p className="min-w-0 font-mono text-label break-all text-ink">{endpoint.url}</p>
                        <StatusPill size="sm" status={endpoint.disabledAt === null ? 'cleared' : 'hold'} label={endpoint.disabledAt === null ? t('webhooks.enabled') : t('webhooks.disabled')} />
                      </div>
                      {endpoint.description !== null ? <p className="text-label font-normal text-ink-2">{endpoint.description}</p> : null}
                      <ul className="flex flex-wrap gap-2" aria-label={t('webhooks.events')}>
                        {endpoint.events.map((event) => (
                          <li key={event} className="rounded-full bg-mist px-3 py-1 text-caption text-ink-2">
                            {t(`event.${eventKey(event)}`)}
                          </li>
                        ))}
                      </ul>
                      <p className="max-w-none text-caption text-ink-2">
                        {t('webhooks.addedOn', { date: formatDateTime(endpoint.createdAt) })}
                        {endpoint.disabledAt !== null ? `. ${t('webhooks.disabledOn', { date: formatDateTime(endpoint.disabledAt) })}` : null}
                      </p>
                    </div>
                    {endpoint.disabledAt === null ? (
                      <div className="shrink-0">
                        <ConfirmButton
                          testId="disable-endpoint"
                          action={disableWebhookEndpointAction.bind(null, endpoint.id)}
                          words={{
                            trigger: t('webhooks.disable'),
                            title: t('webhooks.disableTitle'),
                            body: t('webhooks.disableBody'),
                            confirm: t('webhooks.disableConfirm'),
                            pending: t('webhooks.disabling'),
                            done: t('webhooks.disabledToast'),
                            cancel: t('webhooks.cancel'),
                            close: t('webhooks.close'),
                            errors: errorWords,
                          }}
                        />
                      </div>
                    ) : null}
                  </Row>
                ))}
              </Rows>
            )}
            {endpointCreate(settings.endpoints.length === 0)}
          </Section>

          <Section id="deliveries" title={t('deliveries.title')} description={t('deliveries.description')}>
            {settings.deliveries.length === 0 ? (
              <EmptyState illustration={<TabsIllustration sector="lagoon" size={120} />} density="compact" message={t('deliveries.empty')} />
            ) : (
              <Rows testId="webhook-deliveries">
                {settings.deliveries.map((delivery) => {
                  const endpointLive = settings.endpoints.some((endpoint) => endpoint.id === delivery.endpointId && endpoint.disabledAt === null)
                  return (
                    <Row key={delivery.id} testId="webhook-delivery" data-state={delivery.state} data-event={delivery.eventType}>
                      <div className="flex min-w-0 flex-col gap-2">
                        <div className="flex flex-wrap items-center gap-3">
                          <p className="text-body font-medium text-ink">{t(`event.${eventKey(delivery.eventType)}`)}</p>
                          <StatusPill size="sm" status={DELIVERY_PILL[delivery.state]} label={t(`state.${delivery.state}`)} />
                        </div>
                        <p className="min-w-0 font-mono text-caption break-all text-ink-2">{delivery.endpointUrl ?? delivery.endpointId}</p>
                        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-caption">
                          <dt className="text-ink-2">{t('deliveries.attempts')}</dt>
                          <dd className="text-ink tabular-nums">{plural(delivery.attempts).n}</dd>
                          <dt className="text-ink-2">{t('deliveries.last')}</dt>
                          <dd className="text-ink">{delivery.lastAttempt !== null ? formatDateTime(delivery.lastAttempt.at) : t('deliveries.none')}</dd>
                          <dt className="text-ink-2">{t('deliveries.answer')}</dt>
                          <dd className="text-ink">{answerText(t, delivery.lastAttempt)}</dd>
                          {delivery.nextAttemptAt !== null ? (
                            <>
                              <dt className="text-ink-2">{t('deliveries.next')}</dt>
                              <dd className="text-ink">{formatDateTime(delivery.nextAttemptAt)}</dd>
                            </>
                          ) : null}
                        </dl>
                      </div>
                      {endpointLive ? (
                        <div className="shrink-0">
                          <RedeliverButton
                            action={redeliverWebhookAction.bind(null, delivery.id)}
                            sent={t('deliveries.redelivered')}
                            failed={t('deliveries.redeliverFailed')}
                            words={{ label: t('deliveries.redeliver'), pending: t('deliveries.redelivering'), errors: errorWords }}
                          />
                        </div>
                      ) : null}
                    </Row>
                  )
                })}
              </Rows>
            )}
          </Section>

          <Section id="log" title={t('log.title')} description={t('log.description')}>
            {settings.requests.length === 0 ? (
              <EmptyState illustration={<FilesIllustration sector="lagoon" size={120} />} density="compact" message={t('log.empty')} />
            ) : (
              <Rows testId="api-requests">
                {settings.requests.map((request) => (
                  <Row key={request.id} testId="api-request" data-status={String(request.status)}>
                    <div className="flex min-w-0 flex-col gap-1">
                      <p className="min-w-0 font-mono text-label break-all text-ink">
                        {request.method} /api{request.route}
                      </p>
                      <p className="max-w-none text-caption text-ink-2">
                        {formatDateTime(request.at)}
                        {'. '}
                        {t('log.key')}: <span className="font-mono">{request.keyPrefix}</span>
                        {request.keyName !== null ? ` (${request.keyName})` : ` (${t('log.unknownKey')})`}
                        {request.replayed ? `. ${t('log.replayed')}` : null}
                      </p>
                    </div>
                    <div className="shrink-0">
                      <StatusPill size="sm" status={request.status < 400 ? 'cleared' : request.status === 429 ? 'hold' : 'declined'} label={t('deliveries.httpStatus', { status: String(request.status) })} />
                    </div>
                  </Row>
                ))}
              </Rows>
            )}
          </Section>
        </>
      )}
    </div>
  )
}
