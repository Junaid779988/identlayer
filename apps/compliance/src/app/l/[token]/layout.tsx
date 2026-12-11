import { NextIntlClientProvider } from 'next-intl'
import type { ReactNode } from 'react'
import { linkClientMessages } from '@/i18n/messages'

/**
 * The party link's words for the browser: its own error page's only
 * (payloads pass, 11 December 2026). The root layout sends every page the
 * segment error pages' words; this adds the link error page's, and nothing of
 * the staff shell or of one sector, so a dealer's customer's page carries no
 * "This area is for brokerage teams" or "Buyer". The error page sits inside
 * this layout, so it reads these: error.js "does **not** wrap the
 * `layout.js` ... above it in the same segment"
 * (node_modules/next/dist/docs/app/api-reference/file-conventions/error.md).
 * The screens themselves take their words as props from the page, in the
 * link's own sector.
 */
export default function LinkLayout({ children }: { children: ReactNode }) {
  return <NextIntlClientProvider messages={linkClientMessages}>{children}</NextIntlClientProvider>
}
