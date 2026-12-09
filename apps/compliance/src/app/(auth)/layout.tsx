import NextLink from 'next/link'
import type { ReactNode } from 'react'
import { BrandMark } from '@/components/BrandMark'

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col items-center gap-12 bg-mist px-6 py-12 text-ink">
      <NextLink href="/" className="rounded-control">
        <BrandMark />
      </NextLink>
      <main className="w-full max-w-[720px]">{children}</main>
    </div>
  )
}
