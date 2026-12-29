// Records a demo video of the app: start screen → build the knowledge assistant → traffic → trace one request → back to the start.
// Needs the dev server running (npm run dev). Usage: node scripts/record-demo.mjs [url] [--gif]
// Output: demo/demo.webm (or demo/demo.gif with --gif: smaller, sped up, for the README), plus still frames in demo/frames/.
import { chromium } from 'playwright'
import { copyFileSync, mkdirSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import gifenc from 'gifenc'
import { PNG } from 'pngjs'
const { GIFEncoder, quantize, applyPalette } = gifenc

const GIF = process.argv.includes('--gif')
const URL = process.argv.slice(2).find((a) => !a.startsWith('--')) ?? 'http://localhost:5179/'
// GIF settings: width in pixels, frames a second, and how much faster than real time it plays
const GIF_W = 800, GIF_FPS = 8, GIF_SPEED = 2.2
const W = 1440, H = 900
const OUT = 'demo'
rmSync(join(OUT, 'raw'), { recursive: true, force: true })
mkdirSync(join(OUT, 'frames'), { recursive: true })

const browser = await chromium.launch({ channel: 'chrome' })
const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1, ...(GIF ? {} : { recordVideo: { dir: join(OUT, 'raw'), size: { width: W, height: H } } }) })
const page = await ctx.newPage()

// for the GIF: Chrome streams a frame each time the screen changes, with its timestamp
const shots = []
async function startCapture() {
  if (!GIF) return
  const cdp = await ctx.newCDPSession(page)
  cdp.on('Page.screencastFrame', async ({ data, metadata, sessionId }) => {
    shots.push({ t: metadata.timestamp, data })
    await cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {})
  })
  await cdp.send('Page.startScreencast', { format: 'png', maxWidth: GIF_W, maxHeight: Math.round((GIF_W * H) / W), everyNthFrame: 1 })
}
const wait = (ms) => page.waitForTimeout(ms)
let shot = 0
const frame = (name) => page.screenshot({ path: join(OUT, 'frames', `${String(++shot).padStart(2, '0')}-${name}.png`) })

// a visible cursor that glides to each thing before it's clicked (videos don't show the real mouse)
async function cursor() {
  await page.evaluate(() => {
    if (document.getElementById('demo-cursor')) return
    const c = document.createElement('div')
    c.id = 'demo-cursor'
    c.innerHTML = '<svg width="22" height="22" viewBox="0 0 24 24"><path d="M4 2 L4 19 L8.5 14.8 L11.6 21.5 L14.4 20.3 L11.3 13.6 L17.5 13.3 Z" fill="#111" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>'
    Object.assign(c.style, { position: 'fixed', left: '0', top: '0', zIndex: '99999', pointerEvents: 'none', transform: `translate(${innerWidth / 2}px, ${innerHeight / 2}px)`, transition: 'transform 0.7s cubic-bezier(.4,0,.2,1)' })
    const ring = document.createElement('div')
    ring.id = 'demo-ring'
    Object.assign(ring.style, { position: 'fixed', left: '0', top: '0', width: '34px', height: '34px', margin: '-17px 0 0 -17px', borderRadius: '50%', background: 'rgba(37,99,235,.25)', zIndex: '99998', pointerEvents: 'none', opacity: '0', transition: 'opacity .35s, transform .35s' })
    document.body.append(ring, c)
  })
}
async function moveTo(loc) {
  await cursor()
  await loc.scrollIntoViewIfNeeded()
  const b = await loc.boundingBox()
  const x = b.x + b.width / 2, y = b.y + b.height / 2
  await page.evaluate(([x, y]) => (document.getElementById('demo-cursor').style.transform = `translate(${x}px, ${y}px)`), [x, y])
  await wait(800)
  return { x, y }
}
async function click(loc, after = 900) {
  const { x, y } = await moveTo(loc)
  await page.evaluate(([x, y]) => {
    const r = document.getElementById('demo-ring')
    r.style.transition = 'none'
    r.style.transform = `translate(${x}px, ${y}px) scale(.4)`
    r.style.opacity = '1'
    requestAnimationFrame(() => {
      r.style.transition = 'opacity .45s, transform .45s'
      r.style.transform = `translate(${x}px, ${y}px) scale(1.3)`
      r.style.opacity = '0'
    })
  }, [x, y])
  await loc.click()
  await wait(after)
}
const button = (text) => page.locator('button', { hasText: text }).first()
async function addPart(group, name) {
  const head = page.locator('.pgroup-head', { hasText: group }).first()
  if (!(await head.locator('.chev.is-open').count())) await click(head, 400)
  await click(page.locator('.pitem-name', { hasText: new RegExp(`^${name}$`) }).first(), 1100)
}

