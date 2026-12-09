import { PlannedPage } from '@/components/shell/PlannedPage'

export default async function Page({ params }: { params: Promise<{ rest: string[] }> }) {
  return <PlannedPage surface="console" rest={(await params).rest} />
}
