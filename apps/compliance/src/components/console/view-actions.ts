'use server'

import { CONSOLE_VIEW_COOKIE, DEAL_VIEWS, withDealView, type DealView } from '@identlayer/core'
import { cookies } from 'next/headers'
import { runAction } from '@/server/action'
import { requireUser, UseCaseError } from '@/server/usecases'

/**
 * Remember row cards or the dense table on the console's lists for the person
 * signed in (brief 6.7, "toggle in the page header"). The surface is bound on
 * the server by the screen's scope, and its gate runs first; the person is
 * taken from the session, never from the browser. One cookie maps each
 * person's id to their choice (core workspace-settings.ts), so the console and
 * the desk's client console open the same way for the same person. Nothing is
 * written to any record.
 */
export async function setConsoleViewAction(surface: 'console' | 'desk', view: DealView) {
  return runAction({ surface: surface === 'desk' ? 'desk' : 'console' }, async (ctx) => {
    const user = requireUser(ctx)
    if (!(DEAL_VIEWS as readonly string[]).includes(view)) throw new UseCaseError('invalid_input', 'Choose cards or the table')
    const jar = await cookies()
    jar.set(CONSOLE_VIEW_COOKIE, withDealView(jar.get(CONSOLE_VIEW_COOKIE)?.value, user.userId, view), {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 60 * 24 * 365,
      secure: process.env.NODE_ENV === 'production' && process.env.IDENTLAYER_INSECURE_COOKIES !== '1',
    })
    return { view }
  })
}
