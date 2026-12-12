import { getTranslations } from 'next-intl/server'
import { formatNumber } from '@/i18n/format'
import type { NewDealWords } from './NewDealForm'
import { countryChoices } from './countryFields'
import { formErrors } from './parts'

const METHODS = ['bank_transfer', 'mortgage', 'cheque', 'cash', 'virtual_asset', 'other'] as const

const EMIRATES = ['dubai', 'abu_dhabi', 'sharjah', 'ajman', 'umm_al_quwain', 'ras_al_khaimah', 'fujairah'] as const

/** Every word of the new deal wizard (brief 6.7, 7.6), for the workspace and the desk's client console, which show the same wizard. */
export async function newDealWords(): Promise<NewDealWords> {
  const t = await getTranslations('workspace')
  const c = await getTranslations('common')
  return {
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
    paymentTitle: t('dealNew.paymentTitle'),
    methods: t('dealNew.methods'),
    methodsHint: t('dealNew.methodsHint'),
    methodOptions: METHODS.map((value) => ({ value, label: t(`dealNew.method.${value}`) })),
    methodsNone: t('dealNew.methodsNone'),
    reviewTitle: t('dealNew.reviewTitle'),
    reviewDescription: t('dealNew.reviewDescription'),
    reviewNoParties: t('dealNew.reviewNoParties'),
    /* Whole phrases per step, in sentence case (brief 17), never "Change" plus the step's title-cased name. */
    change: { property: t('dealNew.change.property'), payment: t('dealNew.change.payment'), parties: t('dealNew.change.parties') },
    stepNames: { property: t('dealNew.steps.property'), payment: t('dealNew.steps.payment'), parties: t('dealNew.steps.parties'), review: t('dealNew.steps.review') },
    progress: t('dealNew.progress'),
    position: t.raw('dealNew.position') as string,
    stepDone: t('dealNew.stepDone'),
    next: t('dealNew.next'),
    back: t('dealNew.previous'),
    checking: t('dealNew.checking'),
    checkField: t('dealNew.checkField'),
    nameRefused: t('dealNew.nameRefused'),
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
    country: { residence: c('country.residence'), residenceHint: c('country.residenceHint'), nationality: c('country.nationality'), nationalityHint: c('country.nationalityHint'), placeholder: c('country.placeholder') },
    countries: countryChoices(),
    errors: formErrors(t),
  }
}
