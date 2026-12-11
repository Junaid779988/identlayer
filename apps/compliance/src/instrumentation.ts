/**
 * Runs once when a Next.js server instance starts, before it takes a request
 * (node_modules/next/dist/docs/app/api-reference/file-conventions/instrumentation.md:
 * "`register` ... is called once when a new Next.js server instance is
 * initiated, and must complete before the server is ready to handle
 * requests"). A production server with an unusable IDENTLAYER_BASE_URL
 * (hardening pass), and a server in any mode, `next dev` included, with an
 * unusable IDENTLAYER_CLIENT_IP_HEADER or IDENTLAYER_CLIENT_IP_HOP (doors
 * pass), stops at start with a clear message. Not during `next build`, which
 * has no requests to serve.
 *
 * This file is compiled for the Edge runtime as well as Node.js, so it holds
 * no Node.js API. The check and the `process.exit` live in
 * ./instrumentation-node, imported only on Node.js, as Next's guide shows
 * (node_modules/next/dist/docs/app/guides/instrumentation.md, "Importing
 * runtime-specific code"). The test is written `process.env.NEXT_RUNTIME`,
 * not with brackets: that is the form the build replaces with the runtime's
 * name, so the Edge build drops the import and its warning (payloads pass).
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { registerNode } = await import('./instrumentation-node')
    registerNode()
  }
}
