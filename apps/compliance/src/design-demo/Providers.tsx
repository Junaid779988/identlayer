'use client'

import { ToastProvider, TooltipProvider } from '@identlayer/ui'
import { useEffect, type ReactNode } from 'react'
import { dirOf, getMessages, type Lang } from './messages'

/**
 * The root layout renders <html lang="en" dir="ltr">. The style guide switches
 * language with a query parameter, so it sets lang and dir on the document while
 * it is mounted. Floating layers render in portals under <body> and need this to
 * mirror; the page wrapper carries the same attributes for the server render.
 */
function DocumentLanguage({ lang }: { lang: Lang }) {
  useEffect(() => {
    const root = document.documentElement
    const previous = { lang: root.lang, dir: root.dir }
    root.lang = lang
    root.dir = dirOf(lang)
    return () => {
      root.lang = previous.lang
      root.dir = previous.dir
    }
  }, [lang])
  return null
}

export function Providers({ lang, children }: { lang: Lang; children: ReactNode }) {
  const t = getMessages(lang)
  return (
    <TooltipProvider>
      <ToastProvider closeLabel={t.meta.dismiss} regionLabel={t.meta.notifications} dir={dirOf(lang)}>
        <DocumentLanguage lang={lang} />
        {children}
      </ToastProvider>
    </TooltipProvider>
  )
}
