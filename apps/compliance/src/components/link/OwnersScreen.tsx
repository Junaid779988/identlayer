'use client'

import { Button, Input, RowCard, StatusPill, type Status } from '@identlayer/ui'
import { Check, Copy, Plus } from 'lucide-react'
import { useState } from 'react'
import { formatNumber } from '@/i18n/format'
import type { LinkFlowView, OwnerProgress } from '@/server/usecases'
import { fill, type LinkCopy } from './copy'
import { Notice, Reason, ScreenTitle } from './parts'

export interface IssuedOwnerLink {
  url: string
  emailed: boolean
}

const PROGRESS_STATUS: Record<OwnerProgress, Status> = { waiting: 'progress', started: 'progress', sent: 'cleared' }

/** An owner's own link, shown once after they are added, with a button to copy it. */
function OwnerLinkBox({ name, link, t }: { name: string; link: IssuedOwnerLink; t: LinkCopy['owners']['link'] }) {
  const [copied, setCopied] = useState<'no' | 'yes' | 'failed'>('no')
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link.url)
      setCopied('yes')
    } catch {
      setCopied('failed')
    }
  }
  return (
    <div className="mt-3 flex flex-col gap-3 rounded-evidence bg-mist p-4" data-testid="owner-link">
      <div className="flex flex-col gap-1">
        <p className="text-label text-ink">{fill(t.title, { name })}</p>
        <p className="text-label font-normal text-ink-2">
          {fill(t.body, { name })} {link.emailed ? t.emailed : null}
        </p>
      </div>
      <Input readOnly mono value={link.url} aria-label={fill(t.title, { name })} onFocus={(event) => event.currentTarget.select()} data-testid="owner-link-url" />
      <Button
        variant="secondary"
        size="lg"
        fullWidth
        icon={copied === 'yes' ? <Check aria-hidden size={20} strokeWidth={1.75} /> : <Copy aria-hidden size={20} strokeWidth={1.75} />}
        onClick={() => void copy()}
      >
        {copied === 'yes' ? t.copied : t.copy}
      </Button>
      {copied === 'failed' ? (
        <p role="status" className="text-label font-normal text-ink-2">
          {t.copyFailed}
        </p>
      ) : null}
    </div>
  )
}

export type OwnerTarget = { parentPartyId: string; parentName: string; official: boolean; trust: boolean }

/**
 * Who owns the company, one company at a time, down to people. The list is
 * what has been recorded. What is still missing is said in plain words above
 * the button, so the person always knows the next thing to add.
 *
 * A trust (trusts pass) lists the people behind it by role (trustee,
 * settlor, beneficiary, protector), with no share, from the roles its pack
 * requires; its beneficiaries may be described as a group instead.
 */
