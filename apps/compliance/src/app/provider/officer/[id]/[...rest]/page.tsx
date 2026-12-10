import { notFound } from 'next/navigation'
import { getPageContext } from '@/server/context'

/*
 * Any address under the officer's workspace two or more segments deep
 * (/provider/officer/a/b) that no page serves. Next does not allow a
 * catch-all beside the [id] record page, so it sits beneath it: without it
 * such an address fell through to the staff workspace's catch-all and its
 * 404. Here it is a 404 from notFound(), shown by the not-found.tsx beside
 * the officer layout, inside the officer's rail. The page gates itself first,
 * so someone the officer workspace is not for gets the layout's calm page and
 * never the 404.
 */
export default async function Page() {
  const page = await getPageContext('console')
  if (page === null) return null
  notFound()
}
