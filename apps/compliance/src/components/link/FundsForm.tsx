'use client'

import { ICON_SIZE, Button, Field, IconButton, Input, Select, Textarea, UploadTile, formatFileSize } from '@identlayer/ui'
import { CircleAlert, CircleCheck, FileText, LoaderCircle, X } from 'lucide-react'
import { useState } from 'react'
import type { DeclareSourceOfFundsInput, LinkFlowView } from '@/server/usecases'
import { fill, type LinkCopy } from './copy'
import { Problem, ScreenTitle } from './parts'
import { UPLOAD_ACCEPT, UPLOAD_MAX_FILES, useUpload, type UploadItem, type UploadProblem } from './useUpload'

type SourceType = DeclareSourceOfFundsInput['sourceType']

function problemText(t: LinkCopy['funds']['form'], problem: UploadProblem | null): string {
  if (problem === 'type') return t.errorFileType
  if (problem === 'size') return t.errorFileSize
  if (problem === 'empty') return t.errorFileEmpty
  if (problem === 'mismatch') return t.errorFileMismatch
  return t.errorFileOther
}

/** One chosen file: its name, how far it has gone, and what to do if it did not arrive. Status is an icon and words. */
function UploadRow({ item, t, onRetry, onRemove }: { item: UploadItem; t: LinkCopy['funds']['form']; onRetry: () => void; onRemove: () => void }) {
  return (
    <li className="flex flex-col gap-2 rounded-evidence border border-line bg-canvas p-3" data-testid="upload-row" data-status={item.status}>
      <div className="flex items-center gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-control bg-mist text-ink-2">
          <FileText aria-hidden size={20} strokeWidth={1.75} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-label text-ink">{item.name}</div>
          <div className="flex items-center gap-1 text-caption font-normal text-ink-2" aria-live="polite">
            {item.status === 'uploading' ? (
              <>
                <LoaderCircle aria-hidden size={ICON_SIZE.inline} strokeWidth={1.75} className="shrink-0 animate-spin motion-reduce:animate-none" />
                <span className="tabular-nums">{fill(t.uploading, { percent: item.percent })}</span>
              </>
            ) : item.status === 'done' ? (
              <>
                <CircleCheck aria-hidden size={ICON_SIZE.inline} strokeWidth={1.75} className="shrink-0 text-cleared-700" />
                <span className="text-cleared-700">{t.uploaded}</span>
                <span aria-hidden>·</span>
                <span className="tabular-nums">{formatFileSize(item.size)}</span>
              </>
            ) : (
              <>
                <CircleAlert aria-hidden size={ICON_SIZE.inline} strokeWidth={1.75} className="shrink-0 text-declined-700" />
                <span className="text-declined-700">{t.failed}</span>
              </>
            )}
          </div>
        </div>
        <IconButton label={fill(t.remove, { name: item.name })} onClick={onRemove}>
          <X aria-hidden size={20} strokeWidth={1.75} />
        </IconButton>
      </div>
      {item.status === 'uploading' ? (
        <div role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={item.percent} aria-label={item.name} className="h-1 overflow-hidden rounded-full bg-line">
          <div className="h-full rounded-full bg-accent transition-[width] duration-150" style={{ width: `${item.percent}%` }} />
        </div>
      ) : null}
      {item.status === 'failed' ? (
        <div className="flex flex-col items-start gap-2">
          <p className="text-label font-normal text-declined-700">{problemText(t, item.problem)}</p>
          {item.problem === 'other' ? (
            <Button variant="secondary" size="md" onClick={onRetry}>
              {t.retry}
            </Button>
          ) : null}
        </div>
      ) : null}
    </li>
  )
}

/**
 * One source of the money: what kind, how much, a few words, and the
 * documents that show it. Files upload as they are chosen, each with its own
 * progress, so the save at the end is quick.
 */
export function FundsForm({
  view,
  copy,
  uploadUrl,
  busy,
  error,
  onSubmit,
}: {
  view: LinkFlowView
  copy: LinkCopy
  uploadUrl: string
  busy: boolean
  error: string | null
  onSubmit: (input: DeclareSourceOfFundsInput) => void
}) {
  const t = copy.funds.form
  const upload = useUpload(uploadUrl)
  const [sourceType, setSourceType] = useState<SourceType | ''>('')
  const [amount, setAmount] = useState('')
  const [details, setDetails] = useState('')
  const [errors, setErrors] = useState<{ type?: string; amount?: string; details?: string; files?: string }>({})
  const options = (Object.keys(copy.funds.types) as SourceType[]).map((value) => ({ value, label: copy.funds.types[value] }))

  const submit = () => {
    const value = Number(amount.replace(/[,\s]/g, ''))
    const next: typeof errors = {}
    if (sourceType === '') next.type = t.errorType
    if (amount.trim() === '' || !Number.isFinite(value) || value <= 0) next.amount = t.errorAmount
    if (details.trim().length < 3) next.details = t.errorDetails
    if (upload.items.some((item) => item.status !== 'done')) next.files = t.errorWait
    setErrors(next)
    if (Object.keys(next).length > 0 || sourceType === '') return
    onSubmit({
      sourceType,
      amountAed: value,
      description: details.trim(),
      documents: upload.items.flatMap((item) => (item.document !== null ? [{ path: item.document.path, sha256: item.document.sha256 }] : [])),
    })
  }

  return (
    <form
      className="flex flex-col gap-8"
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        submit()
      }}
    >
      <ScreenTitle>{t.title}</ScreenTitle>
      <div className="flex flex-col gap-6">
        <Field label={t.type} error={errors.type} required>
          <Select options={options} value={sourceType} onValueChange={(value) => setSourceType(value as SourceType)} placeholder={t.typePlaceholder} />
        </Field>
        <Field label={t.amount} hint={t.amountHint} error={errors.amount} required>
          <Input mono inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} autoComplete="off" maxLength={20} />
        </Field>
        <Field label={t.details} hint={t.detailsHint} error={errors.details} required>
          <Textarea value={details} onChange={(event) => setDetails(event.target.value)} maxLength={2000} rows={3} />
        </Field>
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <h2 className="text-label text-ink">{t.evidence}</h2>
            <p className="text-label font-normal text-ink-2">{fill(t.evidenceHint, { organisation: view.organisation.name })}</p>
          </div>
          <UploadTile
            title={t.uploadTitle}
            hint={t.uploadHint}
            removeLabel={(name) => fill(t.remove, { name })}
            accept={UPLOAD_ACCEPT}
            multiple
            /* The tile only chooses. The rows below show each file, so the tile's own list stays empty. */
            files={[]}
            error={errors.files}
            onFilesChange={(files) => {
              const room = UPLOAD_MAX_FILES - upload.items.length
              setErrors((current) => ({ ...current, files: files.length > room ? t.errorFileCount : undefined }))
              upload.add(files.slice(0, Math.max(0, room)))
            }}
            onReject={(files) => upload.add(files)}
          />
          {upload.items.length > 0 ? (
            <ul className="flex flex-col gap-2" data-testid="upload-list">
              {upload.items.map((item) => (
                <UploadRow key={item.id} item={item} t={t} onRetry={() => upload.retry(item.id)} onRemove={() => upload.remove(item.id)} />
              ))}
            </ul>
          ) : null}
        </div>
      </div>
      {error !== null ? <Problem>{error}</Problem> : null}
      <Button type="submit" variant="brand" size="lg" fullWidth loading={busy} loadingLabel={t.saving}>
        {t.save}
      </Button>
    </form>
  )
}
