/**
 * Any address that matches no other route lands here, inside the marketing
 * layout, so a mistyped link on identlayer.com still has the site's nav and
 * footer. It renders nothing itself: notFound() hands over to
 * (marketing)/not-found.tsx with a 404 status. Routes with their own
 * catch-all (the product surfaces) keep their own handling.
 */
import { notFound } from 'next/navigation'

export default function Missing(): never {
  notFound()
}
