'use client'

import { ICON_SIZE, Button, Checkbox, IndexCard } from '@identlayer/ui'
import { BadgeCheck, Check, Minus } from 'lucide-react'
import { useParams } from 'next/navigation'
import { useEffect, useState, type ReactNode } from 'react'
import { shareReusedIdentityAction, withdrawReuseConsentAction } from '@/app/l/[token]/reuse-actions'
import { fill } from '@/components/link/copy'
import { Notice, Problem, ScreenTitle } from '@/components/link/parts'
import type { Messages } from '@/i18n/messages'
import type { ActionResult } from '@/server/action-result'
import type { ReuseLinkView } from '@/server/usecases'

export type ReuseCopy = Omit<Messages['reuse'], 'officer'>

/** Dates formatted on the server, so they read the same everywhere. */
export interface ReuseDates {
  verified: string
  shared: string | null
  withdrawn: string | null
}

type Screen = 'offer' | 'consent' | 'done' | 'skipped'

/**
 * The reuse step (M10), placed in front of the link flow when the flag is on.
 *
 * `offer`: the person may share the identity they verified for another
 * identlayer brokerage, or verify again here. Sharing needs their own tick on
 * wording that names this brokerage. After it the page reloads, so the flow
 * below starts from what is now saved: identity done.
 *
 * `shared`: a short note above the flow, with the one way to stop future
 * sharing. What this brokerage already holds stays with it.
 */
