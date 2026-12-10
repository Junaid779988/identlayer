import { IndexCard, PageHeader, StatusPill, type Status } from '@identlayer/ui'
import { CircleHelp } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import { notFound } from 'next/navigation'
import { CUSTODY_DOCUMENT_KINDS, GOLD_FORMS, SUPPLIER_CHECK_OUTCOMES, dubaiDate } from '@identlayer/core'
import { formatDate, formatNumber, plural } from '@/i18n/format'
import { getPageContext } from '@/server/context'
import { supplierFileForOfficer, type SupplierFileView } from '@/server/usecases'
import { OfficerForm } from '@/components/console/OfficerForm'
import { actorName, BackLink, countryName, Facts, RecordSpine, Section, SourceCite } from '@/components/console/parts'
import { AssessForm, dealerEvidenceTargets, DecisionForm, DecisionList, flagTextFor, MatchState, RiskPanel } from '@/components/dealer/officer'
import { dealerFormErrors, load, NotAvailable, supplierHref } from '@/components/dealer/parts'
import { FormDisclosure } from '@/components/workspace/parts'
import { assessAction, checkAction, decideAction, documentAction, originAction } from '@/app/dealer/officer/actions'
import { RecordSuspense } from '@/components/shell/RecordSuspense'
import { recordId } from '@/components/shell/record'

const OUTCOME: Record<(typeof SUPPLIER_CHECK_OUTCOMES)[number], Status> = { done: 'cleared', not_applicable: 'progress', could_not_complete: 'hold' }
const GROUPS = ['supplier_checks', 'enhanced_due_diligence', 'records'] as const

/**
 * One gold supplier's file: where the gold comes from, the chain of custody
 * documents, and each responsible sourcing check the regulatory map holds,
 * with the requirement it cites. Parts with no confirmed rule say so.
 */
