// Makes public/og-image.png, the picture shown when the link is shared (1200×630), from the live start screen.
// Needs the dev server running. Usage: node scripts/make-og-image.mjs [url]
import { chromium } from 'playwright'

const URL = process.argv[2] ?? 'http://localhost:5179/'
const browser = await chromium.launch({ channel: 'chrome' })
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 2 })
await page.goto(URL)
await page.evaluate(() => sessionStorage.clear())
await page.goto(URL)
await page.waitForTimeout(3500) // let the glass logo render
await page.screenshot({ path: 'public/og-image.png', scale: 'css' })
await browser.close()
console.log('saved public/og-image.png')
