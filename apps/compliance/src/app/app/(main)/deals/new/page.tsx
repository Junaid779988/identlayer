import { PageHeader } from '@identlayer/ui'
import { getTranslations } from 'next-intl/server'
import { formatNumber } from '@/i18n/format'
import { getPageContext } from '@/server/context'
import { organisationSettings } from '@/server/usecases'
import { NewDealForm, type NewDealWords } from '@/components/workspace/NewDealForm'
import { BackLink, formErrors, ReadOnlyNote } from '@/components/workspace/parts'
import { createDealAction } from '../actions'

const EMIRATES = ['dubai', 'abu_dhabi', 'sharjah', 'ajman', 'umm_al_quwain', 'ras_al_khaimah', 'fujairah'] as const

export default async function NewDealPage() {
  const page = await getPageContext('workspace')
  if (page === null) return null
  /* Read through a use-case so the page is gated like every other, and so a viewer gets the note, not the form. */
  await organisationSettings(page.ctx)
  const t = await getTranslations('workspace')
  const c = await getTranslations('common')
  const canWrite = page.user.role !== 'viewer'
  const words: NewDealWords = {
    propertyTitle: t('dealNew.propertyTitle'),
    type: t('dealNew.type'),
    types: [
      { value: 'sale', label: t('dealNew.typeSale'), hint: t('dealNew.typeSaleHint') },
      { value: 'purchase', label: t('dealNew.typePurchase'), hint: t('dealNew.typePurchaseHint') },
    ],
    emirate: t('dealNew.emirate'),
    emiratePlaceholder: t('dealNew.emiratePlaceholder'),
    emirates: EMIRATES.map((id) => ({ value: t(`emirates.${id}`), label: t(`emirates.${id}`) })),
    community: t('dealNew.community'),
    communityHint: t('dealNew.communityHint'),
    unit: t('dealNew.unit'),
    unitHint: t('dealNew.unitHint'),
    reference: t('dealNew.reference'),
    referenceHint: t('dealNew.referenceHint'),
    tenure: t('dealNew.tenure'),
    tenures: [
      { value: 'freehold', label: t('dealNew.tenureFreehold') },
      { value: 'leasehold', label: t('dealNew.tenureLeasehold') },
      { value: 'unknown', label: t('dealNew.tenureUnknown') },
    ],
    price: t('dealNew.price'),
    priceHint: t('dealNew.priceHint'),
    optional: t('dealNew.optional'),
    partiesTitle: t('dealNew.partiesTitle'),
    partiesDescription: t('dealNew.partiesDescription'),
    addParty: t('dealNew.addParty'),
    removeParty: t('dealNew.removeParty'),
    partyLegend: Array.from({ length: 8 }, (_, index) => t('dealNew.partyLegend', { n: formatNumber(index + 1) })),
    side: t('dealNew.side'),
    sides: [
      { value: 'buyer', label: c('side.buyer') },
      { value: 'seller', label: c('side.seller') },
    ],
    partyKind: t('dealNew.partyKind'),
    kinds: [
      { value: 'individual', label: t('kind.individual') },
      { value: 'company', label: t('kind.company') },
      { value: 'legal_arrangement', label: t('kind.legal_arrangement') },
    ],
    partyName: t('dealNew.partyName'),
    partyNameHint: t('dealNew.partyNameHint'),
    submit: t('dealNew.submit'),
    submitting: t('dealNew.submitting'),
    done: t('dealNew.done'),
    required: { emirate: t('dealNew.required.emirate'), community: t('dealNew.required.community'), unit: t('dealNew.required.unit') },
    invalidPrice: t('dealNew.invalidPrice'),
    errors: formErrors(t),
  }

  return (
    <div className="flex flex-col gap-12">
      <div className="flex flex-col gap-4">
        <BackLink href="/app/deals">{t('dealNew.back')}</BackLink>
        <PageHeader title={t('dealNew.title')} subtitle={t('dealNew.subtitle')} />
      </div>
      {canWrite ? <NewDealForm words={words} action={createDealAction} dealHrefBase="/app/deals" /> : <ReadOnlyNote>{t('deal.readOnly')}</ReadOnlyNote>}
    </div>
  )
}
