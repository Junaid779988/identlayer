'use client'

import { Button, Stepper } from '@identlayer/ui'
import { ChevronLeft } from 'lucide-react'
import { useParams } from 'next/navigation'
import { useCallback, useEffect, useState } from 'react'
import {
  checkIdentityResultAction,
  declareOwnerAction,
  declareSourceOfFundsAction,
  giveConsentAction,
  recordBeneficiaryClassAction,
  recordPartyCountryAction,
  runIdentityCheckAction,
  submitLinkFlowAction,
} from '@/app/l/[token]/actions'
import type { ActionResult } from '@/server/action-result'
import type { LinkFlowView, LinkStatusView, SimulatedIdentityOutcome } from '@/server/usecases'
import { ConsentScreen } from './ConsentScreen'
import { fill, type LinkCopy, type LinkSector } from './copy'
import type { CountryChoice } from './CountriesForm'
import { DoneScreen } from './DoneScreen'
import { FundsForm } from './FundsForm'
import { FundsScreen } from './FundsScreen'
import { GroupForm } from './GroupForm'
import { IdentityScreen } from './IdentityScreen'
import { linkRefusalText } from './link-refusal'
import { OwnerForm } from './OwnerForm'
import { OwnersScreen, type IssuedOwnerLink, type OwnerTarget } from './OwnersScreen'
import { Problem } from './parts'
import { ReviewScreen } from './ReviewScreen'
import { WelcomeScreen } from './WelcomeScreen'

type StepId = LinkFlowView['steps'][number]
type Screen = 'welcome' | StepId | 'ownerForm' | 'groupForm' | 'fundsForm' | 'done'

/** The step a screen belongs to, for the progress bar. */
function stepOf(screen: Screen): StepId | null {
  if (screen === 'welcome' || screen === 'done') return null
  if (screen === 'ownerForm' || screen === 'groupForm') return 'owners'
  if (screen === 'fundsForm') return 'funds'
  return screen
}

/**
 * The buyer and seller link flow: one decision per screen, in order.
 *
 * The server sends where the person stands (`initial`), built from what is
 * saved, so opening the link again resumes at the right step. Every action
 * answers with the flow as it now stands, and this component shows the screen
 * that follows. Nothing is kept only in the browser except the screen being
 * looked at and the owner links created on this visit, which the server
 * cannot read back.
 */
