import type { Messages } from './messages'

/* Makes every useTranslations/getTranslations key typed: a missing or misspelt key fails `tsc`. */
declare module 'next-intl' {
  interface AppConfig {
    Locale: 'en'
    Messages: Messages
  }
}
