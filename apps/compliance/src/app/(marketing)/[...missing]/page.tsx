/**
 * Any address that matches no other route lands here, inside the marketing
 * layout, so a mistyped link on identlayer.com still has the site's nav and
 * footer. It renders nothing itself: notFound() hands over to
 * (marketing)/not-found.tsx with a 404 status. Routes with their own
 * catch-all (the product surfaces) keep their own handling.
 */
import { notFound } from 'next/navigation'
import { failIfArmed } from '@/server/test-failure'

export default function Missing(): never {
  /* Test only (IDENTLAYER_TEST_ERROR_PAGES, src/server/test-failure.ts): reaches (marketing)/error.tsx through a real failed request. Off, nothing is read. */
  failIfArmed('site')
  notFound()
}
