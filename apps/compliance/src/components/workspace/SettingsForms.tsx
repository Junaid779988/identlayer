'use client'

import { Button, RadioGroup, Switch, UploadTile, useToast, Field } from '@identlayer/ui'
import { CircleAlert, ImageOff } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useState, type FormEvent, type ReactNode } from 'react'
import type { ActionResult } from '@/server/action-result'

function Failure({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="flex items-start gap-2 rounded-evidence bg-declined-50 p-4 text-label text-declined-700" data-testid="form-error">
      <CircleAlert aria-hidden size={20} strokeWidth={1.75} className="shrink-0" />
      <span>{children}</span>
    </p>
  )
}

type Common = { save: string; saving: string; saved: string; errors: Record<string, string> }

/** One shared submit loop: run the action, toast what changed, refresh, or show the screen's own words for the refusal. */
function useSave<T>(words: Common) {
  const router = useRouter()
  const { toast } = useToast()
  const [failure, setFailure] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  async function save(run: () => Promise<ActionResult<T>>, done = words.saved): Promise<ActionResult<T> | null> {
    if (pending) return null
    setFailure(null)
    setPending(true)
    try {
      const result = await run()
      if (result.ok) {
        toast({ title: done })
        router.refresh()
      } else setFailure(words.errors[result.code] ?? words.errors['error'] ?? '')
      return result
    } catch {
      setFailure(words.errors['error'] ?? '')
      return null
    } finally {
      setPending(false)
    }
  }
  return { save, failure, setFailure, pending }
}

/* Link defaults --------------------------------------------------------------- */

export type LinkDefaultsWords = Common & { label: string; hint: string; choices: Record<string, { label: string; hint?: string }> }

export function LinkDefaultsForm({ words, initial, choices, canManage, action }: { words: LinkDefaultsWords; initial: number; choices: readonly number[]; canManage: boolean; action: (hours: number) => Promise<ActionResult<unknown>> }) {
  const [value, setValue] = useState(String(initial))
  const { save, failure, pending } = useSave(words)
  return (
    <form
      noValidate
      className="flex max-w-reading flex-col gap-6"
      data-testid="link-defaults-form"
      onSubmit={(event: FormEvent<HTMLFormElement>) => {
        event.preventDefault()
        if (canManage) void save(() => action(Number(value)))
      }}
    >
      <Field label={words.label} hint={words.hint} group disabled={!canManage}>
        <RadioGroup
          name="linkLifetimeHours"
          value={value}
          disabled={!canManage}
          onValueChange={setValue}
          options={choices.map((hours) => ({ value: String(hours), label: words.choices[String(hours)]?.label ?? String(hours), ...(words.choices[String(hours)]?.hint !== undefined ? { hint: words.choices[String(hours)]?.hint } : {}) }))}
        />
      </Field>
      {failure !== null ? <Failure>{failure}</Failure> : null}
      {canManage ? (
        <div>
          <Button type="submit" variant="secondary" loading={pending} loadingLabel={words.saving} disabled={value === String(initial)}>
            {words.save}
          </Button>
        </div>
      ) : null}
    </form>
  )
}

/* Notifications ---------------------------------------------------------------- */

export type NotificationWords = Common & { items: Record<string, { label: string; hint: string }> }

export function NotificationsForm({
  words,
  kinds,
  initial,
  canManage,
  action,
}: {
  words: NotificationWords
  kinds: readonly string[]
  initial: Record<string, boolean>
  canManage: boolean
  action: (values: Record<string, boolean>) => Promise<ActionResult<unknown>>
}) {
  const [values, setValues] = useState<Record<string, boolean>>(() => Object.fromEntries(kinds.map((kind) => [kind, initial[kind] ?? true])))
  const { save, failure, pending } = useSave(words)
  const changed = kinds.some((kind) => values[kind] !== (initial[kind] ?? true))
  return (
    <form
      noValidate
      className="flex max-w-reading flex-col gap-6"
      data-testid="notifications-form"
      onSubmit={(event: FormEvent<HTMLFormElement>) => {
        event.preventDefault()
        if (canManage) void save(() => action(values))
      }}
    >
      <ul className="flex flex-col">
        {kinds.map((kind) => (
          <li key={kind} className="border-t border-line py-4 last:border-b">
            <Switch
              label={words.items[kind]?.label ?? kind}
              hint={words.items[kind]?.hint}
              checked={values[kind] ?? true}
              disabled={!canManage}
              onCheckedChange={(checked) => setValues((current) => ({ ...current, [kind]: checked }))}
              data-notification={kind}
            />
          </li>
        ))}
      </ul>
      {failure !== null ? <Failure>{failure}</Failure> : null}
      {canManage ? (
        <div>
          <Button type="submit" variant="secondary" loading={pending} loadingLabel={words.saving} disabled={!changed}>
            {words.save}
          </Button>
        </div>
      ) : null}
    </form>
  )
}

