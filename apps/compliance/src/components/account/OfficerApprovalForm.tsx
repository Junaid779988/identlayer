'use client'

import { Button, Field, Input, UploadTile, useToast } from '@identlayer/ui'
import { useRouter } from 'next/navigation'
import { useState, type FormEvent } from 'react'
import type { ActionResult } from '@/server/action-result'
import { FormFailure, type AccountErrorWords } from './AccountForm'

export type OfficerApprovalWords = {
  name: string
  nameHint: string
  email: string
  emailHint: string
  reference: string
  referenceHint: string
  optional: string
  document: string
  documentTitle: string
  documentHint: string
  remove: string
  rejected: string
  submit: string
  submitting: string
  uploaded: string
  required: { name: string; email: string; document: string }
  errors: AccountErrorWords
}

const ACCEPT = 'application/pdf,image/jpeg,image/png,.pdf,.jpg,.jpeg,.png'

/**
 * Name the officer and upload the supervisor's approval. Posts to the
 * onboarding upload route (a route handler, so a 10 MB letter fits). With
 * `mode="current"` it sends a new copy for the officer already named. With
 * `mode="desk"` it uploads the approval of the managed desk officer named for
 * the organisation, to the team page's own route (desk pass): the person is
 * read on the server, so the form names nobody.
 */
export function OfficerApprovalForm({ words, mode, testId = 'officer-form' }: { words: OfficerApprovalWords; mode: 'new' | 'current' | 'desk'; testId?: string }) {
  const router = useRouter()
  const { toast } = useToast()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [reference, setReference] = useState('')
  const [files, setFiles] = useState<File[]>([])
  const [missing, setMissing] = useState<Partial<Record<'name' | 'email' | 'document', string>>>({})
  const [rejected, setRejected] = useState(false)
  const [failure, setFailure] = useState<{ message: string; details: readonly string[] } | null>(null)
  const [pending, setPending] = useState(false)

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const problems: typeof missing = {}
    if (mode === 'new' && name.trim() === '') problems.name = words.required.name
    if (mode === 'new' && email.trim() === '') problems.email = words.required.email
    if (files.length === 0) problems.document = words.required.document
    setMissing(problems)
    setFailure(null)
    if (Object.keys(problems).length > 0) return
    const body = new FormData()
    body.set('officer', mode)
    if (mode === 'new') {
      body.set('name', name)
      body.set('email', email)
    }
    body.set('reference', reference)
    body.set('document', files[0] as File)
    setPending(true)
    try {
      const response = await fetch(mode === 'desk' ? '/app/team/desk-officer' : '/onboarding/upload', { method: 'POST', body })
      const result = (await response.json()) as ActionResult<unknown>
      if (result.ok) {
        toast({ title: words.uploaded })
        router.refresh()
      } else {
        /* A refusal about the file itself carries the use-case's own plain sentence: "This file is larger than 10 MB. Upload a smaller copy." */
        const invalid = result.code === 'invalid_input'
        const aboutFile = invalid && result.details.some((detail) => detail === 'bytes' || detail === 'contentType')
        const wrongType = invalid && result.details.some((detail) => detail.startsWith('contentType:'))
        const message = aboutFile ? result.message : wrongType ? words.rejected : (words.errors[result.code as keyof AccountErrorWords] ?? words.errors.error)
        setFailure({ message, details: result.code === 'blocked' ? result.details : [] })
      }
    } catch {
      setFailure({ message: words.errors.error, details: [] })
    } finally {
      setPending(false)
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="flex max-w-reading flex-col gap-6" data-testid={testId}>
      {mode === 'new' ? (
        <>
          <Field label={words.name} hint={words.nameHint} error={missing.name} required>
            <Input name="name" value={name} maxLength={120} autoComplete="off" onChange={(change) => (setName(change.target.value), setMissing((m) => ({ ...m, name: undefined })))} />
          </Field>
          <Field label={words.email} hint={words.emailHint} error={missing.email} required>
            <Input name="email" type="email" value={email} maxLength={254} autoComplete="off" onChange={(change) => (setEmail(change.target.value), setMissing((m) => ({ ...m, email: undefined })))} />
          </Field>
        </>
      ) : null}
      <Field label={words.reference} hint={words.referenceHint} optionalLabel={words.optional}>
        <Input name="reference" mono value={reference} maxLength={80} autoComplete="off" onChange={(change) => setReference(change.target.value)} />
      </Field>
      <Field label={words.document} error={missing.document ?? (rejected ? words.rejected : undefined)} required group>
        <UploadTile
          name="document"
          title={words.documentTitle}
          hint={words.documentHint}
          accept={ACCEPT}
          removeLabel={(fileName) => words.remove.replace('{name}', fileName)}
          files={files}
          onFilesChange={(next) => (setFiles(next.slice(-1)), setRejected(false), setMissing((m) => ({ ...m, document: undefined })))}
          onReject={() => setRejected(true)}
        />
      </Field>
      {failure !== null ? <FormFailure message={failure.message} details={failure.details} /> : null}
      <div>
        <Button type="submit" loading={pending} loadingLabel={words.submitting}>
          {words.submit}
        </Button>
      </div>
    </form>
  )
}
