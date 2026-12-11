/**
 * Test only (checks pass, 11 December 2026; e2e/stale-call.spec.ts): runs
 * `next start` on a port and, when a spec asks, stops it, runs one fixed
 * command against the data directory while nothing holds the local store,
 * and starts it again on the same port.
 *
 * Why: the local store is held in the server's memory (packages/core
 * local-store.ts reads its file once, at start), and no door of the app
 * changes a list entry. To change an entry while a match review is open in
 * the browser, the spec asks for a restart with the change in between. The
 * page in the browser is the one drawn before the change, so the call it
 * sends names the entry the officer read.
 *
 *   node scripts/restartable-server.mjs <port> '<command run between>'
 *
 * The spec asks by writing `restart-request` in IDENTLAYER_DATA_DIR; this
 * script answers by writing `restart-done` (with a count) once the server
 * is up again. The command is fixed when the server starts: the spec only
 * triggers it. SIGTERM or SIGINT stops the server and this script.
 */
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const [port, between] = process.argv.slice(2)
if (!port || !between) {
  console.error('usage: node scripts/restartable-server.mjs <port> <command>')
  process.exit(2)
}
const dir = process.env.IDENTLAYER_DATA_DIR
if (!dir) {
  console.error('IDENTLAYER_DATA_DIR is not set')
  process.exit(2)
}
const request = path.join(dir, 'restart-request')
const done = path.join(dir, 'restart-done')
fs.rmSync(request, { force: true })
fs.rmSync(done, { force: true })

let child = null
let restarts = 0
let busy = false

function start() {
  child = spawn('node_modules/.bin/next', ['start', '-p', port], { stdio: 'inherit', env: process.env })
}

function stop() {
  return new Promise((resolve) => {
    if (child === null || child.exitCode !== null) return resolve()
    child.once('exit', () => resolve())
    child.kill('SIGTERM')
  })
}

async function up() {
  for (let tries = 0; tries < 600; tries += 1) {
    try {
      const response = await fetch(`http://localhost:${port}/status`)
      if (response.ok) return
    } catch {
      /* not up yet */
    }
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  throw new Error('the server did not come back')
}

setInterval(async () => {
  if (busy || !fs.existsSync(request)) return
  busy = true
  fs.rmSync(request, { force: true })
  await stop()
  const result = spawnSync('sh', ['-c', between], { stdio: 'inherit', env: process.env })
  start()
  await up()
  restarts += 1
  fs.writeFileSync(done, JSON.stringify({ restarts, status: result.status }), 'utf8')
  busy = false
}, 200)

for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, async () => {
    await stop()
    process.exit(0)
  })
}

start()
