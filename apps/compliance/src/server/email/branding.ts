/**
 * The brokerage's branding on an email sent in its name (brief 12: "Email
 * uses the same design tokens and the brokerage's branding"): its accent and
 * its logo, the same two the buyer link page shows (organisations.branding).
 *
 * The accent is passed as stored; core renderEmail uses it only when white
 * text on it meets WCAG 2.2 AA (emailAccent), and the brand action colour
 * stands in otherwise. The logo is read back through readStoredLogo, which
 * checks it again (own folder, PNG or JPEG within the limits, stored under its
 * own hash); anything that does not read is no logo, and the name stands at
 * the top in text. A failure to read never stops the email.
 *
 * The logo travels inside the message as an inline image referenced by
 * `cid:` (EmailMessage.inline, resend 6.43.0 Attachment.contentId), so no
 * public address for it is needed and nothing is fetched when the email is
 * opened.
 */
import { createHash } from 'node:crypto'
import type { EmailLogoRef } from '@identlayer/core'
import type { EmailInlineImage, StorageGateway } from '../gateways/types'
import type { PublicOrganisation } from '../system'
import { readStoredLogo } from '../usecases/workspaceSettings'

/** The content id the logo is sent under. Ours, fixed, and safe inside `src="cid:..."`. */
export const EMAIL_LOGO_CONTENT_ID = 'brand-logo'

export interface EmailBranding {
  accent: string | null
  /** The logo as the HTML refers to it, and the image the message carries. Null when the organisation has none that reads. */
  logo: { ref: EmailLogoRef; image: EmailInlineImage } | null
}

export const NO_BRANDING: EmailBranding = { accent: null, logo: null }

/** Branding for an email sent in the name of `orgId`. Never throws: a read that fails is no branding. */
export async function emailBranding(deps: { system: { publicOrganisation(orgId: string): Promise<PublicOrganisation | null> }; storage: Pick<StorageGateway, 'get'> }, orgId: string): Promise<EmailBranding> {
  let org: PublicOrganisation | null
  try {
    org = await deps.system.publicOrganisation(orgId)
  } catch {
    return NO_BRANDING
  }
  if (org === null) return NO_BRANDING
  let logo: Awaited<ReturnType<typeof readStoredLogo>> = null
  try {
    logo = await readStoredLogo(deps.storage, org.id, org.logoPath)
  } catch {
    logo = null
  }
  return {
    accent: org.accentColour,
    logo:
      logo === null
        ? null
        : {
            ref: { contentId: EMAIL_LOGO_CONTENT_ID, width: logo.width, height: logo.height },
            image: {
              contentId: EMAIL_LOGO_CONTENT_ID,
              /* A name that says nothing about the organisation or anyone in it. */
              filename: `logo-${createHash('sha256').update(logo.bytes).digest('hex').slice(0, 12)}.${logo.type === 'image/png' ? 'png' : 'jpg'}`,
              contentType: logo.type,
              content: Buffer.from(logo.bytes).toString('base64'),
            },
          },
  }
}

/** The images a message carries for its branding: the logo, or nothing. */
export function brandingInline(branding: EmailBranding): EmailInlineImage[] {
  return branding.logo === null ? [] : [branding.logo.image]
}
