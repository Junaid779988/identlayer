import type { NextConfig } from 'next'
import createNextIntlPlugin from 'next-intl/plugin'

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts')

const config: NextConfig = {
  transpilePackages: ['@identlayer/ui', '@identlayer/core', '@identlayer/db'],
  /* Lets a second dev server run beside the first without sharing its build directory. */
  ...(process.env['NEXT_DIST_DIR'] ? { distDir: process.env['NEXT_DIST_DIR'] } : {}),
  /* The three sector pages became one page, /coming-next (docs/site/v2/DIRECTION.md, section 9). */
  async redirects() {
    return [
      { source: '/sectors/precious-metals-and-stones', destination: '/coming-next#precious-metals-and-stones', permanent: true },
      { source: '/sectors/corporate-service-providers', destination: '/coming-next#corporate-service-providers', permanent: true },
      { source: '/sectors/auditors-and-accountants', destination: '/coming-next#auditors-and-accountants', permanent: true },
    ]
  },
}

export default withNextIntl(config)
