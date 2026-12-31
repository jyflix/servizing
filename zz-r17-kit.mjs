// Drives my own copy (port 5370) in Hindi and notes every refusal: what the server said, and whether the page shows exactly that.
import { chromium } from '@playwright/test'
import superjson from 'superjson'
export const URL_ = 'http://localhost:5370'
export const PICS = '/tmp/claude-0/s/621598964128/scratchpad/ui/r17/pics'
let browser
export const start = async () => (browser = await chromium.launch())
export const stop = () => browser.close()
export async function arrive(who, { lang = 'hi', geo, size = { width: 390, height: 844 }, locale = 'hi-IN' } = {}) {
  const context = await browser.newContext({ baseURL: URL_, viewport: size, isMobile: size.width < 600, hasTouch: size.width < 600, locale, ...(geo ? { geolocation: geo, permissions: ['geolocation'] } : {}) })
  const parse = async (res, name) => {
    const body = await res.json()
    if (!res.ok()) throw new Error(`${name}: ${body.error?.json?.message ?? res.status()}`)
    return superjson.deserialize(body.result.data)
  }
  const call = async (name, input) => parse(await context.request.post(`/api/trpc/${name}`, { data: superjson.serialize(input ?? null), headers: { origin: URL_ } }), name)
  const read = async (name, input) => parse(await context.request.get(`/api/trpc/${name}?input=${encodeURIComponent(JSON.stringify(superjson.serialize(input ?? null)))}`), name)
  if (who) {
    await call('auth.demoLogin', { persona: who })
    await call('me.update', { lang })
  }
  const page = await context.newPage()
  page.setDefaultTimeout(3500)
  page.setDefaultNavigationTimeout(20_000)
  const said = []
  const crashes = []
  page.on('pageerror', (e) => crashes.push(e.message))
  page.on('response', async (r) => {
    if (r.status() < 400 || !/\/api\//.test(r.url())) return
    try {
      const body = await r.json()
      for (const b of Array.isArray(body) ? body : [body]) {
        const m = b.error?.json?.message ?? b.message
        if (m) said.push({ call: r.url().replace(/^.*\/api\/(trpc\/)?/, '').replace(/\?.*/, ''), status: r.status(), message: m })
      }
    } catch { /* gone */ }
  })
  const open = async (path) => {
    await page.goto(path)
    await page.waitForFunction(() => { const m = document.querySelector('main'); return Boolean(m && m.innerText.trim().length > 15 && !document.querySelector('[aria-busy="true"]')) }, undefined, { polling: 60, timeout: 7000 }).catch(() => {})
    await page.waitForTimeout(250)
  }
  return { who, context, page, call, read, open, said, crashes, close: () => context.close() }
}
/** Every button, field and link that can be seen, for finding out what things are called. */
export const list = async (page) => {
  const out = await page.evaluate(() => {
    const seen = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden' }
    return [...document.querySelectorAll('button, input, textarea, select, a[href], [role=tab], [role=radio], h1, h2')].filter(seen).map((e) => `${e.tagName.toLowerCase()}${e.getAttribute('role') ? `[${e.getAttribute('role')}]` : ''}${e.disabled ? '(off)' : ''} ${(e.getAttribute('aria-label') || e.innerText || e.placeholder || e.id || '').trim().replace(/\s+/g, ' ').slice(0, 90)}`)
  })
  console.log(out.join('\n'))
}
let count = 0
const results = []
/** Runs one case and says what came of it. */
export async function look(name, p, act) {
  p.said.length = 0
  let trouble = null
  try { await act(p.page) } catch (e) { trouble = e.message.split('\n')[0].slice(0, 200) }
  // A toast is gone after a few seconds, so look as soon as the answer is there.
  for (let i = 0; i < 30 && !p.said.length; i++) await p.page.waitForTimeout(80)
  await p.page.waitForTimeout(420)
  const words = [...new Set(p.said.map((s) => s.message))]
  const text = (await p.page.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ')
  const file = `${PICS}/${String(++count).padStart(2, '0')}-${name}.png`
  await p.page.screenshot({ path: file }).catch(() => {})
  const wide = await p.page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth).catch(() => 0)
  const shown = words.filter((w) => text.includes(w.replace(/\s+/g, ' ')))
  // On the page is not yet in sight: it may stand below the fold or under a bar.
  const hidden = await p.page.evaluate((all) => all.filter((w) => {
    const spots = []
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    while (walk.nextNode()) if (walk.currentNode.data.replace(/\s+/g, ' ').includes(w)) spots.push(walk.currentNode)
    return spots.length > 0 && !spots.some((n) => {
      const range = document.createRange(); range.selectNodeContents(n)
      return [...range.getClientRects()].every((r) => {
        if (r.top < 0 || r.bottom > innerHeight || r.left < 0 || r.right > innerWidth) return false
        const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
        return top && (top === n.parentElement || top.contains(n) || n.parentElement.contains(top))
      })
    })
  }), shown).catch(() => [])
  results.push({ name, words, shown: shown.length, trouble })
  console.log(`${trouble ? '!!' : words.length && shown.length === words.length ? 'ok' : words.length ? '??' : '--'} ${name}: ${p.said.map((s) => `[${s.call} ${s.status}] ${s.message}`).join(' | ') || 'nothing was refused'}${words.length && shown.length < words.length ? '  (NOT ON THE PAGE)' : ''}${hidden.length ? '  (OUT OF SIGHT)' : ''}${wide > 1 ? `  (page ${wide}px too wide)` : ''}${trouble ? `  TROUBLE ${trouble}` : ''}`)
  return words
}
export const slide = async (page, name) => {
  const knob = page.getByRole('button', { name })
  await knob.hover()
  const { x, y, width, height } = await knob.boundingBox()
  await page.mouse.down()
  await page.mouse.move(x + width / 2 + page.viewportSize().width, y + height / 2, { steps: 6 })
  await page.mouse.up()
}
export const digits = async (page, code) => { for (const d of code) await page.getByRole('dialog').getByRole('button', { name: d, exact: true }).click() }

/** Somebody else is a moment faster: `act` is done when the page's own request is already on its way. */
export const first = (page, call, act) => page.route(`**/api/trpc/*${call}*`, async (r) => { await act().catch((e) => console.log('     (somebody else)', e.message)); await r.continue() }, { times: 1 })
process.on('uncaughtException', (e) => { console.log('STOPPED', String(e.message).split('\n')[0].slice(0, 200)); process.exit(1) })
process.on('unhandledRejection', (e) => { console.log('STOPPED', String(e?.message ?? e).split('\n')[0].slice(0, 200)); process.exit(1) })
