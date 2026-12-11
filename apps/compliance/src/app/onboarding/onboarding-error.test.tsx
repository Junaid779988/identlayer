/**
 * Film pass (11 December 2026): setup's error page. Setup is run only by a new
 * firm's owner (`src/server/usecases/onboarding.ts`: anyone else is refused),
 * so the staff segments' "tell your administrator" (`system.error`) spoke to
 * nobody: the person reading it is the one who would be told. The page now
 * reads `system.onboardingError`, which says the finished steps are kept and
 * that setup starts again at the first step not done (`OnboardingStart`,
 * `src/app/onboarding/(main)/page.tsx`).
 */
import fs from 'node:fs'
import path from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import system from '@/messages/en/system.json'

const lookup = (key: string): string => {
  const value = key.split('.').reduce<unknown>((at, part) => (at as Record<string, unknown> | undefined)?.[part], system)
  if (typeof value !== 'string') throw new Error(`No system message ${key}`)
  return value
}

vi.mock('next-intl', () => ({ useTranslations: (namespace: string) => (key: string) => (namespace === 'system' ? lookup(key) : `${namespace}.${key}`) }))

const escape = (text: string) => text.replace(/’/g, '&#x27;').replace(/'/g, '&#x27;')

async function render(): Promise<string> {
  const { default: Page } = (await import('./error')) as { default: (props: { error: unknown; retry: () => void }) => React.ReactElement }
  return renderToStaticMarkup(Page({ error: new Error('Test failure while saving DEMO-FAIL-0001 Demo Failing Brokerage'), retry: () => undefined }))
}

describe('setup error page', () => {
  it('reads its own words, not the staff segments\' "tell your administrator"', async () => {
    const source = fs.readFileSync(path.join(import.meta.dirname, 'error.tsx'), 'utf8')
    expect(source).toContain("t('onboardingError.body')")
    expect(source).not.toContain("t('error.body')")
    const html = await render()
    for (const text of Object.values(system.onboardingError)) expect(html).toContain(escape(text))
    expect(html).not.toContain(escape(system.error.body))
    expect(html).not.toMatch(/administrator|DEMO-FAIL|Demo Failing/i)
  })

  it('the words fit the new firm\'s owner: no one else to tell, finished steps kept, setup resumes, no promise about the step that failed', () => {
    const text = Object.values(system.onboardingError).join(' ')
    expect(text).not.toMatch(/administrator|your team|your officer|ask (your|the) owner/i)
    expect(system.onboardingError.body).toMatch(/steps you finished are saved/)
    expect(system.onboardingError.body).toMatch(/may not have been/)
    expect(system.onboardingError.body).toMatch(/first step you have not finished/)
    expect(text).not.toMatch(/nothing (you \w+ )?(was|has been) (saved|lost)|was not lost/i)
    expect(text.includes(String.fromCharCode(0x2014))).toBe(false)
  })

  it('only the owner runs setup, which is why there is no administrator to tell', () => {
    const usecase = fs.readFileSync(path.resolve(import.meta.dirname, '../../server/usecases/onboarding.ts'), 'utf8')
    expect(usecase).toContain("user.role !== 'owner'")
  })
})
