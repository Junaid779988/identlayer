'use client'

import { Button, Checkbox, Field, Input, RadioGroup, Select, Textarea, UploadTile, useToast } from '@identlayer/ui'
import { CircleAlert } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useState, type FormEvent } from 'react'
import type { FormErrorWords } from '@/components/console/OfficerForm'
import type { ActionResult } from '@/server/action-result'

export type PolicyEditorWords = {
  name: string
  nameRequired: string
  owner: string
  ownerHint: string
  ownerPlaceholder: string
  ownerRequired: string
  reviewDue: string
  reviewHint: string
  reviewRequired: string
  mode: string
  modeWrite: string
  modeUpload: string
  text: string
  textHint: string
  textRequired: string
  uploadLabel: string
  uploadHint: string
  uploadRemove: string
  uploadRequired: string
  uploadWrongType: string
  uploadTooLarge: string
  /** Already filled with the version number. */
  keep: string
  submit: string
  submitting: string
  done: string
}

export type PolicyEditorStart = {
  title: string
  ownerUserId: string
  reviewDue: string
  body: string
  mode: 'write' | 'upload'
  /** The version before has a document that can be carried forward. */
  canKeep: boolean
}

const MAX_BYTES = 10 * 1024 * 1024
type Missing = Partial<Record<'title' | 'owner' | 'reviewDue' | 'body' | 'document', string>>

/**
 * Write a policy in plain text or upload it as a PDF. Each save is a new
 * version. Posts to the topic's save route (a route handler, so a 10 MB PDF
 * fits), which runs the same gate as every action.
 */
export function PolicyEditor({
  topicId,
  base = '/console',
  basedOnVersionId,
  start,
  members,
  words,
  errors,
}: {
  topicId: string
  /** '/console' or '/desk/console': where the save route is. */
  base?: string
  basedOnVersionId: string | null
  start: PolicyEditorStart
  members: readonly { value: string; label: string }[]
  words: PolicyEditorWords
  errors: FormErrorWords
}) {
  const router = useRouter()
  const { toast } = useToast()
  const [title, setTitle] = useState(start.title)
  const [owner, setOwner] = useState(start.ownerUserId)
  const [reviewDue, setReviewDue] = useState(start.reviewDue)
  const [mode, setMode] = useState<'write' | 'upload'>(start.mode)
  const [body, setBody] = useState(start.body)
  const [files, setFiles] = useState<File[]>([])
  const [keep, setKeep] = useState(start.canKeep)
  const [missing, setMissing] = useState<Missing>({})
  const [failure, setFailure] = useState<{ message: string; details: readonly string[] } | null>(null)
  const [pending, setPending] = useState(false)

  const clear = (key: keyof Missing) => setMissing((current) => ({ ...current, [key]: undefined }))

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const problems: Missing = {}
    if (title.trim() === '') problems.title = words.nameRequired
    if (owner === '') problems.owner = words.ownerRequired
    if (reviewDue === '') problems.reviewDue = words.reviewRequired
    if (mode === 'write' && body.trim() === '') problems.body = words.textRequired
    const file = files[0]
    if (mode === 'upload' && file === undefined && !keep) problems.document = words.uploadRequired
    if (mode === 'upload' && file !== undefined && file.size > MAX_BYTES) problems.document = words.uploadTooLarge
    setMissing(problems)
    setFailure(null)
    if (Object.values(problems).some((value) => value !== undefined)) return

    const form = new FormData()
    form.set('title', title)
    form.set('ownerUserId', owner)
    form.set('reviewDue', reviewDue)
    form.set('basedOnVersionId', basedOnVersionId ?? '')
    if (mode === 'write') form.set('body', body)
    else if (file !== undefined) form.set('document', file)
    else form.set('keep', 'yes')
    setPending(true)
    try {
      const response = await fetch(`${base}/policies/${topicId}/save`, { method: 'POST', body: form })
      const result = (await response.json()) as ActionResult<unknown>
      if (result.ok) {
        toast({ title: words.done })
        setFiles([])
        router.refresh()
      } else {
        /* A refusal about the file itself carries the use-case's own plain sentence, for example "This file is not a PDF. Upload a PDF." */
        const aboutFile = result.code === 'invalid_input' && result.details.some((detail) => detail === 'document')
        setFailure({ message: aboutFile ? result.message : (errors[result.code as keyof FormErrorWords] ?? errors.error), details: result.code === 'blocked' ? result.details : [] })
      }
    } catch {
      setFailure({ message: errors.error, details: [] })
    } finally {
      setPending(false)
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="flex max-w-reading flex-col gap-6" data-testid="policy-editor">
      <Field label={words.name} error={missing.title} required>
        <Input name="title" value={title} maxLength={160} autoComplete="off" onChange={(change) => (setTitle(change.target.value), clear('title'))} />
      </Field>
      <Field label={words.owner} hint={words.ownerHint} error={missing.owner} required>
        <Select name="ownerUserId" value={owner} options={members} placeholder={words.ownerPlaceholder} onValueChange={(next) => (setOwner(next), clear('owner'))} />
      </Field>
      <Field label={words.reviewDue} hint={words.reviewHint} error={missing.reviewDue} required>
        <Input name="reviewDue" type="date" value={reviewDue} onChange={(change) => (setReviewDue(change.target.value), clear('reviewDue'))} />
      </Field>
      <Field label={words.mode} group required>
        <RadioGroup
          name="mode"
          value={mode}
          options={[
            { value: 'write', label: words.modeWrite },
            { value: 'upload', label: words.modeUpload },
          ]}
          onValueChange={(next) => (setMode(next === 'upload' ? 'upload' : 'write'), clear('body'), clear('document'))}
        />
      </Field>
      {mode === 'write' ? (
        <Field label={words.text} hint={words.textHint} error={missing.body} required>
          <Textarea name="body" value={body} rows={14} maxLength={60_000} onChange={(change) => (setBody(change.target.value), clear('body'))} />
        </Field>
      ) : (
        <div className="flex flex-col gap-4">
          {start.canKeep ? <Checkbox label={words.keep} checked={keep && files.length === 0} disabled={files.length > 0} onCheckedChange={(checked) => (setKeep(checked === true), clear('document'))} /> : null}
          <Field label={words.uploadLabel} error={missing.document} required={!keep} group>
            <UploadTile
              name="document"
              title={words.uploadLabel}
              hint={words.uploadHint}
              accept="application/pdf,.pdf"
              removeLabel={() => words.uploadRemove}
              files={files}
              onFilesChange={(next) => (setFiles(next.slice(-1)), clear('document'))}
              onReject={() => setMissing((current) => ({ ...current, document: words.uploadWrongType }))}
            />
          </Field>
        </div>
      )}
      {failure !== null ? (
        <div role="alert" className="flex items-start gap-2 rounded-evidence bg-declined-50 p-4 text-label text-declined-700" data-testid="form-error">
          <CircleAlert aria-hidden size={20} strokeWidth={1.75} className="shrink-0" />
          <div className="flex min-w-0 flex-col gap-2">
            <p>{failure.message}</p>
            {failure.details.length > 0 ? (
              <ul className="flex list-disc flex-col gap-1 ps-4 font-normal">
                {failure.details.map((detail) => (
                  <li key={detail}>{detail}</li>
                ))}
              </ul>
            ) : null}
          </div>
        </div>
      ) : null}
      <div>
        <Button type="submit" loading={pending} loadingLabel={words.submitting}>
          {words.submit}
        </Button>
      </div>
    </form>
  )
}