export function LinkFlow({ initial, copy, sector, expires, countries }: { initial: LinkFlowView; copy: LinkCopy; sector: LinkSector; expires: string; countries: readonly CountryChoice[] }) {
  const params = useParams<{ token: string }>()
  const token = params.token
  const [view, setView] = useState(initial)
  const [screen, setScreen] = useState<Screen>('welcome')
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<{ text: string; reload: boolean } | null>(null)
  const [hostedUrl, setHostedUrl] = useState<string | null>(null)
  const [ownerTarget, setOwnerTarget] = useState<OwnerTarget | null>(null)
  const [groupTarget, setGroupTarget] = useState<{ partyId: string; name: string } | null>(null)
  const [issued, setIssued] = useState<Record<string, IssuedOwnerLink>>({})
  const [status, setStatus] = useState<LinkStatusView | null>(null)
  const [countriesSaved, setCountriesSaved] = useState(false)
  /* True once the buttons answer. Before that a tap on a slow phone would do nothing, so tests and assistive tools can wait for it. */
  const [ready, setReady] = useState(false)
  useEffect(() => setReady(true), [])

  const go = useCallback((next: Screen) => {
    setError(null)
    setScreen(next)
  }, [])

  /** Words for a refusal. A link that has closed is the one case where trying again cannot help. */
  const explain = useCallback(
    (result: { code: string; details: string[]; message?: string; reason?: string }, overrides: Partial<Record<string, string>> = {}) => linkRefusalText(result, copy.errors, overrides),
    [copy],
  )

  /** Run one action. Shows what went wrong in plain words, and never leaves the button spinning. */
  const run = useCallback(
    async <T,>(name: string, action: () => Promise<ActionResult<T>>, overrides?: Partial<Record<string, string>>): Promise<T | null> => {
      setBusy(name)
      setError(null)
      try {
        const result = await action()
        if (result.ok) return result.data
        setError(explain(result, overrides))
        return null
      } catch {
        setError({ text: copy.errors.generic, reload: false })
        return null
      } finally {
        setBusy(null)
      }
    },
    [copy, explain],
  )

  const agree = async (input: { textVersion: string; shareWithDeveloper: boolean }) => {
    const data = await run('consent', () => giveConsentAction(token, { ...input, agreed: true }), { conflict: copy.errors.consentChanged })
    if (data === null) return
    setView(data.view)
    go(data.view.next)
  }

  const startIdentity = async (outcome?: SimulatedIdentityOutcome) => {
    const data = await run(outcome ?? 'start', () => runIdentityCheckAction(token, outcome !== undefined ? { simulatedOutcome: outcome } : {}))
    if (data === null) return
    setView(data.view)
    setHostedUrl(data.result.hostedUrl)
  }

  const saveCountries = async (input: { residenceCountry: string | null; nationalityCountry?: string | null }) => {
    setCountriesSaved(false)
    const data = await run('countries', () => recordPartyCountryAction(token, { partyId: view.party.id, ...input }))
    if (data === null) return
    setView(data.view)
    setCountriesSaved(true)
  }

  const checkIdentity = async () => {
    const data = await run('check', () => checkIdentityResultAction(token))
    if (data !== null) setView(data.view)
  }

  const addOwner = async (input: Parameters<typeof declareOwnerAction>[1]) => {
    const data = await run('owner', () => declareOwnerAction(token, input), { conflict: copy.owners.form.errorTotal })
    if (data === null) return
    setView(data.view)
    const link = data.result.ownerLink
    if (link !== null) setIssued((current) => ({ ...current, [data.result.ownerPartyId]: { url: link.url, emailed: link.emailed } }))
    go('owners')
  }

  const addGroup = async (input: Parameters<typeof recordBeneficiaryClassAction>[1]) => {
    const data = await run('group', () => recordBeneficiaryClassAction(token, input), { conflict: copy.owners.group.errorRecorded })
    if (data === null) return
    setView(data.view)
    go('owners')
  }

  const addSource = async (input: Parameters<typeof declareSourceOfFundsAction>[1]) => {
    const data = await run('source', () => declareSourceOfFundsAction(token, input))
    if (data === null) return
    setView(data.view)
    go('funds')
  }

  const send = async () => {
    const data = await run('send', () => submitLinkFlowAction(token))
    if (data === null) return
    setStatus(data.status)
    go('done')
  }

  const step = stepOf(screen)
  const position = step === null ? -1 : view.steps.indexOf(step)
  const back: { label: string; to: Screen } | null =
    screen === 'welcome' || screen === 'done'
      ? null
      : screen === 'ownerForm' || screen === 'groupForm'
        ? { label: copy.shell.back, to: 'owners' }
        : screen === 'fundsForm'
          ? { label: copy.shell.back, to: 'funds' }
          : { label: copy.shell.overview, to: 'welcome' }
  const problem =
    error !== null && error.reload ? (
      <Problem
        action={
          <Button variant="secondary" size="md" onClick={() => window.location.reload()}>
            {copy.errors.reload}
          </Button>
        }
      >
        {error.text}
      </Problem>
    ) : null
  const text = error !== null && !error.reload ? error.text : null

  return (
    <div className="flex flex-col gap-8" data-screen={screen} data-ready={ready ? 'true' : 'false'} data-testid="link-flow">
      {back !== null && position >= 0 ? (
        <div className="flex flex-col gap-4">
          <Button variant="quiet" size="md" className="-ms-3 self-start" icon={<ChevronLeft aria-hidden size={20} strokeWidth={1.75} />} disabled={busy !== null} onClick={() => go(back.to)}>
            {back.label}
          </Button>
          <Stepper
            steps={view.steps.map((id) => ({ id, label: id === 'owners' && view.party.kind === 'legal_arrangement' ? copy.stepNames.ownersTrust : copy.stepNames[id] }))}
            current={position}
            label={copy.shell.progress}
            positionLabel={fill(copy.shell.position, { n: position + 1, total: view.steps.length })}
            doneLabel={copy.shell.stepDone}
          />
        </div>
      ) : null}
      {problem}
      {/* A key per screen, so each one mounts fresh: its heading takes focus and its fields start empty. */}
      {screen === 'welcome' ? <WelcomeScreen key="welcome" view={view} copy={copy} sector={sector} expires={expires} onContinue={() => go(view.next)} /> : null}
      {screen === 'consent' ? (
        view.consent.given ? (
          <WelcomeScreen key="consent-given" view={view} copy={copy} sector={sector} expires={expires} onContinue={() => go(view.next)} />
        ) : (
          <ConsentScreen key="consent" view={view} copy={copy} sector={sector} busy={busy === 'consent'} error={text} onAgree={(input) => void agree(input)} />
        )
      ) : null}
      {screen === 'identity' ? (
        <IdentityScreen
          key="identity"
          view={view}
          copy={copy}
          hostedUrl={hostedUrl}
          busy={busy}
          error={text}
          onStart={(outcome) => void startIdentity(outcome)}
          onCheck={() => void checkIdentity()}
          onContinue={() => go(view.next)}
          countries={countries}
          countriesSaved={countriesSaved}
          onSaveCountries={(input) => void saveCountries(input)}
        />
      ) : null}
      {screen === 'owners' ? (
        <OwnersScreen
          key="owners"
          view={view}
          copy={copy}
          issued={issued}
          onAdd={(target) => {
            setOwnerTarget(target)
            go('ownerForm')
          }}
          onGroup={(target) => {
            setGroupTarget(target)
            go('groupForm')
          }}
          onContinue={() => go(view.next)}
        />
      ) : null}
      {screen === 'ownerForm' && ownerTarget !== null ? (
        <OwnerForm
          key="ownerForm"
          copy={copy}
          target={ownerTarget}
          roles={view.owners?.arrangement === null || view.owners === null ? [] : [...view.owners.arrangement.requiredRoles, ...view.owners.arrangement.optionalRoles]}
          countries={countries}
          busy={busy === 'owner'}
          error={text}
          onSubmit={(input) => void addOwner(input)}
        />
      ) : null}
      {screen === 'groupForm' && groupTarget !== null ? (
        <GroupForm key="groupForm" copy={copy} target={groupTarget} busy={busy === 'group'} error={text} onSubmit={(input) => void addGroup(input)} />
      ) : null}
      {screen === 'funds' ? <FundsScreen key="funds" view={view} copy={copy} onAdd={() => go('fundsForm')} onContinue={() => go(view.next)} /> : null}
      {screen === 'fundsForm' ? (
        <FundsForm key="fundsForm" view={view} copy={copy} uploadUrl={`/l/${token}/upload`} busy={busy === 'source'} error={text} onSubmit={(input) => void addSource(input)} />
      ) : null}
      {screen === 'review' ? (
        <ReviewScreen key="review" view={view} copy={copy} busy={busy === 'send'} error={text} onEdit={(target) => go(target)} onSend={() => void send()} />
      ) : null}
      {screen === 'done' ? <DoneScreen key="done" view={view} status={status} copy={copy} /> : null}
      {screen !== 'welcome' && screen !== 'done' ? <p className="mx-auto text-center text-caption font-normal text-ink-2">{copy.shell.saved}</p> : null}
    </div>
  )
}
