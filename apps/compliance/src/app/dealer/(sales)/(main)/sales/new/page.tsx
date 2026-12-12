import { countryChoices } from '@/components/workspace/countryFields'
import { dubaiDate } from '@identlayer/core'
import { PageHeader } from '@identlayer/ui'
import { getTranslations } from 'next-intl/server'
import { getPageContext } from '@/server/context'
import { DEALER_PAYMENT_METHODS, dealerSalesHome } from '@/server/usecases'
import { load, NotAvailable } from '@/components/dealer/parts'
import { RecordSaleForm, type RecordSaleWords } from '@/components/dealer/RecordSaleForm'
import { BackLink, formErrors, ReadOnlyNote } from '@/components/workspace/parts'
import { recordSaleAction } from '@/app/dealer/(sales)/actions'

export default async function RecordSalePage() {
  const page = await getPageContext('workspace')
  if (page === null) return null
  const t = await getTranslations('dealer')
  const w = await getTranslations('workspace')
  const loaded = await load(() => dealerSalesHome(page.ctx))
  if (loaded.kind !== 'ok') return <NotAvailable t={t} />
  const home = loaded.data
  const n = (key: Parameters<typeof t>[0]) => t(key)
  const words: RecordSaleWords = {
    customerTitle: n('sales.new.customerTitle'),
    who: n('sales.new.who'),
    whoNew: n('sales.new.whoNew'),
    whoReturning: n('sales.new.whoReturning'),
    customer: n('sales.new.customer'),
    customerPlaceholder: n('sales.new.customerPlaceholder'),
    customerRequired: n('sales.new.customerRequired'),
    kind: n('sales.new.kind'),
    kinds: (['individual', 'company'] as const).map((value) => ({ value, label: t(`kind.${value}`) })),
    name: n('sales.new.name'),
    nameHint: n('sales.new.nameHint'),
    nameRequired: n('sales.new.nameRequired'),
    country: n('sales.new.country'),
    countryHint: n('sales.new.countryHint'),
    countryInvalid: n('sales.new.countryInvalid'),
    countryPlaceholder: n('sales.new.countryPlaceholder'),
    nationality: n('sales.new.nationality'),
    nationalityHint: n('sales.new.nationalityHint'),
    countries: countryChoices(),
    saleTitle: n('sales.new.saleTitle'),
    goods: n('sales.new.goods'),
    goodsHint: n('sales.new.goodsHint'),
    goodsRequired: n('sales.new.goodsRequired'),
    reference: n('sales.new.reference'),
    optional: n('sales.new.optional'),
    amount: n('sales.new.amount'),
    amountHint: n('sales.new.amountHint'),
    amountRequired: n('sales.new.amountRequired'),
    amountInvalid: n('sales.new.amountInvalid'),
    method: n('sales.new.method'),
    methods: DEALER_PAYMENT_METHODS.map((value) => ({ value, label: t(`method.${value}`) })),
    paidOn: n('sales.new.paidOn'),
    thirdParty: n('sales.new.thirdParty'),
    submit: n('sales.new.submit'),
    submitting: n('sales.new.submitting'),
    done: n('sales.new.done'),
    errors: formErrors(w),
  }
  return (
    <div className="flex flex-col gap-16">
      <div className="flex flex-col gap-4">
        <BackLink href="/dealer">{t('sales.new.back')}</BackLink>
        <PageHeader title={t('sales.new.title')} subtitle={t('sales.new.subtitle')} />
      </div>
      {home.canWrite ? (
        <RecordSaleForm words={words} customers={home.customers.map((item) => ({ value: item.customerId, label: item.displayName }))} action={recordSaleAction} today={dubaiDate(page.ctx.now)} />
      ) : (
        <ReadOnlyNote>{t('sales.new.readOnly')}</ReadOnlyNote>
      )}
    </div>
  )
}
