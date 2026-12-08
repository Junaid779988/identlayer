import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import '@fontsource-variable/readex-pro'
import '@fontsource/ibm-plex-mono/400.css'
import '@fontsource/ibm-plex-mono/500.css'
import './globals.css'

export const metadata: Metadata = {
  title: 'identlayer',
  description: 'Compliance for UAE real estate brokers, built on the rules the Ministry enforces.',
}

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" dir="ltr">
      <body>{children}</body>
    </html>
  )
}
