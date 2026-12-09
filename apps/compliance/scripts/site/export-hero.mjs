/**
 * Exports the hero film to video (docs/site/v2/DIRECTION.md, section 8, "Export").
 * The site always plays the live film; these files are for email, slides and posts.
 *
 *   node scripts/site/export-hero.mjs [base] [framesDir]
 *   node scripts/site/export-hero.mjs http://localhost:3421 /tmp/hero-frames
 *
 * Opens the home page at 1920 x 1080, lays the folder over the whole frame,
 * seeks `film(t)` frame by frame with the `edfilm:seek` event (30 fps, 16 s,
 * then a 2 s hold on the last frame), screenshots each, and encodes:
 *   public/site/hero.mp4         H.264, yuv420p, crf 18, faststart
 *   public/site/hero.webm        VP9, yuv420p, crf 30
 *   public/site/hero-poster.png  the last frame
 * The film is a pure function of time, so every run gives the same frames.
 */
import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
const require = createRequire(import.meta.url)
const { chromium } = require('playwright')

const [base = 'http://localhost:3421', frames = '/tmp/identlayer-hero-frames'] = process.argv.slice(2)
const FPS = 30
const DURATION = 16
const HOLD = 2
const out = join(dirname(fileURLToPath(import.meta.url)), '../../public/site')
rmSync(frames, { recursive: true, force: true })
mkdirSync(frames, { recursive: true })
mkdirSync(out, { recursive: true })

/* The frame: the folder and its caption line on white, the play control and chapter rules hidden (they do nothing in a video). */
const FRAME = `
nextjs-portal{display:none!important}
.ed-nav,.ed-hero>.ed-grid{visibility:hidden}
.ed-film-wrap{position:fixed;inset:0;z-index:100;max-inline-size:none;margin:0;padding:112px 128px 0;background:#fff}
.ed-film{block-size:776px}
.ed-film-foot{grid-template-columns:1fr;margin-block-start:28px}
.ed-pp,.ed-chapters{display:none}
.ed-capline{font-size:22px}
.ed-capline .ed-mono{font-size:19px}
.ed-capline-who{font-size:17px;max-inline-size:520px}
html{overflow:hidden}
`

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 })
await page.goto(`${base}/?t=0`, { waitUntil: 'networkidle' })
await page.addStyleTag({ content: FRAME })
await page.evaluate(() => document.fonts.ready)
await page.waitForFunction(() => document.documentElement.dataset.edfilm === 'ready')
const total = FPS * (DURATION + HOLD)
for (let i = 0; i < total; i += 1) {
  const t = Math.min(DURATION, i / FPS)
  await page.evaluate((s) => window.dispatchEvent(new CustomEvent('edfilm:seek', { detail: s })), t)
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
  await page.screenshot({ path: join(frames, `f${String(i).padStart(5, '0')}.png`) })
}
await browser.close()

const input = ['-y', '-framerate', String(FPS), '-i', join(frames, 'f%05d.png')]
execFileSync('ffmpeg', [...input, '-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', join(out, 'hero.mp4')], { stdio: 'inherit' })
execFileSync('ffmpeg', [...input, '-c:v', 'libvpx-vp9', '-crf', '30', '-b:v', '0', '-pix_fmt', 'yuv420p', '-row-mt', '1', join(out, 'hero.webm')], { stdio: 'inherit' })
copyFileSync(join(frames, `f${String(total - 1).padStart(5, '0')}.png`), join(out, 'hero-poster.png'))
console.log('wrote hero.mp4, hero.webm and hero-poster.png to', out)
