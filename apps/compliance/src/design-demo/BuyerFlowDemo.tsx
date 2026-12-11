'use client'

import {
  BrandScope,
  Button,
  CompletionCheck,
  Stepper,
  UploadTile,
  type BrandAccentResult,
  ICON_SIZE,
} from '@identlayer/ui'
import { RotateCcw } from 'lucide-react'
import { BrandMark } from '@/components/BrandMark'
import { useEffect, useState } from 'react'
import { fill, messages as t, type Messages } from './messages'
import { Filled, Grid, Mono, Section, Specimen, Sub } from './parts'

function steps(t: Messages) {
  return [
    { id: 'welcome', label: t.buyer.steps.welcome },
    { id: 'identity', label: t.buyer.steps.identity },
    { id: 'company', label: t.buyer.steps.company },
    { id: 'funds', label: t.buyer.steps.funds },
  ]
}

/** The new deal wizard's steps (WIZARD_STEPS in components/workspace/NewDealForm.tsx). */
function wizardSteps(t: Messages) {
  const w = t.buyer.wizardSteps
  return [
    { id: 'property', label: w.property },
    { id: 'payment', label: w.payment },
    { id: 'parties', label: w.parties },
    { id: 'review', label: w.review },
  ]
}

/* An abstract page drawn in tokens' shades, standing in for a photographed document: no people (brief 6.9). */
const SAMPLE_IMAGE = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><rect width="48" height="48" fill="#eef2ff"/><rect x="8" y="10" width="32" height="28" rx="3" fill="#dde5ff"/><rect x="12" y="16" width="14" height="3" fill="#3b5bfd"/><rect x="12" y="23" width="24" height="2" fill="#2238b8"/><rect x="12" y="28" width="18" height="2" fill="#2238b8"/></svg>`

/** Step 2 of the buyer link at phone width (brief 7.3), inside one brokerage's accent. */
function BuyerScreen({ t, accent }: { t: Messages; accent: string }) {
  const [result, setResult] = useState<BrandAccentResult | null>(null)
  const b = t.buyer
  const hex = <Mono>{accent.toUpperCase()}</Mono>
  const message =
    result?.status === 'applied' ? (
      <Filled template={b.applied} values={{ hex, ratio: result.ratio.toFixed(2) }} />
    ) : result?.status === 'fallback' ? (
      <Filled template={b.fallback} values={{ hex, ratio: (result.ratio ?? 0).toFixed(2) }} />
    ) : null
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <BrandScope accent={accent} onResolve={setResult} className="rounded-index border border-line bg-canvas p-6">
        <div className="flex min-w-0 items-center gap-2">
          <span aria-hidden className="flex size-8 shrink-0 items-center justify-center rounded-control bg-accent text-label text-white">
            D
          </span>
          <span className="truncate text-label text-ink">{b.brokerage}</span>
        </div>
        <Stepper
          className="mt-8"
          steps={steps(t)}
          current={1}
          label={b.progress}
          positionLabel={fill(b.position, { n: 2 })}
          doneLabel={b.done}
        />
        <h4 className="mt-6 text-section text-ink">{b.heading}</h4>
        <div className="mt-4 flex flex-col gap-3 rounded-floating bg-mist p-4">
          <p className="text-body text-ink">{b.body}</p>
          <p className="text-label font-normal text-ink-2">{b.why}</p>
        </div>
        <Button variant="brand" size="lg" fullWidth className="mt-6">
          {b.start}
        </Button>
        {/*
          Copy pass (11 December 2026): the link's own footer, drawn as app/l/[token]/page.tsx draws it, so /design
          shows what a link holder sees; design.test.ts holds `buyer.footer` to link.json `shell.footer` (a client
          module may not import a message file). It said "Verified with identlayer" (brief 7.3) while no identity
          check runs (open question 366).
        */}
        <p className="mt-3 flex items-center justify-center gap-2 text-caption font-normal text-ink-2" data-testid="design-link-footer">
          <span>{b.footer}</span>
          <BrandMark size={16} tone="ink" />
        </p>
      </BrandScope>
      <p className="text-caption font-normal text-ink-2">
        {message}
      </p>
    </div>
  )
}

export function BuyerFlowDemo() {
  const b = t.buyer
  const [run, setRun] = useState(0)
  const [files, setFiles] = useState<File[]>([])
  const [images, setImages] = useState<File[]>([])
  // Files exist only in the browser, so the samples are added after mount.
  useEffect(() => {
    setFiles([new File([new Uint8Array(482_000)], 'Demo-bank-statement.pdf', { type: 'application/pdf' })])
    setImages([new File([SAMPLE_IMAGE], 'Demo-passport-page.svg', { type: 'image/svg+xml' })])
  }, [])
  const remove = (name: string) => fill(b.uploadRemove, { name })
  return (
    <Section id="buyer" title={b.title} intro={b.intro}>
      <Sub title={b.brand} note={b.brandNote}>
        <Grid>
          <div className="lg:col-span-4">
            <BuyerScreen t={t} accent="#0b6e4f" />
          </div>
          <div className="lg:col-span-4">
            <BuyerScreen t={t} accent="#f2c94c" />
          </div>
          <div className="flex flex-col gap-3 lg:col-span-4">
            <div className="flex flex-col items-center gap-4 rounded-index border border-line bg-canvas p-6 py-12 text-center">
              <CompletionCheck key={run} label={b.submitted} />
              <h4 className="text-card text-ink">{b.submittedTitle}</h4>
              <p className="text-label font-normal text-ink-2">{b.submittedBody}</p>
              <Button variant="quiet" size="sm" icon={<RotateCcw aria-hidden size={ICON_SIZE.inline} strokeWidth={1.75} />} onClick={() => setRun((n) => n + 1)}>
                {b.replay}
              </Button>
            </div>
            <p className="text-caption font-normal text-ink-2">{b.completionNote}</p>
          </div>
        </Grid>
      </Sub>

      <Sub title={b.stepper}>
        <div className="flex max-w-reading flex-col gap-8">
          {[0, 2, 3].map((current) => (
            <Stepper
              key={current}
              steps={steps(t)}
              current={current}
              label={b.progress}
              positionLabel={fill(b.position, { n: current + 1 })}
              doneLabel={b.done}
            />
          ))}
        </div>
      </Sub>

      <Sub title={b.wizard}>
        <div className="flex max-w-reading flex-col gap-8" data-testid="wizard-steppers">
          {[0, 3].map((current) => (
            <Stepper
              key={current}
              steps={wizardSteps(t)}
              current={current}
              label={b.wizardProgress}
              positionLabel={fill(b.wizardPosition, { n: current + 1 })}
              doneLabel={b.done}
            />
          ))}
        </div>
      </Sub>

      <Sub title={b.upload}>
        <Grid>
          <Specimen label={t.state.filled} className="items-stretch lg:col-span-5">
            <UploadTile title={b.uploadTitle} hint={b.uploadHint} removeLabel={remove} accept="image/*,.pdf" multiple files={files} onFilesChange={setFiles} />
          </Specimen>
          <Specimen label={b.uploadImage} className="items-stretch lg:col-span-7" data-testid="upload-image">
            <UploadTile title={b.uploadTitle} hint={b.uploadHint} removeLabel={remove} accept="image/*,.pdf" files={images} onFilesChange={setImages} />
          </Specimen>
          <Specimen label={t.state.error} className="items-stretch lg:col-span-7">
            <UploadTile title={b.uploadTitle} hint={b.uploadHint} removeLabel={remove} error={b.uploadError} accept="image/*,.pdf" />
          </Specimen>
          <Specimen label={t.state.disabled} className="items-stretch lg:col-span-5">
            <UploadTile title={b.uploadFundsLabel} hint={b.uploadWaiting} removeLabel={remove} disabled />
          </Specimen>
        </Grid>
      </Sub>
    </Section>
  )
}
