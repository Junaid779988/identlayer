'use client'

import { Button, Field, Input, Link, UploadTile } from '@identlayer/ui'
import { CircleAlert, ShieldAlert, ShieldCheck, ShieldQuestion } from 'lucide-react'
import NextLink from 'next/link'
import { useState, type FormEvent, type ReactNode } from 'react'
import { formatDate } from '@/i18n/format'
import type { ActionResult } from '@/server/action-result'
import type { FileCheckResult } from '@/server/usecases'

/** Every word the form shows, from developer.json `verify`. `verified`, `changed` and `broken` keep their {placeholders}. */
export type VerifyWords = Record<
  | 'uploadTitle' | 'uploadTile' | 'uploadHint' | 'remove' | 'orPaste' | 'rootHashHint' | 'submit' | 'submitting' | 'needInput' | 'wrongType' | 'tooLarge'
  | 'verifiedTitle' | 'verified' | 'openShared' | 'notShared' | 'changedTitle' | 'changed' | 'brokenTitle' | 'broken' | 'unknownTitle' | 'unknown' | 'invalidHash' | 'error',
  string
>

const MAX_BYTES = 1024 * 1024

/**
 * "Verify file": upload a buyer file PDF or paste its root hash. The answer is
 * verified, or refused with a plain reason. It holds no words of its own.
 */
export function VerifyForm({ action, words }: { action: (form: FormData) => Promise<ActionResult<FileCheckResult>>; words: VerifyWords }) {
  const [files, setFiles] = useState<File[]>([])
  const [rootHash, setRootHash] = useState('')
  const [problem, setProblem] = useState<string | null>(null)
  const [hashProblem, setHashProblem] = useState<string | null>(null)
  const [result, setResult] = useState<FileCheckResult | null>(null)
  const [pending, setPending] = useState(false)

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    setProblem(null)
    setHashProblem(null)
    setResult(null)
    const file = files[0]
    if (file === undefined && rootHash.trim() === '') {
      setProblem(words.needInput)
      return
    }
    if (file !== undefined && file.size > MAX_BYTES) {
      setProblem(words.tooLarge)
      return
    }
    const form = new FormData()
    if (file !== undefined) form.set('pdf', file)
    else form.set('rootHash', rootHash)
    setPending(true)
    try {
      const answer = await action(form)
      if (answer.ok) setResult(answer.data)
      else if (answer.code === 'invalid_input') setHashProblem(words.invalidHash)
      else setProblem(words.error)
    } catch {
      setProblem(words.error)
    } finally {
      setPending(false)
    }
  }

  const fill = (template: string, values: Record<string, string>) => template.replace(/\{(\w+)\}/g, (match, key: string) => values[key] ?? match)

  return (
    <div className="flex flex-col gap-8">
      <form onSubmit={onSubmit} noValidate className="flex max-w-reading flex-col gap-8" data-testid="verify-form">
        <div className="flex flex-col gap-3">
          <h2 className="text-card text-ink">{words.uploadTitle}</h2>
          <UploadTile
            title={words.uploadTile}
            hint={words.uploadHint}
            removeLabel={(name) => fill(words.remove, { name })}
            accept="application/pdf,.pdf"
            name="pdf"
            files={files}
            onFilesChange={(next) => {
              setFiles(next)
              setProblem(null)
              setResult(null)
            }}
            onReject={() => setProblem(words.wrongType)}
          />
        </div>
        <Field label={words.orPaste} hint={words.rootHashHint} error={hashProblem ?? undefined}>
          <Input
            name="rootHash"
            mono
            value={rootHash}
            autoComplete="off"
            spellCheck={false}
            disabled={files.length > 0}
            onChange={(change) => {
              setRootHash(change.target.value)
              setHashProblem(null)
              setResult(null)
            }}
            data-testid="root-hash-input"
          />
        </Field>
        {problem !== null ? (
          <div role="alert" className="flex items-start gap-2 rounded-evidence bg-declined-50 p-4 text-label text-declined-700" data-testid="verify-problem">
            <CircleAlert aria-hidden size={20} strokeWidth={1.75} className="shrink-0" />
            <p>{problem}</p>
          </div>
        ) : null}
        <div>
          <Button type="submit" loading={pending} loadingLabel={words.submitting}>
            {words.submit}
          </Button>
        </div>
      </form>

      <div aria-live="polite">
        {result === null ? null : result.state === 'verified' ? (
          <Answer tone="cleared" icon={<ShieldCheck aria-hidden size={24} strokeWidth={1.75} />} title={words.verifiedTitle} state="verified">
            <p>{fill(words.verified, { fileNumber: result.fileNumber, brokerage: result.brokerage, date: formatDate(result.issuedAt) })}</p>
            {result.sharedFileId !== null ? (
              <Link asChild className="text-label">
                <NextLink href={`/developer/files/${encodeURIComponent(result.sharedFileId)}`}>{words.openShared}</NextLink>
              </Link>
            ) : (
              <p>{words.notShared}</p>
            )}
          </Answer>
        ) : result.state === 'changed' ? (
          <Answer tone="declined" icon={<ShieldAlert aria-hidden size={24} strokeWidth={1.75} />} title={words.changedTitle} state="changed">
            <p>{fill(words.changed, { fileNumber: result.fileNumber })}</p>
          </Answer>
        ) : result.state === 'record_broken' ? (
          <Answer tone="declined" icon={<ShieldAlert aria-hidden size={24} strokeWidth={1.75} />} title={words.brokenTitle} state="record_broken">
            <p>{fill(words.broken, { fileNumber: result.fileNumber })}</p>
          </Answer>
        ) : (
          <Answer tone="hold" icon={<ShieldQuestion aria-hidden size={24} strokeWidth={1.75} />} title={words.unknownTitle} state="unknown">
            <p>{words.unknown}</p>
          </Answer>
        )}
      </div>
    </div>
  )
}

function Answer({ tone, icon, title, state, children }: { tone: 'cleared' | 'declined' | 'hold'; icon: ReactNode; title: string; state: string; children: ReactNode }) {
  const tones = { cleared: 'bg-cleared-50 text-cleared-700', declined: 'bg-declined-50 text-declined-700', hold: 'bg-hold-50 text-hold-700' } as const
  return (
    <div className={`flex max-w-reading items-start gap-3 rounded-index p-6 ${tones[tone]}`} data-testid="verify-result" data-state={state}>
      <span className="mt-1 shrink-0">{icon}</span>
      <div className="flex min-w-0 flex-col gap-2 text-body">
        <p className="text-card">{title}</p>
        {children}
      </div>
    </div>
  )
}
