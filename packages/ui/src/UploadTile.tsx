'use client'

import { CircleAlert, FileText, Upload, X } from 'lucide-react'
import { useEffect, useId, useMemo, useRef, useState, type DragEvent, type ReactNode } from 'react'
import { cx, focusRing } from './cx'
import { IconButton } from './Button'

/** True when a file matches an accept list such as "image/*,.pdf". An empty list accepts everything. */
export function fileMatchesAccept(file: { name: string; type: string }, accept: string | undefined): boolean {
  if (!accept || accept.trim() === '') return true
  const name = file.name.toLowerCase()
  const type = file.type.toLowerCase()
  return accept
    .split(',')
    .map((rule) => rule.trim().toLowerCase())
    .filter((rule) => rule !== '')
    .some((rule) => {
      if (rule.startsWith('.')) return name.endsWith(rule)
      if (rule.endsWith('/*')) return type.startsWith(rule.slice(0, -1))
      return type === rule
    })
}

/** 1536 becomes "1.5 KB". Units are international symbols, the same in both scripts. */
export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10240 ? 1 : 0)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export type UploadTileProps = {
  /** What to do, for example "Drop a file here or choose one". */
  title: ReactNode
  /** File type and size hints, for example "PDF, JPG or PNG, up to 10 MB". */
  hint: ReactNode
  /** Names each remove button; receives the file name. */
  removeLabel: (fileName: string) => string
  /** What went wrong and how to fix it. Shown under the tile. */
  error?: ReactNode
  accept?: string
  multiple?: boolean
  disabled?: boolean
  /** Controlled list of files. Leave out to let the tile keep its own. */
  files?: readonly File[]
  onFilesChange?: (files: File[]) => void
  /** Called with dropped files that do not match accept, so the caller can explain. */
  onReject?: (files: File[]) => void
  name?: string
  id?: string
  className?: string
}

function Preview({ file }: { file: File }) {
  const isImage = file.type.startsWith('image/')
  const url = useMemo(() => (isImage ? URL.createObjectURL(file) : null), [file, isImage])
  useEffect(() => {
    return () => {
      if (url) URL.revokeObjectURL(url)
    }
  }, [url])
  return url ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={url} alt="" className="size-12 shrink-0 rounded-control border border-line object-cover" />
  ) : (
    <span className="flex size-12 shrink-0 items-center justify-center rounded-control bg-mist text-ink-2">
      <FileText aria-hidden size={20} strokeWidth={1.75} />
    </span>
  )
}

/**
 * A large dashed drop area on mist. The whole tile is one button, so it works
 * with a keyboard, and chosen files preview inline underneath.
 */
export function UploadTile({
  title,
  hint,
  removeLabel,
  error,
  accept,
  multiple = false,
  disabled = false,
  files: controlled,
  onFilesChange,
  onReject,
  name,
  id,
  className,
}: UploadTileProps) {
  const auto = useId()
  const inputId = id ?? `${auto}-input`
  const hintId = `${auto}-hint`
  const errorId = `${auto}-error`
  const inputRef = useRef<HTMLInputElement>(null)
  const [own, setOwn] = useState<File[]>([])
  const [over, setOver] = useState(false)
  const files = controlled ?? own
  const hasError = error !== undefined && error !== null && error !== false && error !== ''

  const commit = (next: File[]) => {
    if (controlled === undefined) setOwn(next)
    onFilesChange?.(next)
  }

  const add = (incoming: File[]) => {
    const accepted = incoming.filter((file) => fileMatchesAccept(file, accept))
    const rejected = incoming.filter((file) => !fileMatchesAccept(file, accept))
    if (rejected.length > 0) onReject?.(rejected)
    if (accepted.length === 0) return
    commit(multiple ? [...files, ...accepted] : accepted.slice(0, 1))
  }

  const onDrop = (event: DragEvent<HTMLButtonElement>) => {
    event.preventDefault()
    setOver(false)
    if (disabled) return
    add(Array.from(event.dataTransfer.files))
  }

  return (
    <div className={cx('flex flex-col gap-3', className)}>
      <input
        ref={inputRef}
        id={inputId}
        type="file"
        name={name}
        accept={accept}
        multiple={multiple}
        disabled={disabled}
        tabIndex={-1}
        aria-hidden
        className="sr-only"
        onChange={(event) => {
          add(Array.from(event.target.files ?? []))
          event.target.value = ''
        }}
      />
      <button
        type="button"
        disabled={disabled}
        aria-describedby={cx(hintId, hasError && errorId)}
        aria-invalid={hasError || undefined}
        data-over={over ? '' : undefined}
        onClick={() => inputRef.current?.click()}
        onDragOver={(event) => {
          event.preventDefault()
          if (!disabled) setOver(true)
        }}
        onDragLeave={() => setOver(false)}
        onDrop={onDrop}
        className={cx(
          'flex min-h-32 w-full flex-col items-center justify-center gap-2 rounded-index border border-dashed bg-mist p-8 text-center',
          'transition-colors duration-150 hover:border-ink-2 disabled:cursor-not-allowed disabled:border-line disabled:text-ink-3',
          hasError ? 'border-declined-500' : 'border-ink-3',
          over && 'border-cobalt-500 bg-cobalt-50',
          focusRing,
        )}
      >
        <Upload aria-hidden size={24} strokeWidth={1.75} className={disabled ? 'text-ink-3' : 'text-cobalt-600'} />
        <span className={cx('text-label', disabled ? 'text-ink-3' : 'text-ink')}>{title}</span>
        <span id={hintId} className={cx('text-caption font-normal', disabled ? 'text-ink-3' : 'text-ink-2')}>
          {hint}
        </span>
      </button>
      {hasError ? (
        <p id={errorId} className="flex items-start gap-2 text-label text-declined-700">
          <CircleAlert aria-hidden size={20} strokeWidth={1.75} className="shrink-0" />
          <span>{error}</span>
        </p>
      ) : null}
      {files.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {files.map((file, index) => (
            <li
              key={`${file.name}-${file.size}-${file.lastModified}-${index}`}
              className="flex items-center gap-3 rounded-evidence border border-line bg-canvas p-2"
            >
              <Preview file={file} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-label text-ink">{file.name}</div>
                <div dir="ltr" className="text-start text-caption font-normal text-ink-2 tabular-nums">
                  {formatFileSize(file.size)}
                </div>
              </div>
              <IconButton
                label={removeLabel(file.name)}
                size="sm"
                disabled={disabled}
                onClick={() => commit(files.filter((_, i) => i !== index))}
              >
                <X aria-hidden size={20} strokeWidth={1.75} />
              </IconButton>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}
