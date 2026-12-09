'use client'

import { Button, Field, Input, RadioGroup } from '@identlayer/ui'
import { useState } from 'react'
import type { DeclareOwnerInput } from '@/server/usecases'
import { fill, type LinkCopy } from './copy'
import { Problem, ScreenTitle } from './parts'

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** One owner: a person, a company, or the person who runs the company. Checked here first, in plain words, then by the use-case. */
export function OwnerForm({
  copy,
  target,
  busy,
  error,
  onSubmit,
}: {
  copy: LinkCopy
  target: { parentPartyId: string; parentName: string; official: boolean }
  busy: boolean
  error: string | null
  onSubmit: (input: DeclareOwnerInput) => void
}) {
  const t = copy.owners.form
  const [type, setType] = useState<'person' | 'company'>('person')
  const [name, setName] = useState('')
  const [percent, setPercent] = useState('')
  const [email, setEmail] = useState('')
  const [errors, setErrors] = useState<{ name?: string; percent?: string; email?: string }>({})
  const person = target.official || type === 'person'

  const submit = () => {
    const share = Number(percent.replace(',', '.').replace('%', '').trim())
    const next: typeof errors = {}
    if (name.trim().length < 2) next.name = t.errorName
    if (!target.official && (percent.trim() === '' || !Number.isFinite(share) || share <= 0 || share > 100)) next.percent = t.errorPercent
    if (person && email.trim() !== '' && !EMAIL.test(email.trim())) next.email = t.errorEmail
    setErrors(next)
    if (Object.keys(next).length > 0) return
    onSubmit({
      parentPartyId: target.parentPartyId,
      type: target.official ? 'managing_official' : type,
      displayName: name.trim(),
      ...(target.official ? {} : { ownershipPercent: share }),
      ...(person && email.trim() !== '' ? { email: email.trim() } : {}),
    })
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
        <ScreenTitle>{fill(target.official ? t.titleOfficial : t.title, { company: target.parentName })}</ScreenTitle>
        {target.official ? <p className="text-body text-ink-2">{t.officialIntro}</p> : null}
      </div>
      <div className="flex flex-col gap-6">
        {target.official ? null : (
          <Field label={t.type} group>
            <RadioGroup
              value={type}
              onValueChange={(value) => setType(value === 'company' ? 'company' : 'person')}
              options={[
                { value: 'person', label: copy.owners.person },
                { value: 'company', label: copy.owners.company },
              ]}
            />
          </Field>
        )}
        <Field label={person ? t.name : t.nameCompany} hint={person ? t.nameHint : t.nameCompanyHint} error={errors.name} required>
          <Input value={name} onChange={(event) => setName(event.target.value)} autoComplete="off" maxLength={200} />
        </Field>
        {target.official ? null : (
          <Field label={t.percent} hint={t.percentHint} error={errors.percent} required>
            <Input mono inputMode="decimal" value={percent} onChange={(event) => setPercent(event.target.value)} autoComplete="off" maxLength={8} />
          </Field>
        )}
        {person ? (
          <Field label={t.email} hint={t.emailHint} error={errors.email} optionalLabel={t.optional}>
            <Input type="email" inputMode="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="off" maxLength={254} />
          </Field>
        ) : null}
      </div>
      {error !== null ? <Problem>{error}</Problem> : null}
      <Button type="submit" variant="brand" size="lg" fullWidth loading={busy} loadingLabel={t.saving}>
        {t.save}
      </Button>
    </form>
  )
}
