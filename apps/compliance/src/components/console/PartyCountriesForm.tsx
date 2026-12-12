import { getTranslations } from 'next-intl/server'
import { OfficerForm, type FormValues } from '@/components/console/OfficerForm'
import { formErrors } from '@/components/console/parts'
import { countryFormFields } from '@/components/workspace/countryFields'
import { FormDisclosure } from '@/components/workspace/parts'
import type { ActionResult } from '@/server/action-result'

/**
 * "Set or correct countries" for an officer or deputy (countries pass, 11
 * December 2026), on every officer's party screen: the console and the desk's
 * client console, the dealer's customer and the provider's client. The
 * country of residence for every kind, the nationality for a person. A field
 * left on its placeholder keeps what is recorded; "Not known" clears it. The
 * action calls recordPartyCountry, which writes the change and its event
 * together and marks a rating already made as needing a new assessment.
 */
export async function PartyCountriesForm({ kind, action }: { kind: 'individual' | 'company' | 'legal_arrangement'; action: (values: FormValues) => Promise<ActionResult<unknown>> }) {
  const t = await getTranslations('console')
  const c = await getTranslations('common')
  return (
    <FormDisclosure label={t('party.countries.open')} description={t('party.countries.body')} testId="party-countries" plain>
      <OfficerForm
        testId="party-countries-form"
        action={action}
        submit={t('party.countries.submit')}
        submitting={t('party.countries.submitting')}
        done={t('party.countries.done')}
        errors={{ ...formErrors(t), conflict: t('party.countries.moved') }}
        fields={countryFormFields((key) => c(`country.${key}`), { fixedKind: kind, clearable: true })}
      />
    </FormDisclosure>
  )
}