export default async function DealerSupplierPage({ params }: { params: Promise<{ id: string }> }) {
  const page = await getPageContext('console')
  if (page === null) return null
  const { id } = await params
  const supplierId = recordId(id)
  const loaded = await load(() => supplierFileForOfficer(page.ctx, { supplierId }))
  if (loaded.kind === 'not_found') notFound()

  return (
    <RecordSuspense>
      {async () => {
        const t = await getTranslations('dealer')
        const k = await getTranslations('console')
        if (loaded.kind === 'not_configured') return <NotAvailable t={t} />
        const file: SupplierFileView = loaded.data
        const path = supplierHref(supplierId)
        const errors = dealerFormErrors(k)
        const today = dubaiDate(page.ctx.now)

        return (
          <div className="flex flex-col gap-12" data-testid="dealer-supplier">
            <div className="flex flex-col gap-4">
              <BackLink href="/dealer/officer/suppliers">{t('officer.supplier.back')}</BackLink>
              <PageHeader
                title={file.supplier.name}
                subtitle={`${t(`kind.${file.supplier.kind}`)}${file.supplier.country !== null ? `, ${countryName(file.supplier.country)}` : ''}`}
                action={<span className="text-label text-ink-2">{t('officer.suppliers.progress', { settled: formatNumber(file.progress.settled), total: formatNumber(file.progress.total) })}</span>}
              />
            </div>

            <div className="grid gap-12 lg:grid-cols-12 lg:gap-6">
              <div className="flex min-w-0 flex-col gap-12 lg:col-span-8">
                <Section id="origin" title={t('officer.supplier.originTitle')}>
                  <IndexCard tab={t('officer.supplier.originTitle')} sector="saffron" className="flex flex-col gap-4" data-testid="supplier-origin">
                    {file.origin === null ? (
                      <p className="text-body text-ink-2">{t('officer.supplier.originEmpty')}</p>
                    ) : (
                      <>
                        <Facts
                          items={[
                            [t('officer.supplier.goldForm'), t(`officer.goldForm.${file.origin.goldForm}`)],
                            [t('officer.supplier.originCountry'), file.origin.originCountry === null ? t('officer.supplier.notGiven') : countryName(file.origin.originCountry)],
                            [t('officer.supplier.description'), file.origin.description],
                          ]}
                        />
                        <p className="text-caption text-ink-2">{t('officer.supplier.recordedBy', { actor: actorName(k, file.origin.by), date: formatDate(file.origin.at) })}</p>
                      </>
                    )}
                    <SourceCite t={k} source={file.originSource} />
                    <SourceCite t={k} source={file.goldFormSource} />
                    {file.mayPrepare ? (
                      <FormDisclosure label={t('officer.supplier.originSubmit')} plain>
                        <OfficerForm
                          testId="record-origin"
                          action={originAction.bind(null, supplierId, path)}
                          fields={[
                            { kind: 'radio', name: 'goldForm', label: t('officer.supplier.goldForm'), defaultValue: 'large_scale_mined', options: GOLD_FORMS.map((value) => ({ value, label: t(`officer.goldForm.${value}`) })) },
                            { kind: 'text', name: 'originCountry', label: t('officer.supplier.originCountry'), hint: t('officer.suppliers.countryHint'), mono: true, maxLength: 2 },
                            { kind: 'textarea', name: 'description', label: t('officer.supplier.description'), required: t('officer.supplier.descriptionRequired'), maxLength: 2000 },
                          ]}
                          submit={t('officer.supplier.originSubmit')}
                          submitting={t('officer.supplier.originSubmitting')}
                          done={t('officer.supplier.originDone')}
                          errors={errors}
                        />
                      </FormDisclosure>
                    ) : null}
                  </IndexCard>
                </Section>

                <Section id="documents" title={t('officer.supplier.documentsTitle')}>
                  <SourceCite t={k} source={file.documentSource} />
                  {file.documents.length === 0 ? (
                    <p className="text-body text-ink-2">{t('officer.supplier.documentsEmpty')}</p>
                  ) : (
                    <ul className="flex flex-col gap-3" data-testid="supplier-documents">
                      {file.documents.map((document) => (
                        <li key={`${document.at}:${document.reference}`} className="flex flex-col gap-1 rounded-evidence border border-line bg-canvas p-4" data-testid="supplier-document">
                          <span className="text-body font-medium text-ink">{t(`officer.documentKind.${document.kind}`)}</span>
                          <span className="font-mono text-label text-ink">{document.reference}</span>
                          {document.note !== '' ? <span className="text-body text-ink-2">{document.note}</span> : null}
                          <span className="text-caption text-ink-2">
                            {document.issuedOn !== null ? `${t('officer.supplier.issuedOn')} ${formatDate(document.issuedOn)}. ` : ''}
                            {t('officer.supplier.recordedBy', { actor: actorName(k, document.by), date: formatDate(document.at) })}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                  {file.mayPrepare ? (
                    <FormDisclosure label={t('officer.supplier.documentSubmit')}>
                      <OfficerForm
                        testId="add-document"
                        action={documentAction.bind(null, supplierId, path)}
                        fields={[
                          { kind: 'select', name: 'kind', label: t('officer.supplier.documentKind'), placeholder: t('officer.supplier.documentKind'), required: t('officer.supplier.documentKind'), options: CUSTODY_DOCUMENT_KINDS.map((value) => ({ value, label: t(`officer.documentKind.${value}`) })) },
                          { kind: 'text', name: 'reference', label: t('officer.supplier.documentReference'), required: t('officer.supplier.documentReferenceRequired'), mono: true, maxLength: 120 },
                          { kind: 'date', name: 'issuedOn', label: t('officer.supplier.issuedOn'), max: today },
                          { kind: 'textarea', name: 'note', label: t('officer.supplier.note'), maxLength: 2000, rows: 2 },
                        ]}
                        submit={t('officer.supplier.documentSubmit')}
                        submitting={t('officer.supplier.documentSubmitting')}
                        done={t('officer.supplier.documentDone')}
                        errors={errors}
                      />
                    </FormDisclosure>
                  ) : null}
                </Section>

                <Section id="checks" title={t('officer.supplier.checksTitle')} description={t('officer.supplier.checksDescription')}>
                  <div className="flex flex-col gap-12">
                    {GROUPS.map((group) => {
                      const items = file.requirements.filter((item) => item.group === group)
                      if (items.length === 0) return null
                      return (
                        <div key={group} className="flex flex-col gap-4">
                          <h3 className="text-label text-ink">{t(`officer.supplier.group.${group}`)}</h3>
                          <ul className="flex flex-col gap-3" data-testid="supplier-requirements">
                            {items.map((item) => (
                              <li key={item.id} className="flex flex-col gap-3 rounded-evidence border border-line bg-canvas p-4" data-testid="supplier-requirement" data-requirement={item.id} data-source={item.source.kind === 'confirmed' ? item.source.requirementId : 'not-confirmed'}>
                                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
                                  <span className="min-w-0 text-body text-ink">{item.text}</span>
                                  {item.latest === null ? (
                                    <StatusPill status="progress" label={t('officer.supplier.checkNotRecorded')} size="sm" />
                                  ) : (
                                    <StatusPill status={OUTCOME[item.latest.outcome]} label={t(`officer.checkOutcome.${item.latest.outcome}`)} size="sm" />
                                  )}
                                </div>
                                <SourceCite t={k} source={item.source} />
                                {item.supporting.map((source, index) => (
                                  <SourceCite key={index} t={k} source={source} />
                                ))}
                                {item.latest !== null ? (
                                  <p className="text-label font-normal text-ink-2">
                                    {item.latest.note} {t('officer.supplier.recordedBy', { actor: actorName(k, item.latest.by), date: formatDate(item.latest.at) })}
                                    {item.entries > 1 ? ` ${t('officer.supplier.entries', plural(item.entries))}` : ''}
                                  </p>
                                ) : null}
                                {file.mayPrepare ? (
                                  <FormDisclosure label={t('officer.supplier.checkSubmit')} plain>
                                    <OfficerForm
                                      testId="record-check"
                                      action={checkAction.bind(null, supplierId, item.id, path)}
                                      fields={[
                                        { kind: 'radio', name: 'outcome', label: t('officer.supplier.checkOutcome'), defaultValue: 'done', options: SUPPLIER_CHECK_OUTCOMES.map((value) => ({ value, label: t(`officer.checkOutcome.${value}`) })) },
                                        { kind: 'textarea', name: 'note', label: t('officer.supplier.checkNote'), required: t('officer.supplier.checkNoteRequired'), maxLength: 4000, rows: 3 },
                                      ]}
                                      submit={t('officer.supplier.checkSubmit')}
                                      submitting={t('officer.supplier.checkSubmitting')}
                                      done={t('officer.supplier.checkDone')}
                                      errors={errors}
                                      buttonVariant="secondary"
                                    />
                                  </FormDisclosure>
                                ) : null}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )
                    })}
                  </div>
                </Section>

                <Section id="not-confirmed" title={t('officer.supplier.notConfirmedTitle')} description={t('officer.supplier.notConfirmedDescription')}>
                  <ul className="flex flex-col gap-2" data-testid="supplier-not-confirmed">
                    {file.notConfirmed.map((item) => (
                      <li key={item.id} className="flex items-start gap-2 text-body text-ink-2" data-source="not-confirmed">
                        <CircleHelp aria-hidden size={20} strokeWidth={1.75} className="mt-1 shrink-0" />
                        <span>
                          {t(`officer.supplier.notConfirmedItem.${item.id}`)}. {t('officer.supplier.notConfirmedQuestion', { number: String(item.openQuestion) })}
                        </span>
                      </li>
                    ))}
                  </ul>
                </Section>

                <Section id="screening" title={t('officer.supplier.matchesTitle')}>
                  {file.matches.length === 0 ? (
                    <p className="text-body text-ink-2">{t('officer.supplier.matchesEmpty')}</p>
                  ) : (
                    <ul className="flex flex-col gap-2" data-testid="supplier-matches">
                      {file.matches.map((match, index) => (
                        <li
                          key={`${match.partyId}:${match.listEntryReference}`}
                          /* One anchor per list entry: when the supplier and someone beneath it match the same entry, the first row holds it, so no two elements share an id. */
                          id={file.matches.findIndex((other) => other.listEntryReference === match.listEntryReference) === index ? `match-${encodeURIComponent(match.listEntryReference)}` : undefined}
                          className="scroll-mt-24 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-evidence border border-line bg-canvas p-4"
                          data-testid="supplier-match"
                        >
                          <span className="min-w-0 break-all font-mono text-label text-ink">{match.listEntryReference}</span>
                          <MatchState decided={match.decided} label={match.decided ? t('officer.customer.matchDecided') : t('officer.customer.matchOpen')} />
                        </li>
                      ))}
                    </ul>
                  )}
                </Section>

                <Section id="risk" title={t('officer.supplier.riskTitle')}>
                  <RiskPanel
                    t={t}
                    k={k}
                    risk={file.risk}
                    flagText={flagTextFor(file.riskOptions)}
                    targets={dealerEvidenceTargets({ partyId: supplierId, answersAnchor: 'origin', matchRefs: file.matches.map((match) => match.listEntryReference), spine: file.spine })}
                  />
                  {file.mayPrepare ? (
                    <FormDisclosure label={t('officer.risk.assessTitle')}>
                      <AssessForm t={t} options={file.riskOptions} action={assessAction.bind(null, supplierId, 'supplier', path)} errors={errors} customer={false} />
                    </FormDisclosure>
                  ) : null}
                </Section>

                <Section id="decisions" title={t('officer.supplier.decisionsTitle')}>
                  <DecisionList t={t} k={k} decisions={file.decisions} empty={t('officer.supplier.decisionsEmpty')} />
                  <DecisionForm t={t} may={file.mayDecide} action={decideAction.bind(null, 'party', supplierId, path)} errors={errors} title={t('officer.supplier.decideTitle')} />
                </Section>
              </div>
              <aside className="min-w-0 lg:col-span-4" data-testid="supplier-spine">
                <div className="flex flex-col gap-4 lg:sticky lg:top-8">
                  <RecordSpine t={k} events={file.spine} />
                </div>
              </aside>
            </div>
          </div>
        )
      }}
    </RecordSuspense>
  )
}
