import { en, type Messages } from './en'

export type { Messages }

/** The copy for /design. The product is English only; copy still lives in a catalogue, never inline. */
export const messages: Messages = en

/** Replaces {name} placeholders. Unknown placeholders are left as they are. */
export function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => {
    const value = values[key]
    return value === undefined ? match : String(value)
  })
}

/** Flattens a message tree to "a.b.c" keys, for tests. */
export function flatten(tree: unknown, prefix = ''): Array<[string, string]> {
  if (typeof tree === 'string') return [[prefix, tree]]
  if (Array.isArray(tree)) return tree.flatMap((item, index) => flatten(item, `${prefix}[${index}]`))
  if (tree !== null && typeof tree === 'object') {
    return Object.entries(tree).flatMap(([key, value]) => flatten(value, prefix ? `${prefix}.${key}` : key))
  }
  return []
}
