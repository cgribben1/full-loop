// Records a demo video of the app: start screen → place and wire the knowledge assistant → traffic → trace one question → the Socratic tutor.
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
// pausing cuts a stretch out of the GIF: frames are dropped and later timestamps close the gap
let paused = false, pausedAt = 0, offset = 0
const pause = () => { paused = true; pausedAt = Date.now() / 1000 }
const resume = () => { paused = false; offset += Date.now() / 1000 - pausedAt }
async function startCapture() {
  if (!GIF) return
  const cdp = await ctx.newCDPSession(page)
  cdp.on('Page.screencastFrame', async ({ data, metadata, sessionId }) => {
    if (!paused) shots.push({ t: metadata.timestamp - offset, data })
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
  if (!(await head.locator('.chev.is-open').count())) await head.click()
  await click(page.locator('.pitem-name', { hasText: new RegExp(`^${name}$`) }).first(), 500)
}

// a big, boxless caption in the bottom-right corner, saying what this part of the demo shows.
// "|" breaks the line; a soft halo in the page colour keeps it readable over the canvas
async function caption(text) {
  await page.evaluate((text) => {
    let c = document.getElementById('demo-caption')
    if (!c) {
      c = document.createElement('div')
      c.id = 'demo-caption'
      Object.assign(c.style, { position: 'fixed', right: '44px', bottom: '110px', zIndex: '100000', pointerEvents: 'none', textAlign: 'right',
        color: '#121214', font: '700 40px/1.04 Inter, system-ui, sans-serif', letterSpacing: '-0.035em',
        textShadow: '0 0 14px #fafafa, 0 0 6px #fafafa, 0 0 2px #fafafa', transition: 'opacity .35s, transform .35s', opacity: '0', transform: 'translateY(10px)' })
      document.body.append(c)
    }
    const show = () => { c.innerHTML = ''; text.split('|').forEach((l, i) => { if (i) c.append(document.createElement('br')); c.append(l) }); c.style.opacity = '1'; c.style.transform = 'none' }
    if (!text) { c.style.opacity = '0'; c.style.transform = 'translateY(10px)'; return }
    c.style.opacity = '0'
    c.style.transform = 'translateY(10px)'
    setTimeout(show, c.textContent ? 300 : 0)
  }, text)
}

// drag a connection from one part's output dot onto another part, with the demo cursor following
async function connect(from, to) {
  const node = (name) => page.locator('.react-flow__node-part', { hasText: name }).first()
  const dot = node(from).locator('.h-out').first()
  const { x: x0, y: y0 } = await moveTo(dot)
  const b = await node(to).locator('.pnode-card').first().boundingBox()
  const x1 = b.x + b.width / 2, y1 = b.y + b.height / 2
  await page.mouse.move(x0, y0)
  await page.mouse.down()
  const steps = 14
  for (let i = 1; i <= steps; i++) {
    const x = x0 + ((x1 - x0) * i) / steps, y = y0 + ((y1 - y0) * i) / steps
    await page.mouse.move(x, y)
    await page.evaluate(([x, y]) => { const c = document.getElementById('demo-cursor'); c.style.transition = 'none'; c.style.transform = `translate(${x}px, ${y}px)` }, [x, y])
    await wait(28)
  }
  await page.mouse.up()
  await page.evaluate(() => (document.getElementById('demo-cursor').style.transition = 'transform 0.7s cubic-bezier(.4,0,.2,1)'))
  await wait(350)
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
await wait(1200)
await click(page.locator('.menu-row.is-home', { hasText: 'System design' }), 1200)
await frame('build')
await click(page.locator('.menu-row', { hasText: 'Knowledge assistant' }), 300)
// cut the first-run pop-up and the tutor's opening
pause()
const gotIt = page.locator('.first-hint .btn-primary')
await wait(800)
if (await gotIt.count()) await gotIt.click()
await page.locator('.pgroup-head', { hasText: 'Clients' }).first().scrollIntoViewIfNeeded()
await wait(3500)
resume()

// ── place and wire the first parts on camera
await caption('Build the system,|part by part.')
await addPart('Clients', 'Chat app')
await addPart('API servers', 'API server')
await connect('Chat app', 'API server')
await addPart('AI models', 'Large LLM')
await connect('API server', 'Large LLM')
await wait(500)
await frame('placed')

// ── the rest is built off camera
pause()
for (const [g, n] of [['AI models', 'Embedding model'], ['Vector databases', 'Vector database'], ['Object storage', 'Document store'], ['Workers', 'Indexing worker']]) {
  const head = page.locator('.pgroup-head', { hasText: g }).first()
  if (!(await head.locator('.chev.is-open').count())) await head.click()
  await page.locator('.pitem-name', { hasText: new RegExp(`^${n}$`) }).first().click()
  await wait(250)
}
await wait(1200)
for (const [a, b] of [
  ['API server', 'Embedding model'], ['API server', 'Vector database'],
  ['Document store', 'Indexing worker'], ['Indexing worker', 'Embedding model'], ['Indexing worker', 'Vector database'],
]) await connect(a, b)
await wait(4000) // let the tutor settle before the cut
resume()
await frame('wired')
await caption('Run live traffic|through it.')

// ── traffic, then one question step by step
await click(page.locator('.top-actions button', { hasText: 'Run traffic' }), 4000)
await frame('traffic')
await caption('Trace one request|end to end.')
await click(page.locator('.top-actions button', { hasText: 'Trace a question' }), 1500)
const next = page.locator('.step-card .scrub-btn').last()
for (let i = 0; i < 3; i++) {
  await click(next, 1600)
  if (i === 2) await frame('trace')
}
await click(page.locator('.top-actions button', { hasText: 'Exit trace' }), 600)

// ── scale up until it breaks: jump to the company-wide rollout stage
await caption('Scale it up|until it breaks.')
await page.evaluate(() => window.__goStage?.(2))
await wait(1200)
await click(page.locator('.top-actions button', { hasText: 'Run traffic' }), 4500)
await frame('breaks')

// ── a quick look at the Socratic tutor
await click(page.locator('.crumbs button, .crumbs a', { hasText: 'Levels' }).first(), 900)
const back = page.locator('.menu-back')
if (await back.count()) await click(back, 900)
await caption('Learn it with a|Socratic tutor.')
await click(page.locator('.menu-row.is-home', { hasText: 'Socratic tutor' }), 3500)
await frame('tutor')

// ── the tutor in action: its first question, an answer, and its follow-up (the waits for the LLM are cut)
const box = page.locator('.tutor-screen textarea, textarea').first()
const ready = () => page.waitForFunction(() => { const t = document.querySelector('textarea'); return t && !t.disabled }, null, { timeout: 90000 })
await click(page.locator('button', { hasText: /^(Start|Resume) session$/ }), 300)
await caption('')
pause()
await ready()
await wait(500)
resume()
await wait(3500)
await moveTo(box)
await box.click()
await box.pressSequentially('It finds the most relevant chunks of our documents and puts them in the prompt, so the model answers from them.', { delay: 18 })
await wait(400)
await click(page.locator('.btn-primary', { hasText: 'Send' }).first(), 300)
pause()
await ready()
await wait(500)
resume()
await wait(4500)
await frame('tutor-chat')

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
