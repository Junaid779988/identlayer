import type { Metadata } from 'next'
import { DesignGuide } from '@/design-demo/DesignGuide'
import { messages } from '@/design-demo/messages'

export const metadata: Metadata = {
  title: `${messages.meta.title} | identlayer`,
  description: messages.meta.subtitle,
}

/** The living style guide (brief 6.12). */
export default function DesignPage() {
  return <DesignGuide />
}
