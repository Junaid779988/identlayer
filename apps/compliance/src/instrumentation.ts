/**
 * Runs once when a Next.js server instance starts, before it takes a request
 * (node_modules/next/dist/docs/app/api-reference/file-conventions/instrumentation.md:
 * "`register` ... is called once when a new Next.js server instance is
 * initiated, and must complete before the server is ready to handle
 * requests"). A production server with an unusable IDENTLAYER_BASE_URL
 * (hardening pass), and a server in any mode, `next dev` included, with an
 * unusable IDENTLAYER_CLIENT_IP_HEADER or IDENTLAYER_CLIENT_IP_HOP (doors
 * pass), stops here with a clear message (checkStartupEnv in
 * src/server/env.ts). Not during `next build`, which has no requests to serve.
 *
 * Next logs an error thrown here ("Failed to prepare server") and keeps the
 * process running, answering nothing useful, so the process exits instead.
 */
export async function register(): Promise<void> {
  if (process.env['NEXT_RUNTIME'] !== 'nodejs') return
  if (process.env['NEXT_PHASE'] === 'phase-production-build') return
  const { checkStartupEnv } = await import('./server/env')
  try {
    checkStartupEnv()
  } catch (error) {
    console.error(`[startup] ${error instanceof Error ? error.message : 'The server cannot start.'}`)
    process.exit(1)
  }
}