export function ReuseStep({ view, copy, dates, children }: { view: Exclude<ReuseLinkView, { state: 'none' }>; copy: ReuseCopy; dates: ReuseDates; children: ReactNode }) {
  const { token } = useParams<{ token: string }>()
  const organisation = view.organisation
  const [screen, setScreen] = useState<Screen>('offer')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<{ text: string; reload: boolean } | null>(null)
  const [agreed, setAgreed] = useState(false)
  const [missing, setMissing] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [withdrawn, setWithdrawn] = useState(view.state === 'shared' ? view.withdrawnAt !== null : false)
  const [ready, setReady] = useState(false)
  useEffect(() => setReady(true), [])

  const words = (result: { code: string }) => {
    if (result.code === 'conflict') return { text: screen === 'consent' ? copy.errors.changed : copy.errors.gone, reload: true }
    if (result.code === 'not_found' || result.code === 'not_permitted') return { text: copy.errors.closed, reload: true }
    return { text: copy.errors.generic, reload: false }
  }
  async function run<T>(action: () => Promise<ActionResult<T>>): Promise<T | null> {
    setBusy(true)
    setError(null)
    try {
      const result = await action()
      if (result.ok) return result.data
      setError(words(result))
      return null
    } catch {
      setError({ text: copy.errors.generic, reload: false })
      return null
    } finally {
      setBusy(false)
    }
  }

  const problem =
    error === null ? null : (
      <Problem
        action={
          error.reload ? (
            <Button variant="secondary" size="md" onClick={() => window.location.reload()}>
              {copy.errors.reload}
            </Button>
          ) : undefined
        }
      >
        {error.text}
      </Problem>
    )

  if (view.state === 'shared') {
    return (
      <div className="flex flex-col gap-8" data-testid="reuse-shared" data-ready={ready ? 'true' : 'false'} data-withdrawn={withdrawn ? 'true' : 'false'}>
        <div className="flex flex-col gap-4 rounded-floating border border-line p-4">
          <Notice status="cleared" title={fill(copy.shared.title, { organisation })} testId="reuse-shared-notice">
            {fill(copy.shared.body, { date: dates.shared ?? '', verified: dates.verified })}
          </Notice>
          {withdrawn ? (
            <Notice status="hold" title={copy.shared.stopped} testId="reuse-stopped">
              {fill(copy.shared.stoppedBody, { organisation })}
            </Notice>
          ) : confirming ? (
            <div className="flex flex-col gap-3" role="group" aria-label={copy.shared.stop}>
              <p className="text-label font-normal text-ink">{fill(copy.shared.confirm, { organisation })}</p>
              <div className="flex flex-col gap-3 sm:flex-row">
                <Button
                  variant="secondary"
                  size="md"
                  loading={busy}
                  loadingLabel={copy.shared.confirmYes}
                  onClick={async () => {
                    const data = await run(() => withdrawReuseConsentAction(token))
                    if (data !== null) {
                      setWithdrawn(true)
                      setConfirming(false)
                    }
                  }}
                >
                  {copy.shared.confirmYes}
                </Button>
                <Button variant="quiet" size="md" disabled={busy} onClick={() => setConfirming(false)}>
                  {copy.shared.confirmNo}
                </Button>
              </div>
            </div>
          ) : (
            <Button variant="quiet" size="md" className="-ms-3 self-start" onClick={() => setConfirming(true)}>
              {copy.shared.stop}
            </Button>
          )}
          {problem}
        </div>
        {children}
      </div>
    )
  }

  if (screen === 'skipped') return <>{children}</>

  if (screen === 'done') {
    return (
      <div className="flex flex-col gap-8" data-testid="reuse-done">
        <div className="flex flex-col gap-3">
          <ScreenTitle>{copy.done.title}</ScreenTitle>
          <p className="text-body text-ink-2">{fill(copy.done.body, { organisation })}</p>
        </div>
        <Notice status="cleared" title={fill(copy.shared.title, { organisation })} />
        <Button variant="brand" size="lg" fullWidth onClick={() => window.location.reload()}>
          {copy.done.continue}
        </Button>
      </div>
    )
  }

  if (screen === 'consent') {
    const points = [copy.consent.what, copy.consent.who, copy.consent.keep, copy.consent.stop]
    return (
      <form
        className="flex flex-col gap-8"
        noValidate
        data-testid="reuse-consent"
        onSubmit={async (event) => {
          event.preventDefault()
          if (!agreed) {
            setMissing(true)
            return
          }
          const data = await run(() => shareReusedIdentityAction(token, { textVersion: copy.consent.version, agreed: true }))
          if (data !== null) setScreen('done')
        }}
      >
        <div className="flex flex-col gap-3">
          <ScreenTitle>{fill(copy.consent.title, { organisation })}</ScreenTitle>
          <p className="text-body text-ink-2">{copy.consent.intro}</p>
        </div>
        <ol className="flex flex-col gap-4" data-testid="reuse-consent-text" data-version={copy.consent.version}>
          {points.map((point, index) => (
            <li key={point} className="flex items-start gap-3">
              <span aria-hidden className="flex size-6 shrink-0 items-center justify-center rounded-full bg-mist text-caption text-ink-2 tabular-nums">
                {index + 1}
              </span>
              <p className="text-body text-ink">{fill(point, { organisation })}</p>
            </li>
          ))}
        </ol>
        <div className="flex flex-col gap-3">
          <Checkbox
            label={fill(copy.consent.agree, { organisation })}
            checked={agreed}
            invalid={missing && !agreed}
            onCheckedChange={(value) => {
              setAgreed(value === true)
              setMissing(false)
            }}
          />
          {missing && !agreed ? <Problem>{copy.consent.needAgree}</Problem> : null}
        </div>
        {problem}
        <div className="flex flex-col gap-3">
          <Button type="submit" variant="brand" size="lg" fullWidth loading={busy} loadingLabel={copy.consent.submit}>
            {copy.consent.submit}
          </Button>
          <Button type="button" variant="quiet" size="lg" fullWidth disabled={busy} onClick={() => setScreen('offer')}>
            {copy.consent.back}
          </Button>
        </div>
      </form>
    )
  }

  return (
    <div className="flex flex-col gap-8" data-testid="reuse-offer" data-ready={ready ? 'true' : 'false'}>
      <div className="flex flex-col gap-3">
        <ScreenTitle>{copy.offer.title}</ScreenTitle>
        <p className="text-body text-ink">{fill(copy.offer.body, { date: dates.verified, organisation })}</p>
      </div>
      <IndexCard tab={copy.offer.sharedTitle} sector="lagoon" className="flex flex-col gap-4">
        <ul className="flex flex-col gap-3">
          {[copy.offer.sharedResult, copy.offer.sharedDocuments].map((line) => (
            <li key={line} className="flex items-start gap-3">
              <Check aria-hidden size={20} strokeWidth={1.75} className="mt-0.5 shrink-0 text-cleared-700" />
              <span className="text-body text-ink">{line}</span>
            </li>
          ))}
          <li className="flex items-start gap-3">
            <Minus aria-hidden size={20} strokeWidth={1.75} className="mt-0.5 shrink-0 text-ink-2" />
            <span className="text-body text-ink-2">{copy.offer.notShared}</span>
          </li>
        </ul>
        <p className="text-label font-normal text-ink-2">{fill(copy.offer.still, { organisation })}</p>
        {view.simulated ? (
          <p className="flex items-center gap-2 text-caption font-normal text-ink-2" data-testid="reuse-simulated">
            <BadgeCheck aria-hidden size={ICON_SIZE.inline} strokeWidth={1.75} className="shrink-0" />
            {copy.offer.simulated}
          </p>
        ) : null}
      </IndexCard>
      {problem}
      <div className="flex flex-col gap-3">
        <Button variant="brand" size="lg" fullWidth onClick={() => setScreen('consent')}>
          {copy.offer.use}
        </Button>
        <Button variant="secondary" size="lg" fullWidth onClick={() => setScreen('skipped')}>
          {copy.offer.again}
        </Button>
      </div>
    </div>
  )
}
