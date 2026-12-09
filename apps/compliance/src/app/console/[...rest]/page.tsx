import { PlannedPage } from '@/components/shell/PlannedPage'
import { plannedRestParams } from '@/config/nav'

/* Only the rail's not-built paths reach this page; anything else is a 404 before rendering starts (see plannedRestParams). */
export const dynamicParams = false
export function generateStaticParams() {
  return plannedRestParams('console')
}

export default async function Page({ params }: { params: Promise<{ rest: string[] }> }) {
  return <PlannedPage surface="console" rest={(await params).rest} />
}
