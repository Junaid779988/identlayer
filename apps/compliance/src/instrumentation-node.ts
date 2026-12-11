/**
 * The Node.js half of src/instrumentation.ts (payloads pass, 11 December
 * 2026). `process.exit` is a Node.js API the Edge runtime does not have, and
 * Next compiles instrumentation.ts for both runtimes, so with the exit in that
 * file every `next build` warned "A Node.js API is used (process.exit ...)
 * which is not supported in the Edge Runtime". Next's guide puts such code in
 * its own module, imported only when `process.env.NEXT_RUNTIME === 'nodejs'`
 * (node_modules/next/dist/docs/app/guides/instrumentation.md, "Importing
 * runtime-specific code"; the file convention's "Specifying the runtime").
 *
 * Exported as a function, not run on import, so a test can call it more than
 * once in one process.
 */
import { checkStartupEnv } from './server/env'

/**
 * A server with an unusable setting stops here with a clear message
 * (checkStartupEnv in src/server/env.ts). Next logs an error thrown from
 * register ("Failed to prepare server") and keeps the process running,
 * answering nothing useful, so the process exits instead.
 */
export function registerNode(): void {
  if (process.env['NEXT_PHASE'] === 'phase-production-build') return
  try {
    checkStartupEnv()
  } catch (error) {
    console.error(`[startup] ${error instanceof Error ? error.message : 'The server cannot start.'}`)
    process.exit(1)
  }
}
