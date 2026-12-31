// Takes a picture of any page as any sample person, for checking work by eye.
//   node scripts/shot.mjs --as resident --path /resident/bills --out bills.png [--desk] [--dark] [--full] [--hi] [--wait 800] [--url http://localhost:5173]
// Prints console errors and failed requests, and exits with 1 if there were any.
import { chromium } from '@playwright/test'

const args = Object.fromEntries(process.argv.slice(2).join(' ').split('--').filter(Boolean).map((a) => { const [k, ...v] = a.trim().split(' '); return [k, v.join(' ') || true] }))
const url = args.url ?? process.env.WEB_URL ?? `http://localhost:${process.env.WEB_PORT ?? 5173}`
const [width, height] = args.size ? args.size.split('x').map(Number) : args.desk ? [1366, 860] : [390, 844]
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
const context = await browser.newContext({ viewport: { width, height }, colorScheme: args.dark ? 'dark' : 'light', isMobile: !args.desk && !args.size, hasTouch: !args.desk })
const page = await context.newPage()
const problems = []
page.on('console', (m) => m.type() === 'error' && problems.push(`console: ${m.text().slice(0, 300)}`))
page.on('pageerror', (e) => problems.push(`crash: ${e.message.slice(0, 500)}`))
page.on('response', (r) => r.status() >= 400 && problems.push(`${r.status()} ${r.url().replace(url, '').slice(0, 160)}`))
const call = async (name, input) => {
  const r = await context.request.post(`${url}/api/trpc/${name}`, { data: { json: input }, headers: { origin: url } })
  if (!r.ok()) throw new Error(`${name}: ${(await r.text()).slice(0, 300)}`)
}
if (args.as) await call('auth.demoLogin', { persona: args.as })
if (args.as && args.hi) await call('me.update', { lang: 'hi' })
await page.goto(url + (args.path ?? '/'))
await page.waitForTimeout(Number(args.wait ?? 1100))
await page.screenshot({ path: args.out ?? 'shot.png', fullPage: Boolean(args.full) })
if (args.as && args.hi) await call('me.update', { lang: 'en' })
const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
if (wide > 1) problems.push(`the page is ${wide}px wider than the screen`)
await browser.close()
if (problems.length) {
  console.log([...new Set(problems)].join('\n'))
  process.exitCode = 1
}
