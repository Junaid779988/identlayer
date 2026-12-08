import { clsx, type ClassValue } from 'clsx'

/** Joins class names. Thin wrapper so every component imports one helper. */
export function cx(...values: ClassValue[]): string {
  return clsx(values)
}

/** Focus ring from brief 6.11: 2px cobalt-500 with a 2px offset. */
export const focusRing =
  'outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt-500'

/** Touch targets reach 44px on coarse pointers (brief 6.11). */
export const touchTarget = '[@media(pointer:coarse)]:min-h-11'
