'use client'

import { Button, Field, ICON_SIZE, Select } from '@identlayer/ui'
import { Check } from 'lucide-react'
import { useState } from 'react'
import type { LinkFlowView } from '@/server/usecases'
import type { LinkCopy } from './copy'

export type CountryChoice = { value: string; label: string }

/**
 * Where the holder lives, and a person's nationality, set or corrected from
 * the identity step (countries pass, 11 December 2026). A company or trust
 * gives where it is based. The holder is told only that it is saved.
 */
export function CountriesForm({
  view,
  copy,
  countries,
  busy,
  saved,
  onSave,
}: {
  view: LinkFlowView
  copy: LinkCopy
  countries: readonly CountryChoice[]
  busy: boolean
  saved: boolean
  onSave: (input: { residenceCountry: string | null; nationalityCountry?: string | null }) => void
}) {
  const t = copy.identity.countries
  const person = view.party.kind === 'individual'
  const trust = view.party.kind === 'legal_arrangement'
  const [residence, setResidence] = useState(view.party.residenceCountry ?? '')
  const [nationality, setNationality] = useState(view.party.nationalityCountry ?? '')
  const [problem, setProblem] = useState<string | null>(null)
  const options = [...countries]
  return (
    <form
      className="flex flex-col gap-4 rounded-evidence border border-line bg-canvas p-4"
      noValidate
      data-testid="link-countries"
      onSubmit={(event) => {
        event.preventDefault()
        if (residence === '' && (!person || nationality === '')) {
          setProblem(t.choose)
          return
        }
        setProblem(null)
        onSave({ residenceCountry: residence === '' ? null : residence, ...(person ? { nationalityCountry: nationality === '' ? null : nationality } : {}) })
      }}
    >
      <p className="text-label text-ink">{trust ? t.titleTrust : person ? t.title : t.titleCompany}</p>
      <Field label={trust ? t.residenceTrust : person ? t.residence : t.residenceCompany} error={problem ?? undefined}>
        <Select name="residenceCountry" value={residence} options={options} placeholder={t.placeholder} onValueChange={setResidence} />
      </Field>
      {person ? (
        <Field label={t.nationality}>
          <Select name="nationalityCountry" value={nationality} options={options} placeholder={t.placeholder} onValueChange={setNationality} />
        </Field>
      ) : null}
      <div className="flex items-center gap-4">
        <Button type="submit" variant="secondary" loading={busy} loadingLabel={t.saving}>
          {t.save}
        </Button>
        {saved ? (
          <span className="flex items-center gap-1 text-label text-ink-2" role="status" data-testid="link-countries-saved">
            <Check aria-hidden size={ICON_SIZE.inline} strokeWidth={1.75} />
            {t.saved}
          </span>
        ) : null}
      </div>
    </form>
  )
}
