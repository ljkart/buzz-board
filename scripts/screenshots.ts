// Takes the README screenshots from the demo edition, so no real timeline is ever shown.
// Run the app first (npm run dev), then: npm run screenshots
import { chromium } from 'playwright-core'
import type { Page } from 'playwright-core'

const BASE = process.env.BUZZ_BOARD_URL ?? 'http://localhost:5173'
const OUT = new URL('../docs/screenshots/', import.meta.url).pathname

const browser = await chromium.launch({ channel: 'chrome', headless: true })

async function shoot(
  name: string,
  size: { width: number; height: number },
  scheme: 'light' | 'dark',
  prepare?: (page: Page) => Promise<void>,
) {
  const context = await browser.newContext({ viewport: size, deviceScaleFactor: 2, colorScheme: scheme, reducedMotion: 'reduce' })
  const page = await context.newPage()
  await page.goto(`${BASE}/?demo=1`, { waitUntil: 'networkidle' })
  await page.evaluate(() => document.fonts.ready)
  if (prepare) await prepare(page)
  await page.waitForTimeout(400)
  await page.screenshot({ path: `${OUT}${name}.png` })
  await context.close()
  console.log(`${name}.png`)
}

const laptop = { width: 1440, height: 900 }
const phone = { width: 390, height: 844 }
const openLead = async (page: Page) => {
  await page.locator('.story__toggle').first().click()
  await page.locator('dialog[open]').waitFor()
}

await shoot('front-page-light', laptop, 'light')
await shoot('front-page-dark', laptop, 'dark')
await shoot('story-light', laptop, 'light', openLead)
await shoot('phone-front-page', phone, 'light')
await shoot('phone-story', phone, 'dark', openLead)

await browser.close()
