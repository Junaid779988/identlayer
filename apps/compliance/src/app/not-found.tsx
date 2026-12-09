import { CalmNotFound, callerForNotFound, FramedNotFound } from '@/components/shell/NotFound'

/**
 * The 404 for an address outside every surface. Signed out, it stays the calm
 * page with the brand and a way to the home page. Signed in, it gets the quiet
 * signed-in frame and leads to the person's own home. A surface's own 404
 * (its not-found.tsx) keeps the rail instead.
 */
export default async function NotFound() {
  const user = await callerForNotFound()
  return user === null ? <CalmNotFound /> : <FramedNotFound user={user} />
}
