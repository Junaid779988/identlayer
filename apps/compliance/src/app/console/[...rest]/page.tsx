import { PlannedPage } from '@/components/shell/PlannedPage'
import { sectorPage } from '@/app/console/rail'

/*
 * Any address under this surface that no page serves. A rail item not built
 * yet gets the "not built yet" page; anything else is a 404 from notFound(),
 * shown by this surface's not-found.tsx inside its rail. No loading.tsx sits
 * above this route (they live in the (main) group), so the 404 status is sent
 * before anything streams.
 */
export default async function Page({ params }: { params: Promise<{ rest: string[] }> }) {
  await sectorPage('/console/[...rest]')
  return <PlannedPage surface="console" rest={(await params).rest} />
}
