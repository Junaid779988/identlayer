import { getRequestConfig } from 'next-intl/server'
import { LOCALE, messages } from './messages'

/** One language. The time zone is fixed so dates read the same on the server and in the browser. */
export default getRequestConfig(async () => ({ locale: LOCALE, messages, timeZone: 'Asia/Dubai' }))