export function OwnersScreen({
  view,
  copy,
  issued,
  onAdd,
  onGroup,
  onContinue,
}: {
  view: LinkFlowView
  copy: LinkCopy
  /** Links created on this visit, by owner. They cannot be read back later. */
  issued: Record<string, IssuedOwnerLink>
  onAdd: (target: OwnerTarget) => void
  /** Describe a trust's beneficiaries as a group. */
  onGroup: (target: { partyId: string; name: string }) => void
  onContinue: () => void
}) {
  const t = copy.owners
  const owners = view.owners
  if (owners === null) return null
  const percent = formatNumber(owners.thresholdPercent)
  const organisation = view.organisation.name
  const customer = owners.entities.find((entity) => entity.isCustomer)
  const officialNamed = customer?.owners.some((owner) => owner.basis === 'managing_official') ?? false
  const nothingYet = owners.entities.every((entity) => entity.owners.length === 0)
  /* Offered while nothing is listed, or once the engine says nobody listed reaches the threshold. Never beside someone who does. */
  const offerOfficial = nothingYet || owners.needs.some((need) => need.kind === 'managing_official_missing')
  const trust = view.party.kind === 'legal_arrangement'
  const needText = (need: (typeof owners.needs)[number]) =>
    fill(need.kind === 'role_missing' ? t.needs.role_missing[need.role ?? 'trustee'] : t.needs[need.kind], {
      company: need.entityName,
      percent,
      organisation,
      unlisted: formatNumber(need.unlistedPercent ?? 0),
    })
  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-3">
        <ScreenTitle>{fill(trust ? t.titleTrust : t.title, { company: view.party.displayName })}</ScreenTitle>
        <p className="text-body text-ink">{fill(trust ? t.introTrust : t.intro, { company: view.party.displayName, percent })}</p>
      </div>
      {nothingYet ? <Reason>{fill(trust ? t.whyTrust : t.why, { organisation: view.organisation.name })}</Reason> : null}

      {owners.entities.map((entity) => {
        const isTrust = entity.kind === 'legal_arrangement'
        const named = entity.owners.length > 0 || entity.beneficiaryClass !== null
        /* Offered while the trust has no beneficiary named and no group described. */
        const offerGroup = isTrust && owners.arrangement !== null && entity.beneficiaryClass === null && !entity.owners.some((owner) => owner.arrangementRole === 'beneficiary')
        return (
        <section key={entity.partyId} className="flex flex-col gap-3" data-testid="owner-entity" data-entity={entity.displayName} data-kind={entity.kind}>
          {owners.entities.length > 1 || named ? (
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="min-w-0 text-card text-ink">{fill(isTrust ? t.peopleOf : t.ownersOf, { company: entity.displayName })}</h2>
              {entity.listedPercent > 0 ? <span className="shrink-0 text-caption text-ink-2 tabular-nums">{fill(t.listed, { percent: formatNumber(entity.listedPercent) })}</span> : null}
            </div>
          ) : null}
          {!named ? (
            <p className="text-body text-ink-2">{isTrust ? t.emptyTrust : entity.isCustomer ? t.empty : fill(t.needs.owners_missing, { company: entity.displayName })}</p>
          ) : (
            <ul className="flex flex-col gap-6">
              {entity.owners.map((owner) => {
                const link = issued[owner.partyId]
                return (
                  <li key={`${entity.partyId}-${owner.partyId}`} data-testid="owner-row">
                    <RowCard status={owner.progress === 'sent' ? 'cleared' : 'progress'}>
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex min-w-0 flex-col gap-1">
                          <span className="text-label text-ink">{owner.displayName}</span>
                          <span className="text-label font-normal text-ink-2">
                            {owner.arrangementRole !== null ? `${t.roles[owner.arrangementRole]}, ` : ''}
                            {owner.basis === 'managing_official' ? t.official : owner.kind === 'individual' ? t.person : t.company}
                            {owner.ownershipPercent !== null ? `, ${fill(t.share, { percent: formatNumber(owner.ownershipPercent) })}` : ''}
                          </span>
                        </div>
                        {owner.progress !== null ? <StatusPill status={PROGRESS_STATUS[owner.progress]} label={t.progress[owner.progress]} size="sm" className="shrink-0" /> : null}
                      </div>
                      {link !== undefined ? <OwnerLinkBox name={owner.displayName} link={link} t={t.link} /> : null}
                    </RowCard>
                  </li>
                )
              })}
              {entity.beneficiaryClass !== null ? (
                <li data-testid="owner-group">
                  <RowCard status="cleared">
                    <div className="flex min-w-0 flex-col gap-1">
                      <span className="text-label text-ink">{t.group.listed}</span>
                      <span className="text-label font-normal text-ink-2">{entity.beneficiaryClass}</span>
                    </div>
                  </RowCard>
                </li>
              ) : null}
            </ul>
          )}
          <Button
            variant="secondary"
            size="lg"
            fullWidth
            icon={<Plus aria-hidden size={20} strokeWidth={1.75} />}
            onClick={() => onAdd({ parentPartyId: entity.partyId, parentName: entity.displayName, official: false, trust: isTrust })}
          >
            {isTrust ? (entity.isCustomer ? t.addTrust : fill(t.addForTrust, { company: entity.displayName })) : entity.isCustomer ? t.add : fill(t.addFor, { company: entity.displayName })}
          </Button>
          {offerGroup ? (
            <div className="flex flex-col items-start gap-1">
              <Button variant="quiet" size="lg" onClick={() => onGroup({ partyId: entity.partyId, name: entity.displayName })}>
                {t.group.add}
              </Button>
              <p className="ps-4 text-label font-normal text-ink-2">{t.group.addHint}</p>
            </div>
          ) : null}
        </section>
        )
      })}

      {owners.managingOfficialAccepted && offerOfficial && !officialNamed && customer !== undefined ? (
        <div className="flex flex-col items-start gap-1">
          <Button variant="quiet" size="lg" onClick={() => onAdd({ parentPartyId: customer.partyId, parentName: customer.displayName, official: true, trust: false })}>
            {fill(t.nobody, { percent })}
          </Button>
          <p className="ps-4 text-label font-normal text-ink-2">{t.nobodyHint}</p>
        </div>
      ) : null}

      {!nothingYet && (owners.needs.length > 0 || owners.notes.length > 0) ? (
        <div className="flex flex-col gap-3" data-testid="owner-needs">
          {owners.needs.map((need) => (
            <Notice key={`${need.kind}-${need.entityId}`} status="hold" title={needText(need)} />
          ))}
          {owners.notes.length > 0 ? (
            <Reason>
              {owners.notes.map((note) => (
                <p key={`${note.kind}-${note.entityId}`}>{needText(note)}</p>
              ))}
            </Reason>
          ) : null}
        </div>
      ) : null}

      {owners.complete ? (
        <div className="flex flex-col gap-3">
          <Button variant="brand" size="lg" fullWidth onClick={onContinue}>
            {t.continue}
          </Button>
          <p className="mx-auto text-center text-caption font-normal text-ink-2">{fill(t.mistake, { organisation })}</p>
        </div>
      ) : null}
    </div>
  )
}
