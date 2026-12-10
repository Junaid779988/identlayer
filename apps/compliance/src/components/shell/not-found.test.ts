import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const app = path.resolve(import.meta.dirname, '../../app')

/* Every layout that frames a signed-in surface: its 404 must render inside it, so the rail and the way home stay. */
const SURFACE_LAYOUTS = ['app', 'console', 'developer', 'desk', 'admin', 'onboarding', 'dealer/(sales)', 'dealer/officer', 'provider/(staff)', 'provider/officer']

describe('the 404 inside each surface', () => {
  it('has a not-found.tsx beside every surface layout, and each renders the shared signed-in 404', () => {
    for (const dir of SURFACE_LAYOUTS) {
      expect(fs.existsSync(path.join(app, dir, 'layout.tsx')), dir).toBe(true)
      const file = path.join(app, dir, 'not-found.tsx')
      expect(fs.existsSync(file), dir).toBe(true)
      expect(fs.readFileSync(file, 'utf8'), dir).toMatch(/<SurfaceNotFound \/>/)
    }
  })

  it('leads a signed-in person to their own home and reads nothing but the session', () => {
    const text = fs.readFileSync(path.join(import.meta.dirname, 'NotFound.tsx'), 'utf8')
    expect(text).toMatch(/notFoundFrameFor\(user\)/)
    expect(text).not.toMatch(/usecases|ctx\.store|getPageContext|server\/data/)
  })

  it('keeps the catch-alls of the surfaces dynamic, so an unknown address reaches the framed 404', () => {
    for (const dir of ['app', 'console', 'developer', 'desk', 'admin', 'dealer/(sales)', 'dealer/officer', 'provider/(staff)', 'provider/officer/[id]']) {
      const text = fs.readFileSync(path.join(app, dir, '[...rest]', 'page.tsx'), 'utf8')
      expect(text, dir).not.toMatch(/dynamicParams = false/)
    }
  })
})

describe('the officer workspace of the providers', () => {
  it('has a catch-all of its own beneath the record page, gated as the console, so /provider/officer/a/b keeps the officer frame', () => {
    const text = fs.readFileSync(path.join(app, 'provider/officer/[id]/[...rest]/page.tsx'), 'utf8')
    expect(text).toMatch(/getPageContext\('console'\)/)
    expect(text).toMatch(/notFound\(\)/)
    /* No layout of its own between it and the officer layout, so the officer layout's not-found.tsx answers. */
    expect(fs.existsSync(path.join(app, 'provider/officer/[id]/layout.tsx'))).toBe(false)
    expect(fs.existsSync(path.join(app, 'provider/officer/[id]/[...rest]/layout.tsx'))).toBe(false)
  })
})

describe('the marketing 404 for an unknown address', () => {
  it('reads the session only in the catch-all\'s own 404, so the marketing layout and its 404 stay static', () => {
    const own = fs.readFileSync(path.join(app, '(marketing)/[...missing]/not-found.tsx'), 'utf8')
    expect(own).toMatch(/callerForNotFound\(\)/)
    expect(own).toMatch(/notFoundFrameFor\(user\)\.home/)
    for (const file of ['(marketing)/layout.tsx', '(marketing)/not-found.tsx']) {
      expect(fs.readFileSync(path.join(app, file), 'utf8'), file).not.toMatch(/callerForNotFound|getCaller|cookies\(|headers\(/)
    }
  })
})

describe('the signed-in 404 before the second factor', () => {
  it('leads a person who still owes a code to the second factor, and names neither them nor their organisation', async () => {
    const { notFoundFrameFor } = await import('./not-found-frame')
    const base = { userId: 'u-demo', orgId: 'org-demo-realty', orgType: 'brokerage' as const, displayName: 'Demo Officer', orgName: 'Demo Realty', sectorPackId: 'ae.real_estate' }
    expect(notFoundFrameFor({ ...base, role: 'officer', aal: 'aal1' })).toEqual({ home: '/auth/second-factor', showPerson: false })
    expect(notFoundFrameFor({ ...base, role: 'owner', aal: 'aal1' })).toEqual({ home: '/auth/second-factor', showPerson: false })
    expect(notFoundFrameFor({ ...base, role: 'officer', aal: 'aal2' })).toEqual({ home: '/console', showPerson: true })
    /* An agent needs no second factor. */
    expect(notFoundFrameFor({ ...base, role: 'agent', aal: 'aal1' })).toEqual({ home: '/app', showPerson: true })
  })

  it('takes every home link and the frame from that one rule', () => {
    const text = fs.readFileSync(path.join(import.meta.dirname, 'NotFound.tsx'), 'utf8')
    expect(text).toMatch(/notFoundFrameFor\(/)
    expect(text).not.toMatch(/homePathFor\(/)
  })
})
