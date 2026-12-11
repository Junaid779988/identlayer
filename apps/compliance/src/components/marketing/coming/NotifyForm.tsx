'use client'

/**
 * The one form on /coming-next: which kind of business, and the email
 * address. The choice starts on the kind whose anchor the visitor arrived at
 * (a /sectors/* redirect lands on one), otherwise on the first.
 */
import { useActionState, useEffect, useId, useState } from 'react'
import type { NotifyState } from './notify'

export type NotifyWords = { which: string; email: string; button: string; sending: string; consent: string; sent: string; invalid: string; closed: string; failed: string; limited: string }

export type NotifySector = { key: string; anchor: string; name: string }

export function NotifyForm({ sectors, action, words }: { sectors: readonly NotifySector[]; action: (state: NotifyState, form: FormData) => Promise<NotifyState>; words: NotifyWords }) {
  const [state, submit, pending] = useActionState(action, { status: 'idle' })
  const [chosen, setChosen] = useState(sectors[0]?.key ?? '')
  const id = useId()

  useEffect(() => {
    const anchor = window.location.hash.slice(1)
    const match = sectors.find((sector) => sector.anchor === anchor)
    if (match) setChosen(match.key)
  }, [sectors])

  if (state.status === 'sent') {
    return (
      <p className="ed-notify-done" role="status">
        {words.sent.replace('{email}', state.email)}
      </p>
    )
  }
  const problem = state.status === 'invalid' ? words.invalid : state.status === 'closed' ? words.closed : state.status === 'failed' ? words.failed : state.status === 'limited' ? words.limited : null
  return (
    <form action={submit} className="ed-notify" noValidate>
      <div className="ed-trap" aria-hidden>
        <input type="text" name="website" tabIndex={-1} autoComplete="off" />
      </div>
      <fieldset className="ed-notify-which">
        <legend className="ed-label">{words.which}</legend>
        {sectors.map((sector) => (
          <label key={sector.key} className="ed-notify-choice">
            <input type="radio" name="sector" value={sector.key} checked={chosen === sector.key} onChange={() => setChosen(sector.key)} />
            <span>{sector.name}</span>
          </label>
        ))}
      </fieldset>
      <label htmlFor={`${id}-email`} className="ed-label ed-notify-email">
        {words.email}
      </label>
      <div className="ed-notify-row">
        <input
          id={`${id}-email`}
          name="email"
          type="email"
          autoComplete="email"
          required
          defaultValue={state.status === 'idle' ? '' : state.email}
          aria-invalid={state.status === 'invalid' || undefined}
          aria-describedby={`${id}-help`}
        />
        <button type="submit" className="ed-btn ed-btn-line" disabled={pending}>
          {pending ? words.sending : words.button}
        </button>
      </div>
      <p id={`${id}-help`} className={problem ? 'ed-notify-help ed-notify-problem' : 'ed-notify-help'} role={problem ? 'alert' : undefined}>
        {problem ?? words.consent}
      </p>
    </form>
  )
}
