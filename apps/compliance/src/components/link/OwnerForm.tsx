'use client'

import { Button, Field, Input, RadioGroup, Select } from '@identlayer/ui'
import { useState } from 'react'
import type { DeclareOwnerInput } from '@/server/usecases'
import { fill, type LinkCopy } from './copy'
import type { CountryChoice } from './CountriesForm'
import type { OwnerTarget } from './OwnersScreen'
import { Problem, ScreenTitle } from './parts'

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

type TrustRole = NonNullable<DeclareOwnerInput['role']>

/**
 * One owner: a person, a company, or the person who runs the company. Checked here first, in plain words, then by the use-case.
 * Beneath a trust (trusts pass): a person or a company and who they are in the trust, from the roles its pack asks for, with no share.
 */
export function OwnerForm({
  copy,
  target,
  roles = [],
  countries,
  busy,
  error,
  onSubmit,
}: {
  copy: LinkCopy
  target: OwnerTarget
  /** Beneath a trust: the roles to offer, the pack's required ones first. */
  roles?: readonly TrustRole[]
  /** Countries pass: the picker's choices (core countryOptions). */
  countries: readonly CountryChoice[]
  busy: boolean
  error: string | null
  onSubmit: (input: DeclareOwnerInput) => void
}) {
  const t = copy.owners.form
  const [type, setType] = useState<'person' | 'company'>('person')
  const [name, setName] = useState('')
  const [percent, setPercent] = useState('')
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<TrustRole | ''>('')
  const [residence, setResidence] = useState('')
  const [nationality, setNationality] = useState('')
  const [errors, setErrors] = useState<{ name?: string; percent?: string; email?: string; role?: string }>({})
  const trust = target.trust && !target.official
  const person = target.official || type === 'person'

  const submit = () => {
    const share = Number(percent.replace(',', '.').replace('%', '').trim())
    const next: typeof errors = {}
    if (name.trim().length < 2) next.name = t.errorName
    if (trust && role === '') next.role = t.roleError
    if (!target.official && !trust && (percent.trim() === '' || !Number.isFinite(share) || share <= 0 || share > 100)) next.percent = t.errorPercent
    if (person && email.trim() !== '' && !EMAIL.test(email.trim())) next.email = t.errorEmail
    setErrors(next)
    if (Object.keys(next).length > 0) return
    onSubmit({
      parentPartyId: target.parentPartyId,
      type: target.official ? 'managing_official' : type,
      displayName: name.trim(),
      ...(target.official || trust ? {} : { ownershipPercent: share }),
      ...(trust && role !== '' ? { role } : {}),
      ...(person && email.trim() !== '' ? { email: email.trim() } : {}),
      ...(residence !== '' ? { residenceCountry: residence } : {}),
      ...(person && nationality !== '' ? { nationalityCountry: nationality } : {}),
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
        <ScreenTitle>{fill(target.official ? t.titleOfficial : trust ? t.titleTrust : t.title, { company: target.parentName })}</ScreenTitle>
        {target.official ? <p className="text-body text-ink-2">{t.officialIntro}</p> : null}
      </div>
      <div className="flex flex-col gap-6">
        {target.official ? null : (
          <Field label={trust ? t.typeTrust : t.type} group>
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
        {trust ? (
          <Field label={t.role} error={errors.role} group required>
            <RadioGroup value={role} onValueChange={(value) => setRole(roles.find((item) => item === value) ?? '')} options={roles.map((item) => ({ value: item, label: copy.owners.roles[item] }))} />
          </Field>
        ) : null}
        <Field label={person ? t.name : t.nameCompany} hint={person ? t.nameHint : t.nameCompanyHint} error={errors.name} required>
          <Input value={name} onChange={(event) => setName(event.target.value)} autoComplete="off" maxLength={200} />
        </Field>
        {target.official || trust ? null : (
          <Field label={t.percent} hint={t.percentHint} error={errors.percent} required>
            <Input mono inputMode="decimal" value={percent} onChange={(event) => setPercent(event.target.value)} autoComplete="off" maxLength={8} />
          </Field>
        )}
        {/* Countries pass: optional, where the owner lives or is based, and a person's nationality (brief 13). */}
        <Field label={person ? t.residence : t.residenceCompany} optionalLabel={t.optional}>
          <Select name="residenceCountry" value={residence} options={[...countries]} placeholder={t.countryPlaceholder} onValueChange={setResidence} />
        </Field>
        {person ? (
          <Field label={t.nationality} optionalLabel={t.optional}>
            <Select name="nationalityCountry" value={nationality} options={[...countries]} placeholder={t.countryPlaceholder} onValueChange={setNationality} />
          </Field>
        ) : null}
        {person ? (
          <Field label={t.email} hint={t.emailHint} error={errors.email} optionalLabel={t.optional}>
            <Input type="email" inputMode="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="off" maxLength={254} />
          </Field>
        ) : null}
      </div>
      {error !== null ? <Problem>{error}</Problem> : null}
      <Button type="submit" variant="brand" size="lg" fullWidth loading={busy} loadingLabel={trust ? t.savingTrust : t.saving}>
        {trust ? t.saveTrust : t.save}
      </Button>
    </form>
  )
}
