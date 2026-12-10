/**
 * /security says what the build does (copy pass review, 10 December 2026).
 * The numbers on the page come from the code that enforces them, and the
 * line on buyer links matches what a used link does now: it opens the
 * holder's own status page until it runs out (linkStatusForHolder, open
 * question 164), so it does not "stop working" when the buyer finishes.
 */
import { LOGO_MAX_BYTES, roleSeesOfficerOnly } from '@identlayer/core'
import { describe, expect, it } from 'vitest'
import marketing from '@/messages/en/marketing.json'
import { SIGNED_URL_MAX_TTL_SECONDS } from '@/server/gateways/storage'
import { UPLOAD_MAX_BYTES } from '@/server/usecases/uploadPartyDocument'
import { linkStatusForHolder } from '@/server/usecases/linkStatus'

const words = marketing.security

describe('/security copy', () => {
  it('describes a used link as the build treats it', () => {
    expect(typeof linkStatusForHolder).toBe('function')
    const line = words.record.rows.links
    expect(line).not.toMatch(/stop(s)? working once/i)
    expect(line).toMatch(/expire/i)
    expect(line).toMatch(/only once/i)
    expect(line).toMatch(/20 tries a minute/)
  })

  it('names everyone who reads a provider copy entry', () => {
    /* Copy and read entries are officer-only events; roleSeesOfficerOnly decides who reads them. */
    const line = words.keep.rows.copies.why
    expect(roleSeesOfficerOnly('owner')).toBe(true)
    expect(roleSeesOfficerOnly('deputy_officer')).toBe(true)
    expect(roleSeesOfficerOnly('agent')).toBe(false)
    expect(line).toMatch(/owner/i)
    expect(line).not.toMatch(/only officers see/i)
  })

  it('prints the limits the code enforces', () => {
    expect(UPLOAD_MAX_BYTES).toBe(10 * 1024 * 1024)
    expect(words.keep.rows.uploads.what).toMatch(/\b10[ \u00a0]MB\b/)
    expect(words.record.rows.uploads).toMatch(/\b10[ \u00a0]MB\b/)
    expect(LOGO_MAX_BYTES).toBe(512 * 1024)
    expect(words.keep.rows.logo.what).toMatch(/\b512[ \u00a0]KB\b/)
    expect(words.record.rows.signed).toMatch(new RegExp(`\\b${SIGNED_URL_MAX_TTL_SECONDS / 60}[ \\u00a0]minutes`))
  })
})
