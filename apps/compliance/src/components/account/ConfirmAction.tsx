'use client'

import { Button, Dialog, DialogClose, Field, RadioGroup, Textarea, useToast, type ButtonVariant } from '@identlayer/ui'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import type { ActionResult } from '@/server/action-result'
import { FormFailure, type AccountErrorWords } from './AccountForm'

export type ConfirmInput =
  | { kind: 'none' }
  | { kind: 'reason'; label: string; hint?: string; required: string; minLength?: number }
  | { kind: 'choice'; label: string; required: string; options: { value: string; label: string }[] }

/**
 * A button that asks before it acts. The dialog names what will happen; when
 * the action needs a written reason or a choice, the dialog asks for it.
 * Every refusal shows inside the dialog in the screen's own words.
 */
export function ConfirmAction({
  trigger,
  triggerVariant = 'secondary',
  title,
  description,
  confirm,
  confirmVariant = 'primary',
  working,
  done,
  cancel,
  closeLabel,
  errors,
  input = { kind: 'none' },
  action,
  testId,
}: {
  trigger: string
  triggerVariant?: ButtonVariant
  title: string
  description: string
  confirm: string
  confirmVariant?: ButtonVariant
  working: string
  done: string
  cancel: string
  closeLabel: string
  errors: AccountErrorWords
  input?: ConfirmInput
  action: (value: string) => Promise<ActionResult<unknown>>
  testId?: string
}) {
  const router = useRouter()
  const { toast } = useToast()
  const [open, setOpen] = useState(false)
  const [value, setValue] = useState('')
  const [missing, setMissing] = useState<string | null>(null)
  const [failure, setFailure] = useState<{ message: string; details: readonly string[] } | null>(null)
  const [pending, setPending] = useState(false)

  function change(next: boolean) {
    setOpen(next)
    if (!next) {
      setValue('')
      setMissing(null)
      setFailure(null)
    }
  }

  async function run() {
    if (pending) return
    if (input.kind !== 'none' && value.trim() === '') return setMissing(input.required)
    if (input.kind === 'reason' && input.minLength !== undefined && value.trim().length < input.minLength) return setMissing(input.required)
    setMissing(null)
    setFailure(null)
    setPending(true)
    try {
      const result = await action(value.trim())
      if (result.ok) {
        toast({ title: done })
        change(false)
        router.refresh()
      } else setFailure({ message: errors[result.code as keyof AccountErrorWords] ?? errors.error, details: result.code === 'blocked' ? result.details : [] })
    } catch {
      setFailure({ message: errors.error, details: [] })
    } finally {
      setPending(false)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={change}
      title={title}
      description={description}
      closeLabel={closeLabel}
      trigger={
        <Button type="button" variant={triggerVariant} size="sm" data-testid={testId}>
          {trigger}
        </Button>
      }
      footer={
        <>
          <DialogClose>
            <Button type="button" variant="quiet">
              {cancel}
            </Button>
          </DialogClose>
          <Button type="button" variant={confirmVariant} loading={pending} loadingLabel={working} onClick={run} data-testid={testId === undefined ? undefined : `${testId}-confirm`}>
            {confirm}
          </Button>
        </>
      }
    >
      {input.kind === 'none' && failure === null ? undefined : (
        <div className="flex flex-col gap-4">
          {input.kind === 'reason' ? (
            <Field label={input.label} hint={input.hint} error={missing ?? undefined} required>
              <Textarea value={value} rows={3} maxLength={500} onChange={(event) => (setValue(event.target.value), setMissing(null))} />
            </Field>
          ) : null}
          {input.kind === 'choice' ? (
            <Field label={input.label} error={missing ?? undefined} required group>
              <RadioGroup value={value} options={input.options} onValueChange={(next) => (setValue(next), setMissing(null))} />
            </Field>
          ) : null}
          {failure !== null ? <FormFailure message={failure.message} details={failure.details} /> : null}
        </div>
      )}
    </Dialog>
  )
}
