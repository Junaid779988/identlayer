'use client'

import { Button } from '@identlayer/ui'
import { ExternalLink } from 'lucide-react'
import type { LinkFlowView, SimulatedIdentityOutcome } from '@/server/usecases'
import { fill, type LinkCopy } from './copy'
import { CountriesForm, type CountryChoice } from './CountriesForm'
import { Notice, Problem, Reason, ScreenTitle } from './parts'

/**
 * The identity step. With a real provider the person opens the provider's own
 * hosted check (the Sumsub Web SDK link) and comes back to say they have
 * finished. In the local demo there is no provider, so a clearly marked panel
 * lets them choose how the simulated check ends.
 */
export function IdentityScreen({
  view,
  copy,
  hostedUrl,
  busy,
  error,
  onStart,
  onCheck,
  onContinue,
  countries,
  countriesSaved,
  onSaveCountries,
}: {
  view: LinkFlowView
  copy: LinkCopy
  /** Where the provider's check opens, once one has been started on this visit. */
  hostedUrl: string | null
  busy: string | null
  error: string | null
  onStart: (outcome?: SimulatedIdentityOutcome) => void
  onCheck: () => void
  onContinue: () => void
  /** Countries pass: the picker's choices, whether the holder's countries were saved on this visit, and the save. */
  countries: readonly CountryChoice[]
  countriesSaved: boolean
  onSaveCountries: (input: { residenceCountry: string | null; nationalityCountry?: string | null }) => void
}) {
  const t = copy.identity
  const state = view.identity.state
  const company = view.party.kind !== 'individual'
  /* A trust reads "trust", never "company" (trusts pass). */
  const trust = view.party.kind === 'legal_arrangement'
  const organisation = view.organisation.name
  const settled = state === 'passed' || state === 'failed' || state === 'pending'
  const demo: { outcome: SimulatedIdentityOutcome; label: string }[] = [
    { outcome: 'pass', label: t.demoPass },
    { outcome: 'retry', label: t.demoRetry },
    { outcome: 'fail', label: t.demoFail },
  ]
  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-3">
        <ScreenTitle>{trust ? t.titleTrust : company ? t.titleCompany : t.title}</ScreenTitle>
        {state === 'open' ? (
          <p className="text-body text-ink">
            {t.time} {trust ? t.needTrust : company ? t.needCompany : t.need}
          </p>
        ) : null}
      </div>

      {state === 'passed' ? (
        <Notice status="cleared" title={t.passedTitle} testId="identity-state">
          {t.passedBody}
        </Notice>
      ) : null}
      {state === 'pending' ? (
        <Notice status="progress" title={t.pendingTitle} testId="identity-state">
          {t.pendingBody}
        </Notice>
      ) : null}
      {state === 'retry' ? (
        <Notice status="hold" title={t.retryTitle} testId="identity-state">
          {t.retryBody}
        </Notice>
      ) : null}
      {state === 'failed' ? (
        <Notice status="hold" title={t.failedTitle} testId="identity-state">
          {fill(t.failedBody, { organisation })}
        </Notice>
      ) : null}

      {state === 'open' ? <Reason>{fill(trust ? t.whyTrust : company ? t.whyCompany : t.why, { organisation: view.organisation.name })}</Reason> : null}
      {/* Countries pass: where the holder lives or is based, before the check starts (a company is sent to the provider with its country, question 377), and correctable after. */}
      <CountriesForm view={view} copy={copy} countries={countries} busy={busy === 'countries'} saved={countriesSaved} onSave={onSaveCountries} />
      {error !== null ? <Problem>{error}</Problem> : null}

      {settled ? (
        <div className="flex flex-col gap-3">
          <Button variant="brand" size="lg" fullWidth onClick={onContinue}>
            {t.continue}
          </Button>
          {state === 'pending' ? (
            <Button variant="secondary" size="lg" fullWidth loading={busy === 'check'} loadingLabel={t.checkingNow} onClick={onCheck}>
              {t.finished}
            </Button>
          ) : null}
        </div>
      ) : view.identity.simulated ? (
        <section aria-labelledby="demo-check" className="flex flex-col gap-4 rounded-index border border-dashed border-ink-3 p-7" data-testid="identity-demo">
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex h-6 items-center rounded-full bg-cobalt-50 px-2 text-caption text-cobalt-700">{t.demoTag}</span>
              <h2 id="demo-check" className="text-label text-ink">
                {t.demoTitle}
              </h2>
            </div>
            <p className="text-label font-normal text-ink-2">{t.demoBody}</p>
          </div>
          <div className="flex flex-col gap-3">
            {demo.map((choice, index) => (
              <Button
                key={choice.outcome}
                variant={index === 0 ? 'brand' : 'secondary'}
                size="lg"
                fullWidth
                loading={busy === choice.outcome}
                loadingLabel={t.starting}
                disabled={busy !== null && busy !== choice.outcome}
                data-outcome={choice.outcome}
                onClick={() => onStart(choice.outcome)}
              >
                {choice.label}
              </Button>
            ))}
          </div>
        </section>
      ) : hostedUrl !== null ? (
        <div className="flex flex-col gap-3">
          <Button asChild variant="brand" size="lg" fullWidth trailingIcon={<ExternalLink aria-hidden size={20} strokeWidth={1.75} />}>
            <a href={hostedUrl} target="_blank" rel="noopener noreferrer">
              {t.open}
            </a>
          </Button>
          <p className="mx-auto text-center text-caption font-normal text-ink-2">{t.openHint}</p>
          <Button variant="secondary" size="lg" fullWidth loading={busy === 'check'} loadingLabel={t.checkingNow} onClick={onCheck}>
            {t.finished}
          </Button>
        </div>
      ) : (
        <Button variant="brand" size="lg" fullWidth loading={busy === 'start'} loadingLabel={t.starting} onClick={() => onStart()}>
          {state === 'retry' ? t.tryAgain : t.start}
        </Button>
      )}
    </div>
  )
}
