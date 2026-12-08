import { ar } from './ar'
import { en, type Messages } from './en'

export type Lang = 'en' | 'ar'
export type Dir = 'ltr' | 'rtl'
export type { Messages }

export function parseLang(value: string | string[] | undefined): Lang {
  const first = Array.isArray(value) ? value[0] : value
  return first === 'ar' ? 'ar' : 'en'
}

export function dirOf(lang: Lang): Dir {
  return lang === 'ar' ? 'rtl' : 'ltr'
}

export function getMessages(lang: Lang): Messages {
  return lang === 'ar' ? ar : en
}

/** Replaces {name} placeholders. Unknown placeholders are left as they are. */
export function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => {
    const value = values[key]
    return value === undefined ? match : String(value)
  })
}

/** Flattens a message tree to "a.b.c" keys, for tests and the copy review list. */
export function flatten(tree: unknown, prefix = ''): Array<[string, string]> {
  if (typeof tree === 'string') return [[prefix, tree]]
  if (Array.isArray(tree)) return tree.flatMap((item, index) => flatten(item, `${prefix}[${index}]`))
  if (tree !== null && typeof tree === 'object') {
    return Object.entries(tree).flatMap(([key, value]) => flatten(value, prefix ? `${prefix}.${key}` : key))
  }
  return []
}
