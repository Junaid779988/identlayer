import type { NextConfig } from 'next'
import createNextIntlPlugin from 'next-intl/plugin'

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts')

const config: NextConfig = {
  transpilePackages: ['@identlayer/ui', '@identlayer/core'],
  /* Lets a second dev server run beside the first without sharing its build directory. */
  ...(process.env['NEXT_DIST_DIR'] ? { distDir: process.env['NEXT_DIST_DIR'] } : {}),
}

export default withNextIntl(config)
