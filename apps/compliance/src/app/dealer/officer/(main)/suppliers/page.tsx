import { EmptyState, FilesIllustration, PageHeader, RowCard, StatusPill, type Status } from '@identlayer/ui'
import { getTranslations } from 'next-intl/server'
import NextLink from 'next/link'
import { formatNumber, plural } from '@/i18n/format'
import { getPageContext } from '@/server/context'
import { suppliersForOfficer } from '@/server/usecases'
import { OfficerForm } from '@/components/console/OfficerForm'
import { countryName, Section } from '@/components/console/parts'
import { dealerFormErrors, load, NotAvailable, supplierHref } from '@/components/dealer/parts'
import { FormDisclosure } from '@/components/workspace/parts'
import { openSupplierAction } from '@/app/dealer/officer/actions'

export default async function DealerSuppliersPage() {
  const page = await getPageContext('console')
  if (page === null) return null
  const t = await getTranslations('dealer')
  const k = await getTranslations('console')
  const loaded = await load(() => suppliersForOfficer(page.ctx))
  if (loaded.kind !== 'ok') return <NotAvailable t={t} />
  const { suppliers, mayPrepare } = loaded.data
  const status = (item: (typeof suppliers)[number]): Extract<Status, 'cleared' | 'hold' | 'progress'> => (item.couldNotComplete > 0 ? 'hold' : item.open === 0 ? 'cleared' : 'progress')

  return (
    <div className="flex flex-col gap-12" data-testid="dealer-suppliers">
      <PageHeader title={t('officer.suppliers.title')} subtitle={t('officer.suppliers.subtitle')} />
      <p className="max-w-reading text-label font-normal text-ink-2">{t('officer.suppliers.notConfirmedNote')}</p>
      {suppliers.length === 0 ? (
        <EmptyState illustration={<FilesIllustration sector="saffron" />} message={t('officer.suppliers.empty')} />
      ) : (
        <ul className="flex flex-col gap-3" data-testid="supplier-list">
          {suppliers.map((item) => (
            <li key={item.supplierId}>
              <RowCard asChild status={status(item)} statusLabel={t(`officer.suppliers.state.${status(item)}`)}>
                <NextLink href={supplierHref(item.supplierId)} className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
                  <span className="flex min-w-0 flex-col gap-1">
                    <span className="text-body font-medium text-ink">{item.name}</span>
                    <span className="text-label font-normal text-ink-2">
                      {t(`kind.${item.kind}`)}
                      {item.country !== null ? `, ${countryName(item.country)}` : ''}
                    </span>
                  </span>
                  {/* Status is an icon and words, never the dot alone. */}
                  <span className="flex flex-col items-start gap-2 sm:items-end">
                    <StatusPill size="sm" status={status(item)} label={t(`officer.suppliers.state.${status(item)}`)} />
                    <span className="text-label font-normal text-ink-2">{t('officer.suppliers.progress', { settled: formatNumber(item.settled), total: formatNumber(item.total) })}</span>
                    {item.couldNotComplete > 0 ? <span className="text-label font-normal text-ink-2">{t('officer.suppliers.couldNotComplete', plural(item.couldNotComplete))}</span> : null}
                  </span>
                </NextLink>
              </RowCard>
            </li>
          ))}
        </ul>
      )}
      {mayPrepare ? (
        <Section id="open" title={t('officer.suppliers.openTitle')}>
          <FormDisclosure label={t('officer.suppliers.open')}>
            <OfficerForm
              testId="open-supplier"
              action={openSupplierAction}
              fields={[
                { kind: 'radio', name: 'kind', label: t('officer.suppliers.kind'), defaultValue: 'company', options: (['company', 'individual'] as const).map((value) => ({ value, label: t(`kind.${value}`) })) },
                { kind: 'text', name: 'displayName', label: t('officer.suppliers.name'), required: t('officer.suppliers.nameRequired'), maxLength: 200 },
                { kind: 'text', name: 'country', label: t('officer.suppliers.country'), hint: t('officer.suppliers.countryHint'), mono: true, maxLength: 2 },
              ]}
              submit={t('officer.suppliers.open')}
              submitting={t('officer.suppliers.openSubmitting')}
              done={t('officer.suppliers.openDone')}
              errors={dealerFormErrors(k)}
            />
          </FormDisclosure>
        </Section>
      ) : null}
    </div>
  )
}
