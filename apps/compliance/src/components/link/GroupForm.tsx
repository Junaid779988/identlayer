'use client'

import { Button, Field, Textarea } from '@identlayer/ui'
import { useState } from 'react'
import type { RecordBeneficiaryClassInput } from '@/server/usecases'
import { fill, type LinkCopy } from './copy'
import { Problem, ScreenTitle } from './parts'

/**
 * A trust's beneficiaries described as a group, where the trust names them
 * as a group and not one by one (ER-058, "classes of Beneficiaries"; trusts
 * pass). Saved once: the person is told so before they save.
 */
export function GroupForm({
  copy,
  target,
  busy,
  error,
  onSubmit,
}: {
  copy: LinkCopy
  target: { partyId: string; name: string }
  busy: boolean
  error: string | null
  onSubmit: (input: RecordBeneficiaryClassInput) => void
}) {
  const t = copy.owners.group
  const [text, setText] = useState('')
  const [problem, setProblem] = useState<string | undefined>(undefined)
  const submit = () => {
    if (text.trim().length < 2) {
      setProblem(t.error)
      return
    }
    setProblem(undefined)
    onSubmit({ partyId: target.partyId, beneficiaryClass: text.trim() })
  }
  return (
    <form
      className="flex flex-col gap-8"
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        submit()
      }}
    >
      <div className="flex flex-col gap-3">
        <ScreenTitle>{fill(t.title, { company: target.name })}</ScreenTitle>
        <p className="text-body text-ink-2">{t.intro}</p>
      </div>
      <Field label={t.label} hint={t.hint} error={problem} required>
        <Textarea value={text} onChange={(event) => setText(event.target.value)} maxLength={500} rows={3} />
      </Field>
      {error !== null ? <Problem>{error}</Problem> : null}
      <Button type="submit" variant="brand" size="lg" fullWidth loading={busy} loadingLabel={t.saving}>
        {t.save}
      </Button>
    </form>
  )
}