// ── start screen
await page.goto(URL)
await page.evaluate(() => {
  localStorage.clear()
  sessionStorage.clear()
})
await page.goto(URL)
await wait(2500)
await cursor()
await startCapture() // the GIF starts on the finished home screen, which is also its thumbnail
await wait(300)
await frame('home')
await wait(1500)
await click(page.locator('.picker-choice', { hasText: 'System design' }), 1500)
await frame('build')
await click(page.locator('.level-card', { hasText: 'Knowledge assistant' }), 1200)
// tutor choice: the scripted tutor needs no key
const start = page.locator('.modal-foot button').last()
if (await start.count()) await click(start, 1800)
const gotIt = page.locator('.first-hint .btn-primary')
if (await gotIt.count()) await click(gotIt, 900)

// ── build the walking skeleton with the tutor
await click(button('A large language model'), 1800)
await addPart('Clients', 'Chat app')
await addPart('API servers', 'API server')
await addPart('AI models', 'Large LLM')
const why = button('To keep the model API key secret')
if (await why.count()) await click(why, 1800)
await frame('skeleton')
await addPart('AI models', 'Embedding model')
await addPart('Vector databases', 'Vector database')
await addPart('Object storage', 'Document store')
await addPart('Workers', 'Indexing worker')
await wait(800)
await frame('built')

// ── traffic, then one request step by step
await click(page.locator('.top-actions button', { hasText: 'Run traffic' }), 5000)
await frame('traffic')
await click(page.locator('.top-actions button', { hasText: 'Trace a question' }), 1800)
const next = page.locator('.step-card .scrub-btn').last()
for (let i = 0; i < 6; i++) {
  await click(next, 2000)
  if (i === 3) await frame('trace')
}
await click(page.locator('.top-actions button', { hasText: 'Exit trace' }), 1500)

// ── back to the start
await click(page.locator('.crumbs button, .crumbs a', { hasText: 'Levels' }).first(), 1500)
const back = page.locator('.picker-back')
if (await back.count()) await click(back, 2500)
await frame('end')

await ctx.close()
await browser.close()
if (GIF) {
  writeGif(join(OUT, 'demo.gif'))
  copyFileSync(join(OUT, 'demo.gif'), join('docs', 'demo.gif')) // the README's GIF
  process.exit(0)
}
const raw = readdirSync(join(OUT, 'raw')).find((f) => f.endsWith('.webm'))
renameSync(join(OUT, 'raw', raw), join(OUT, 'demo.webm'))
rmSync(join(OUT, 'raw'), { recursive: true, force: true })
console.log('saved', join(OUT, 'demo.webm'))

// sample the frames at a steady rate (sped up), merge repeats into longer frames, and encode
function writeGif(path) {
  if (!shots.length) throw new Error('no frames captured')
  const t0 = shots[0].t, t1 = shots[shots.length - 1].t
  const step = GIF_SPEED / GIF_FPS // seconds of real time per GIF frame
  const picks = []
  let j = 0
  for (let t = t0; t <= t1; t += step) {
    while (j + 1 < shots.length && shots[j + 1].t <= t) j++
    if (picks.length && picks[picks.length - 1].i === j) picks[picks.length - 1].n++
    else picks.push({ i: j, n: 1 })
  }
  const gif = GIFEncoder()
  for (const p of picks) {
    const png = PNG.sync.read(Buffer.from(shots[p.i].data, 'base64'))
    const palette = quantize(png.data, 96)
    gif.writeFrame(applyPalette(png.data, palette), png.width, png.height, { palette, delay: Math.round((p.n * 1000) / GIF_FPS) })
  }
  gif.finish()
  writeFileSync(path, gif.bytes())
  console.log('saved', path, `${picks.length} frames, ${(gif.bytes().length / 1e6).toFixed(1)} MB`)
}
