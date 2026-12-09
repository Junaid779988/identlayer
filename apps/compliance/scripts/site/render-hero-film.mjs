/**
 * Renders the hero film to video (docs/site/DIRECTION.md, section 7, "Export").
 *
 *   node scripts/site/render-hero-film.mjs [base] [framesDir]
 *   node scripts/site/render-hero-film.mjs http://localhost:3301 /tmp/hero-frames
 *
 * Opens `/?film=1` (the stage only, 1920 x 1080), draws every frame with
 * `window.seekFilm(i / 60)`, screenshots it, and encodes with ffmpeg:
 *   public/site/hero.mp4        H.264, yuv420p, crf 16, faststart
 *   public/site/hero.webm       VP9, yuv420p, crf 28
 *   public/site/hero-poster.png the 18.6 s frame
 * The film is a pure function of time, so every run gives the same frames.
 */
import { execFileSync } from 'node:child_process'
import { mkdirSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
const require = createRequire(import.meta.url)
const { chromium } = require('playwright')

const [base = 'http://localhost:3301', frames = '/tmp/identlayer-hero-frames'] = process.argv.slice(2)
const FPS = 60
const DURATION = 20
const POSTER = 18.6
const out = join(dirname(fileURLToPath(import.meta.url)), '../../public/site')
rmSync(frames, { recursive: true, force: true })
mkdirSync(frames, { recursive: true })
mkdirSync(out, { recursive: true })

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 })
await page.goto(`${base}/?film=1`, { waitUntil: 'networkidle' })
await page.addStyleTag({ content: 'nextjs-portal{display:none!important}' })
await page.evaluate(() => document.fonts.ready)
await page.waitForFunction(() => typeof window.seekFilm === 'function')
const total = FPS * DURATION
for (let i = 0; i < total; i += 1) {
  await page.evaluate((t) => window.seekFilm(t), i / FPS)
  await page.screenshot({ path: join(frames, `f${String(i).padStart(5, '0')}.png`) })
  if (i % 120 === 0) console.log(`frame ${i} of ${total}`)
}
await page.evaluate((t) => window.seekFilm(t), POSTER)
await page.screenshot({ path: join(out, 'hero-poster.png') })
await browser.close()

const input = ['-y', '-framerate', String(FPS), '-i', join(frames, 'f%05d.png')]
execFileSync('ffmpeg', [...input, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '16', '-preset', 'slow', '-movflags', '+faststart', '-an', join(out, 'hero.mp4')], { stdio: 'inherit' })
execFileSync('ffmpeg', [...input, '-c:v', 'libvpx-vp9', '-pix_fmt', 'yuv420p', '-crf', '28', '-b:v', '0', '-row-mt', '1', '-an', join(out, 'hero.webm')], { stdio: 'inherit' })
console.log('written to', out)
