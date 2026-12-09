import { notFound } from 'next/navigation'
import { getPageContext } from '@/server/context'

/*
 * Any address under this workspace that no page serves: a 404 from
 * notFound(), shown by the not-found.tsx beside this layout, inside the rail.
 * The page gates itself first, so someone the workspace is not for gets the
 * layout's calm page and never the 404.
 */
export default async function Page() {
  const page = await getPageContext('workspace')
  if (page === null) return null
  notFound()
}
