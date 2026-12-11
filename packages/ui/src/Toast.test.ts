/**
 * CLAUDE.md asks for logical properties only. `Toast.tsx` passes Radix's
 * `swipeDirection="right"`, a physical value, because the installed
 * @radix-ui/react-toast has no logical one (catalogue pass, 10 December 2026).
 * This test reads the installed package's own type declarations, so it fails
 * the day Radix adds a logical value (then use it) or reads the reading
 * direction, and it holds the toast viewport to logical classes.
 */
import { describe, expect, it } from 'vitest'

/* Read as text through Vite (the package has no Node types; `?raw` is typed in `test-env.d.ts`). */
import types from '../node_modules/@radix-ui/react-toast/dist/toast.d.ts?raw'
import radixPackageText from '../node_modules/@radix-ui/react-toast/package.json?raw'
import ownPackageText from '../package.json?raw'
import toast from './Toast.tsx?raw'

const radixPackage = JSON.parse(radixPackageText) as { version: string; dependencies?: Record<string, string> }
const ownPackage = JSON.parse(ownPackageText) as { dependencies: Record<string, string> }

describe('toast swipe direction', () => {
  it('is checked against the version the package pins', () => {
    const version = radixPackage.version
    const pinned = ownPackage.dependencies['@radix-ui/react-toast']
    expect(version).toBe('1.3.4')
    expect(pinned).toBe(version)
  })

  it('has no logical value in Radix: SwipeDirection is up, down, left and right only', () => {
    const block = /declare const SwipeDirection: \{([^}]*)\}/.exec(types)?.[1] ?? ''
    const values = [...block.matchAll(/:\s*"([a-z-]+)"/g)].map((m) => m[1]).sort()
    expect(values).toEqual(['down', 'left', 'right', 'up'])
    expect(types).toMatch(/swipeDirection\?: SwipeDirection \| undefined;/)
    /* Nothing in the toast reads the reading direction. */
    expect(types).not.toMatch(/\bdir\??:/)
    expect(JSON.stringify(radixPackage.dependencies ?? {})).not.toContain('react-direction')
  })

  it('keeps the physical value only where Radix needs it, with the reason beside it', () => {
    expect(toast.match(/swipeDirection="right"/g)).toHaveLength(1)
    expect(toast).toContain('Radix offers nothing logical')
    /* The viewport itself is placed with logical classes, on the trailing edge. */
    const viewport = /<ToastPrimitive\.Viewport className="([^"]+)"/.exec(toast)?.[1] ?? ''
    expect(viewport.split(' ')).toContain('end-6')
    expect(viewport).not.toMatch(/(^|\s)(left|right)-/)
  })
})
