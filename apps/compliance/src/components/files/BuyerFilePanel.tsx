import { ICON_SIZE, IndexCard, Link } from '@identlayer/ui'
import { Download, FileClock, UserCheck, UserX } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import { OfficerForm, type FormErrorWords } from '@/components/console/OfficerForm'
import { formatDate, formatDateTime, plural } from '@/i18n/format'
import type { ConsoleScope } from '@/components/console/scope'
import { buyerFilesForParty, SHARE_REFUSAL_REASONS } from '@/server/usecases'
import { FileSection, Hash, IntactTag, RefusedTag } from './parts'

/**
 * The buyer file on the console party page: issue it, share it with a
 * developer once the buyer has agreed, withdraw the sharing, and read the
 * access log. Self-contained: give it the console scope (the page's context,
 * its base path and its actions) and the party id.
 *
 *   <BuyerFilePanel scope={scope} partyId={party.id} />
 *
 * It renders nothing for a reader who may not see officer material, so it is
 * safe to place on any console page.
 */
/** The newest reads shown on the panel; the rest stay in the record. */
const ACCESS_ROWS = 10

export async function BuyerFilePanel({ scope, partyId }: { scope: ConsoleScope; partyId: string }) {
  const view = await buyerFilesForParty(scope.ctx, { partyId }).catch(() => null)
  if (view === null) return null
  const t = await getTranslations('files')
  const errors: FormErrorWords = {
    invalid_input: t('panel.errors.invalid_input'),
    not_permitted: t('panel.errors.not_permitted'),
    not_found: t('panel.errors.not_found'),
    blocked: t('panel.errors.blocked'),
    conflict: t('panel.errors.conflict'),
    not_configured: t('panel.errors.not_configured'),
    error: t('panel.errors.error'),
  }
  /* Each share refusal in its own words (shares leftovers pass; SHARE_REFUSAL_REASONS in usecases/buyerFiles.ts). */
  const shareRefusals = Object.fromEntries(SHARE_REFUSAL_REASONS.map((reason) => [reason, t(`panel.refused.${reason}`)]))
  const latest = view.versions[0]

  return (
    <FileSection id="buyer-file" title={t('panel.title')} description={t('panel.description')}>
      <div className="flex flex-col gap-6" data-testid="buyer-file-panel">
        {!view.isBuyer ? <p className="max-w-reading text-body text-ink-2">{t('panel.notBuyer')}</p> : null}
        {view.isBuyer && !view.cleared ? (
          <p className="flex max-w-reading items-start gap-2 text-body text-ink-2" data-testid="buyer-file-not-cleared">
            <FileClock aria-hidden size={20} strokeWidth={1.75} className="mt-1 shrink-0" />
            {t('panel.notCleared')}
          </p>
        ) : null}
        {view.isBuyer && !view.canAct ? <p className="max-w-reading text-body text-ink-2">{t('panel.readOnly')}</p> : null}

        {view.isBuyer && view.cleared && view.canAct && view.dealId !== null ? (
          <OfficerForm
            action={scope.actions.issueBuyerFile.bind(null, view.dealId, view.partyId)}
            fields={[]}
            card={{ title: t('panel.issueTitle'), description: t('panel.issueBody') }}
            submit={latest === undefined ? t('panel.issue') : t('panel.issueAgain')}
            submitting={t('panel.issuing')}
            done={t('panel.issued')}
            errors={errors}
            testId="issue-buyer-file"
          />
        ) : null}

        {view.isBuyer ? (
          <p className="flex max-w-reading items-start gap-2 text-body text-ink-2" data-testid="share-consent">
            {view.consentAt !== null ? (
              <UserCheck aria-hidden size={20} strokeWidth={1.75} className="mt-1 shrink-0 text-cleared-700" />
            ) : (
              <UserX aria-hidden size={20} strokeWidth={1.75} className="mt-1 shrink-0 text-ink-3" />
            )}
            {view.consentAt !== null ? t('panel.consentGiven', { date: formatDate(view.consentAt) }) : t('panel.consentMissing')}
          </p>
        ) : null}

        {view.isBuyer && view.versions.length === 0 ? <p className="text-body text-ink-2">{t('panel.empty')}</p> : null}

        {view.versions.length > 0 ? (
          <ul className="flex flex-col gap-6" data-testid="buyer-file-versions">
            {view.versions.map((version, index) => {
              /*
               * A developer this version was ever shared with is not offered:
               * one share per file and developer for good (question 352), so a
               * developer whose sharing was withdrawn cannot have this version
               * again, and the form says why rather than offer a refusal
               * (shares leftovers pass, 11 December 2026).
               */
              const sharedWith = new Set(version.shares.map((share) => share.developerId))
              const withdrawnOnly = new Set(version.shares.filter((share) => share.withdrawnAt !== null).map((share) => share.developerId))
              for (const share of version.shares) if (share.withdrawnAt === null) withdrawnOnly.delete(share.developerId)
              const notOffered = view.developers.filter((developer) => withdrawnOnly.has(developer.id)).length
              const open = view.developers.filter((developer) => !sharedWith.has(developer.id))
              return (
                <li key={version.fileId} data-file-number={version.fileNumber}>
                  <IndexCard tab={t('panel.tab')} sector="lagoon" className="flex flex-col gap-6">
                    <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between md:gap-6">
                      <div className="flex min-w-0 flex-col gap-1">
                        <p className="text-label font-normal text-ink-2">{t('panel.fileNumber')}</p>
                        <p className="font-mono text-card text-ink" data-testid="file-number">
                          {version.fileNumber}
                        </p>
                        <p className="text-label font-normal text-ink-2">{t('panel.issuedOn', { date: formatDateTime(version.issuedAt) })}</p>
                      </div>
                      <div className="flex shrink-0 flex-wrap items-center gap-3">
                        {version.intact ? (
                          <IntactTag>{t('panel.intact')}</IntactTag>
                        ) : (
<RefusedTag>{t('panel.broken')}</RefusedTag>
                        )}
                        {version.hasPdf && version.intact ? (
                          <Link href={scope.surface === 'desk' ? `${scope.base}/files/${encodeURIComponent(version.fileId)}/pdf` : `/app/files/${encodeURIComponent(version.fileId)}/pdf`} download={`${version.fileNumber}.pdf`} className="text-label" data-testid="officer-download">
                            <span className="inline-flex items-center gap-1">
                              <Download aria-hidden size={ICON_SIZE.inline} strokeWidth={1.75} />
                              {t('panel.download')}
                            </span>
                          </Link>
                        ) : null}
                      </div>
                    </div>
                    <Hash value={version.rootHash} small />

                    <div className="flex flex-col gap-3">
                      <h3 className="text-label text-ink">{t('panel.sharesTitle')}</h3>
                      {version.shares.length === 0 ? (
                        <p className="text-body text-ink-2">{t('panel.sharesEmpty')}</p>
                      ) : (
                        <ul className="flex flex-col" data-testid="file-shares">
                          {version.shares.map((share) => (
                            <li key={share.shareId} className="flex flex-col gap-3 border-t border-line py-4 last:border-b md:flex-row md:items-center md:justify-between" data-withdrawn={share.withdrawnAt !== null}>
                              <div className="flex min-w-0 flex-col gap-1">
                                <span className="text-body text-ink">{share.developer}</span>
                                <span className="text-label font-normal text-ink-2">
                                  {share.withdrawnAt === null ? t('panel.shareActive', { date: formatDateTime(share.sharedAt) }) : t('panel.shareWithdrawn', { date: formatDateTime(share.withdrawnAt) })}
                                </span>
                              </div>
                              {share.withdrawnAt === null && view.canAct ? (
                                <OfficerForm
                                  action={scope.actions.withdrawShare.bind(null, share.shareId, view.partyId)}
                                  fields={[]}
                                  submit={t('panel.withdraw')}
                                  submitting={t('panel.withdrawing')}
                                  done={t('panel.withdrawn')}
                                  errors={errors}
                                  buttonVariant="secondary"
                                  testId="withdraw-share"
                                />
                              ) : null}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    {index === 0 && version.intact && view.canAct && view.cleared && view.consentAt !== null ? (
                      view.developers.length === 0 ? (
                        <p className="text-body text-ink-2">{t('panel.noDevelopers')}</p>
                      ) : (
                        <div className="flex flex-col gap-3">
                          {open.length > 0 ? (
                            <OfficerForm
                              action={scope.actions.shareBuyerFile.bind(null, version.fileId, view.partyId)}
                              fields={[
                                {
                                  kind: 'select',
                                  name: 'developer',
                                  label: t('panel.developer'),
                                  placeholder: t('panel.developerPlaceholder'),
                                  required: t('panel.developerRequired'),
                                  options: open.map((developer) => ({ value: developer.id, label: developer.name })),
                                },
                              ]}
                              submit={t('panel.share')}
                              submitting={t('panel.sharing')}
                              done={t('panel.shared')}
                              errors={errors}
                              reasons={shareRefusals}
                              testId="share-buyer-file"
                            />
                          ) : notOffered === 0 ? (
                            <p className="text-body text-ink-2" data-testid="share-all-shared">{t('panel.allShared')}</p>
                          ) : null}
                          {notOffered > 0 ? (
                            <p className="max-w-reading text-label font-normal text-ink-2" data-testid="share-withdrawn-not-offered">
                              {t('panel.withdrawnNotOffered', plural(notOffered))}
                            </p>
                          ) : null}
                        </div>
                      )
                    ) : null}

                    <div className="flex flex-col gap-3">
                      <div className="flex flex-col gap-1">
                        <h3 className="text-label text-ink">{t('panel.accessTitle')}</h3>
                        <p className="max-w-reading text-label font-normal text-ink-2">{t('panel.accessBody')}</p>
                      </div>
                      {version.access.length === 0 ? (
                        <p className="text-body text-ink-2">{t('panel.accessEmpty')}</p>
                      ) : (
                        <ul className="flex flex-col" data-testid="access-log">
                          {version.access.slice(0, ACCESS_ROWS).map((row, rowIndex) => (
                            <li key={`${row.at}-${rowIndex}`} className="flex flex-col gap-1 border-t border-line py-3 last:border-b sm:flex-row sm:items-center sm:justify-between sm:gap-6">
                              <span className="text-body text-ink">{t('panel.accessRow', { name: row.viewer ?? t('panel.unknownViewer'), organisation: row.organisation })}</span>
                              <span className="shrink-0 text-label font-normal text-ink-2">{formatDateTime(row.at)}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                      {version.access.length > ACCESS_ROWS ? (
                        <p className="text-label font-normal text-ink-2" data-testid="access-earlier">
                          {t('panel.accessEarlier', plural(version.access.length - ACCESS_ROWS))}
                        </p>
                      ) : null}
                    </div>
                  </IndexCard>
                </li>
              )
            })}
          </ul>
        ) : null}
      </div>
    </FileSection>
  )
}
