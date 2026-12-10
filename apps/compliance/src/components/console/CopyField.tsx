'use client'

import { ICON_SIZE, cx, focusRing } from '@identlayer/ui'
import { Check, Copy } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

export type CopyWords = { button: string; buttonLabel: string; copied: string; failed: string }

/**
 * One fact with its own copy button, for the field-by-field copy view on a
 * report draft (brief 14: "If not, show a field-by-field copy view"). The
 * value is the text shown, nothing more. The result is read out through a
 * polite live region and goes back to "Copy" after a few seconds.
 */
export function CopyField({ label, value, words, mono = false }: { label: string; value: string; words: CopyWords; mono?: boolean }) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle')
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => () => {
    if (timer.current !== null) clearTimeout(timer.current)
  }, [])

  const copy = async () => {
    let ok = false
    try {
      await navigator.clipboard.writeText(value)
      ok = true
    } catch {
      ok = false
    }
    setState(ok ? 'copied' : 'failed')
    if (timer.current !== null) clearTimeout(timer.current)
    timer.current = setTimeout(() => setState('idle'), 4000)
  }

  return (
    <div className="flex flex-col gap-2 border-b border-line py-3 last:border-b-0 md:flex-row md:items-start md:justify-between md:gap-6" data-copy-field={label}>
      <div className="flex min-w-0 flex-col gap-1">
        <p className="text-caption text-ink-2">{label}</p>
        <p className={cx('text-body break-words whitespace-pre-wrap text-ink select-all', mono && 'font-mono tabular-nums')} data-copy-value="">
          {value}
        </p>
      </div>
      <div className="flex shrink-0 flex-col items-start gap-1 md:items-end">
        <button
          type="button"
          onClick={() => void copy()}
          aria-label={words.buttonLabel.replace('{field}', label)}
          className={cx(
            'inline-flex h-8 items-center gap-1 rounded-full border border-line bg-canvas px-3 text-label text-ink transition-colors duration-150 hover:border-ink-3 [@media(pointer:coarse)]:min-h-11',
            focusRing,
          )}
        >
          {state === 'copied' ? <Check aria-hidden size={ICON_SIZE.inline} strokeWidth={1.75} className="text-cleared-700" /> : <Copy aria-hidden size={ICON_SIZE.inline} strokeWidth={1.75} />}
          {state === 'copied' ? words.copied : words.button}
        </button>
        <p role="status" aria-live="polite" className="text-caption font-normal text-ink-2">
          {state === 'failed' ? words.failed : state === 'copied' ? <span className="sr-only">{words.copied}</span> : null}
        </p>
      </div>
    </div>
  )
}