/* Logo ------------------------------------------------------------------------- */

export type LogoWords = Common & {
  tileTitle: string
  tileHint: string
  remove: string
  removeFile: string
  removing: string
  removed: string
  current: string
  none: string
  previewOnLink: string
  refused: Record<string, string>
}

/**
 * Choose a PNG or JPEG and upload it. The server checks the bytes (type,
 * size, sides, shape) and says which limit a refusal broke; nothing is
 * trusted from the browser's file name or type.
 */
export function LogoForm({
  words,
  current,
  organisation,
  canManage,
  upload,
  remove,
  maxBytes,
}: {
  maxBytes: number
  words: LogoWords
  /** A `data:` address of the stored logo, or null. */
  current: string | null
  organisation: string
  canManage: boolean
  upload: (form: FormData) => Promise<ActionResult<{ ok: true } | { ok: false; reason: string }>>
  remove: () => Promise<ActionResult<unknown>>
}) {
  const router = useRouter()
  const { toast } = useToast()
  const [files, setFiles] = useState<File[]>([])
  const [refusal, setRefusal] = useState<string | null>(null)
  const [failure, setFailure] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const removing = useSave(words)

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const file = files[0]
    if (!canManage || file === undefined || pending) return
    /* Said here as well as on the server: a file over the limit would otherwise meet the request size limit first. */
    if (file.size > maxBytes) return setRefusal(words.refused['size'] ?? '')
    setRefusal(null)
    setFailure(null)
    setPending(true)
    try {
      const form = new FormData()
      form.set('logo', file)
      const result = await upload(form)
      if (!result.ok) setFailure(words.errors[result.code] ?? words.errors['error'] ?? '')
      else if (!result.data.ok) setRefusal(words.refused[result.data.reason] ?? words.refused['unreadable'] ?? '')
      else {
        setFiles([])
        toast({ title: words.saved })
        router.refresh()
      }
    } catch {
      setFailure(words.errors['error'] ?? '')
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="grid gap-8 md:grid-cols-2">
      <div className="flex flex-col gap-4">
        <p className="text-label text-ink">{words.current}</p>
        <div className="flex min-h-32 items-center gap-4 rounded-index border border-line bg-canvas p-6" data-testid="logo-current">
          {current !== null ? (
            // eslint-disable-next-line @next/next/no-img-element -- a data: address checked on the server; next/image adds nothing here.
            <img src={current} alt={organisation} className="max-h-16 w-auto max-w-full object-contain" />
          ) : (
            <span className="flex items-center gap-2 text-body text-ink-2">
              <ImageOff aria-hidden size={20} strokeWidth={1.75} />
              {words.none}
            </span>
          )}
        </div>
        <p className="text-caption font-normal text-ink-2">{words.previewOnLink}</p>
        {current !== null && canManage ? (
          <div>
            <Button type="button" variant="quiet" size="sm" loading={removing.pending} loadingLabel={words.removing} onClick={() => void removing.save(remove, words.removed)}>
              {words.remove}
            </Button>
          </div>
        ) : null}
        {removing.failure !== null ? <Failure>{removing.failure}</Failure> : null}
      </div>
      {canManage ? (
        <form noValidate onSubmit={onSubmit} className="flex flex-col gap-4" data-testid="logo-form">
          <UploadTile title={words.tileTitle} hint={words.tileHint} removeLabel={(name) => words.removeFile.replace('{file}', name)} accept="image/png,image/jpeg" files={files} onFilesChange={(next) => (setFiles(next.slice(0, 1)), setRefusal(null))} name="logo" />
          {refusal !== null ? <Failure>{refusal}</Failure> : null}
          {failure !== null ? <Failure>{failure}</Failure> : null}
          <div>
            <Button type="submit" variant="secondary" loading={pending} loadingLabel={words.saving} disabled={files.length === 0}>
              {words.save}
            </Button>
          </div>
        </form>
      ) : null}
    </div>
  )
}
