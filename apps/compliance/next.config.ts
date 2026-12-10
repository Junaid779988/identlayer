import type { NextConfig } from 'next'
import createNextIntlPlugin from 'next-intl/plugin'

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts')

const config: NextConfig = {
  transpilePackages: ['@identlayer/ui', '@identlayer/core', '@identlayer/db'],
  /* Lets a second dev server run beside the first without sharing its build directory. */
  ...(process.env['NEXT_DIST_DIR'] ? { distDir: process.env['NEXT_DIST_DIR'] } : {}),
  /* The three /sectors/* pages moved to top-level paths (docs/site/v2/DIRECTION.md, section 9). */
  async redirects() {
    return [
      { source: '/sectors/precious-metals-and-stones', destination: '/precious-metals-and-stones', permanent: true },
      { source: '/sectors/corporate-service-providers', destination: '/corporate-service-providers', permanent: true },
      { source: '/sectors/auditors-and-accountants', destination: '/auditors-and-accountants', permanent: true },
    ]
  },
}

export default withNextIntl(config)
