'use client'

import { Button, Checkbox } from '@identlayer/ui'
import { useState } from 'react'
import type { LinkFlowView } from '@/server/usecases'
import { fill, type LinkCopy, type LinkSector } from './copy'
import { Problem, ScreenTitle } from './parts'

/**
 * The words a person agrees to, and the tick that says so. The version shown
 * is sent with the tick, so the record names the wording.
 */
export function ConsentScreen({
  view,
  copy,
  sector,
  busy,
  error,
  onAgree,
}: {
  view: LinkFlowView
  copy: LinkCopy
  /** The developer share choice is offered only where the sector has developers (real estate). */
  sector: LinkSector
  busy: boolean
  error: string | null
  onAgree: (input: { textVersion: string; shareWithDeveloper: boolean }) => void
}) {
  const t = copy.consent
  const organisation = view.organisation.name
  const [agreed, setAgreed] = useState(false)
  const [share, setShare] = useState(false)
  const [missing, setMissing] = useState(false)
  const points = [t.what, t.why, t.who, t.keep]
  return (
    <form
      className="flex flex-col gap-8"
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        if (!agreed) {
          setMissing(true)
          return
        }
        onAgree({ textVersion: t.version, shareWithDeveloper: share })
      }}
    >
      <div className="flex flex-col gap-3">
        <ScreenTitle>{t.title}</ScreenTitle>
        <p className="text-body text-ink-2">{t.intro}</p>
      </div>
      <ol className="flex flex-col gap-4" data-testid="consent-text" data-version={t.version}>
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
          label={t.agree}
          checked={agreed}
          invalid={missing && !agreed}
          onCheckedChange={(value) => {
            setAgreed(value === true)
            setMissing(false)
          }}
        />
        {missing && !agreed ? <Problem>{t.needAgree}</Problem> : null}
      </div>
      {view.role === 'customer' && sector.developerShare ? (
        <div className="flex flex-col gap-3 border-t border-line pt-6">
          <p className="text-label text-ink-2">{t.shareTitle}</p>
          <Checkbox label={t.share} hint={t.shareHint} checked={share} onCheckedChange={(value) => setShare(value === true)} />
        </div>
      ) : null}
      {error !== null ? <Problem>{error}</Problem> : null}
      <Button type="submit" variant="brand" size="lg" fullWidth loading={busy} loadingLabel={t.submit}>
        {t.submit}
      </Button>
    </form>
  )
}
