'use client'

import { Button } from '@identlayer/ui'
import { useState } from 'react'
import type { ActionResult } from '@/server/action-result'
import { AccountForm, FormFailure, type AccountErrorWords, type AccountValues } from './AccountForm'
import { qrImageSource } from './qr'

export type SecondFactorWords = {
  start: string
  starting: string
  qrAlt: string
  secretLabel: string
  code: string
  codeHint: string
  required: string
  submit: string
  submitting: string
  done: string
  errors: AccountErrorWords
}

type Enrolment = { factorId: string; qrCode: string; secret: string }

/**
 * Setting up an authenticator app: one button starts it, then the QR code and
 * the key are shown once, with the field for the first code. The factor id
 * goes back with the code; the server accepts it only if it is the person's
 * own. Holds no copy of its own.
 */
export function SecondFactorEnrolment({
  start,
  verify,
  words,
}: {
  start: () => Promise<ActionResult<Enrolment>>
  verify: (values: AccountValues) => Promise<ActionResult<{ next: string }>>
  words: SecondFactorWords
}) {
  const [enrolment, setEnrolment] = useState<Enrolment | null>(null)
  const [pending, setPending] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)

  async function begin() {
    if (pending) return
    setPending(true)
    setFailure(null)
    try {
      const result = await start()
      if (result.ok) setEnrolment(result.data)
      else setFailure(words.errors[result.code as keyof AccountErrorWords] ?? words.errors.error)
    } catch {
      setFailure(words.errors.error)
    } finally {
      setPending(false)
    }
  }

  if (enrolment === null) {
    return (
      <div className="flex flex-col gap-4">
        {failure !== null ? <FormFailure message={failure} /> : null}
        <div>
          <Button type="button" onClick={begin} loading={pending} loadingLabel={words.starting} data-testid="second-factor-start">
            {words.start}
          </Button>
        </div>
      </div>
    )
  }

  const qrSource = qrImageSource(enrolment.qrCode)
  return (
    <div className="flex flex-col gap-8" data-testid="second-factor-enrolment">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
        {qrSource !== null ? <img src={qrSource} alt={words.qrAlt} width={160} height={160} className="size-40 shrink-0 rounded-control bg-canvas" data-testid="second-factor-qr" /> : null}
        <div className="flex min-w-0 flex-col gap-2">
          <p className="text-label text-ink">{words.secretLabel}</p>
          <code className="break-all rounded-row bg-mist p-3 font-mono text-body text-ink" data-testid="second-factor-secret">
            {enrolment.secret}
          </code>
        </div>
      </div>
      <AccountForm
        testId="second-factor-form"
        action={verify}
        followNext
        hidden={{ factorId: enrolment.factorId }}
        submit={words.submit}
        submitting={words.submitting}
        done={words.done}
        errors={words.errors}
        fields={[{ kind: 'text', name: 'code', label: words.code, hint: words.codeHint, required: words.required, maxLength: 7, mono: true, inputMode: 'numeric', autoComplete: 'one-time-code' }]}
      />
    </div>
  )
}
