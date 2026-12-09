import { expect, type Page } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'

/** The demo people on the sign-in page, and where each one lands. Mirrors src/server/personas.ts and access.ts. */
export const PERSONA_HOMES = {
  owner: '/app',
  officer: '/console',
  deputy: '/console',
  agent: '/app',
  'agent-2': '/app',
  viewer: '/app',
  'developer-owner': '/developer',
  'developer-member': '/developer',
  'managed-officer': '/desk',
  'platform-admin': '/admin',
  /* The sector workspaces (M12, M13): demo organisations only, not open to customers. */
  'dealer-officer': '/dealer/officer',
  'dealer-sales': '/dealer',
  'csp-officer': '/provider/officer',
  'csp-staff': '/provider',
  'auditors-officer': '/provider/officer',
  'auditors-staff': '/provider',
} as const
export type PersonaId = keyof typeof PERSONA_HOMES

export async function signInAs(page: Page, persona: PersonaId): Promise<void> {
  await page.goto('/sign-in')
  await page.locator(`button[data-persona="${persona}"]`).click()
  await page.waitForURL((url) => url.pathname === PERSONA_HOMES[persona])
  await expect(page.locator('#main-content h1')).toBeVisible()
}

/** What the seed wrote for this run: ids of the wireframe deals and the token of the one open buyer link. */
export function seedInfo(): { openLink: { token: string; url: string }; deals: Record<string, string> } {
  const file = path.resolve(import.meta.dirname, '..', '.data', 'e2e', 'seed.json')
  return JSON.parse(fs.readFileSync(file, 'utf8')) as ReturnType<typeof seedInfo>
}

/** Words that must never reach an agent, a buyer or a developer. */
export const REPORT_WORDS = /\b(REAR|STR|SAR|PNMR|CNMR|goAML)\b|suspici|report/i
