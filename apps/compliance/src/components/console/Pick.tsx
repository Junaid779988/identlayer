'use client'

import { ICON_SIZE, Input, RadioGroup } from '@identlayer/ui'
import { Search } from 'lucide-react'
import { useId, useMemo, useState } from 'react'
import { filterOptions, type PickOption } from './pick-filter'
import type { PickWords } from './OfficerForm'

const fill = (template: string, values: Record<string, string>): string => template.replace(/\{(\w+)\}/g, (_, key: string) => values[key] ?? '')

/**
 * One choice from a long list, with a search above it. The list shows the
 * options that match every word typed (pick-filter.ts); the count below the
 * search is read out as it changes. The chosen option stays in the list.
 */
export function Pick({ name, value, options, words, onValueChange }: { name: string; value: string; options: PickOption[]; words: PickWords; onValueChange: (next: string) => void }) {
  const [query, setQuery] = useState('')
  const searchId = useId()
  const hintId = `${searchId}-hint`
  const countId = `${searchId}-count`
  const shown = useMemo(() => filterOptions(options, query, value), [options, query, value])
  return (
    <div className="flex flex-col gap-3" data-testid={`pick-${name}`}>
      <div className="flex flex-col gap-2">
        <label htmlFor={searchId} className="text-label font-normal text-ink-2">
          {words.search}
        </label>
        <div className="relative">
          <Search aria-hidden size={ICON_SIZE.inline} strokeWidth={1.75} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-ink-3" />
          <Input
            id={searchId}
            type="search"
            value={query}
            autoComplete="off"
            aria-describedby={`${hintId} ${countId}`}
            className="ps-9"
            onChange={(change) => setQuery(change.target.value)}
            data-testid={`pick-${name}-search`}
          />
        </div>
        <p id={hintId} className="text-caption font-normal text-ink-2">
          {words.searchHint}
        </p>
      </div>
      <p id={countId} aria-live="polite" className="text-caption text-ink-2 tabular-nums" data-testid={`pick-${name}-count`}>
        {fill(words.shown, { shown: String(shown.length), total: String(options.length) })}
      </p>
      {shown.length === 0 ? (
        <p className="rounded-row border border-dashed border-line bg-mist p-4 text-body text-ink-2" data-testid={`pick-${name}-none`}>
          {words.noMatch}
        </p>
      ) : (
        <div className="max-h-96 overflow-y-auto rounded-row border border-line bg-canvas p-4">
          <RadioGroup name={name} value={value} options={shown.map((option) => ({ value: option.value, label: option.label, ...(option.group !== undefined ? { hint: option.group } : {}) }))} onValueChange={onValueChange} />
        </div>
      )}
    </div>
  )
}
