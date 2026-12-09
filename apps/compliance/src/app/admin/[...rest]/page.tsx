import { PlannedPage } from '@/components/shell/PlannedPage'

export default async function Page({ params }: { params: Promise<{ rest: string[] }> }) {
  return <PlannedPage surface="admin" rest={(await params).rest} />
}
