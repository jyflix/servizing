// Takes the pictures in the README from a running copy with sample data.
//   npm run build && DEMO=1 DATA_DIR=/tmp/pictures PORT=8900 npm start
//   node scripts/pictures.mjs --url http://localhost:8900 --out docs/pictures
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from '@playwright/test'

const args = Object.fromEntries(process.argv.slice(2).join(' ').split('--').filter(Boolean).map((a) => { const [k, ...v] = a.trim().split(' '); return [k, v.join(' ')] }))
const url = args.url ?? 'http://localhost:8787'
const out = args.out ?? 'docs/pictures'
const only = args.only?.split(',')
mkdirSync(out, { recursive: true })

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }
const DESK = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 }

/** Somebody signed in, on a phone or at a desk. */
async function seat(persona, device, lang = 'en') {
  const context = await browser.newContext(device)
  const call = async (name, json) => {
    const r = await context.request.post(`${url}/api/trpc/${name}`, { data: { json }, headers: { origin: url } })
    if (!r.ok()) throw new Error(`${name}: ${(await r.text()).slice(0, 300)}`)
  }
  await call('auth.demoLogin', { persona })
  await call('me.update', { lang })
  const page = await context.newPage()
  return {
    page,
    async open(path) {
      await page.goto(url + path)
      await page.waitForFunction(() => document.querySelector('main') && !document.querySelector('[aria-busy="true"]'), null, { timeout: 20_000 })
      await page.waitForTimeout(1600)
      return page
    },
    shot: () => page.screenshot(),
  }
}

/** Phones side by side, or one screen, on the app's own paper. */
async function lay(name, shots, desk = false) {
  const page = await browser.newPage({ viewport: { width: desk ? 1320 : shots.length * 330 + 60, height: 900 } })
  const width = desk ? 1240 : 286
  const frame = desk ? 'border-radius:18px;box-shadow:0 0 0 8px #10171a,0 24px 50px -20px rgb(10 18 14/.45)' : 'border-radius:38px;box-shadow:0 0 0 8px #10171a,0 24px 50px -20px rgb(10 18 14/.45)'
  await page.setContent(`<body style="margin:0;background:#cfd8cd"><div id="sheet" style="display:flex;justify-content:center;gap:44px;padding:44px 40px 56px">${shots.map((s) => `<img style="display:block;width:${width}px;${frame}" src="data:image/png;base64,${s.toString('base64')}">`).join('')}</div></body>`)
  writeFileSync(join(out, `${name}.png`), await page.locator('#sheet').screenshot())
  await page.close()
  console.log(name)
}
const wanted = (name) => !only || only.includes(name)

if (wanted('gate')) {
  const guard = await seat('guard', PHONE)
  const resident = await seat('resident', PHONE)
  await resident.open('/resident')
  const post = await guard.open('/guard')
  const [tower, flat] = ['B', 'B-904']
  await post.getByRole('button', { name: 'Delivery' }).click()
  await post.getByRole('button', { name: 'Swiggy' }).click()
  await post.getByRole('tab', { name: tower, exact: true }).click()
  await post.getByRole('button', { name: new RegExp(`^${flat},`) }).click()
  await post.getByRole('button', { name: `Ring ${flat}` }).click()
  const ring = resident.page.getByRole('dialog', { name: 'Someone is at the gate' })
  await ring.waitFor()
  await resident.page.waitForTimeout(2200)
  const shots = [await guard.shot(), await resident.shot()]
  await ring.getByRole('button', { name: 'Let in' }).click()
  await post.getByRole('dialog', { name: 'Let in' }).waitFor()
  await post.waitForTimeout(1400)
  shots.push(await guard.shot())
  await post.getByRole('button', { name: 'Open the gate' }).click()
  await lay('gate', shots)
}
if (wanted('sos')) {
  const guard = await seat('guard', PHONE)
  const resident = await seat('resident', PHONE)
  await guard.open('/guard')
  const page = await resident.open('/resident/sos')
  const shots = [await resident.shot()]
  const box = await page.getByRole('button', { name: 'Press and hold to call for help' }).boundingBox()
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.getByText('Calling for help in').waitFor()
  await page.mouse.up()
  await page.getByRole('radio', { name: 'Medical' }).click()
  const alarm = guard.page.getByRole('dialog', { name: 'SOS' })
  await alarm.waitFor({ timeout: 15_000 })
  await guard.page.waitForTimeout(1800)
  shots.push(await guard.shot())
  await alarm.getByRole('button', { name: 'I am going' }).click()
  await page.getByRole('heading', { name: 'is coming' }).waitFor()
  await page.waitForTimeout(1800)
  shots.push(await resident.shot())
  await lay('sos', shots)
  // Otherwise it stands on top of every picture that comes after this one.
  await page.getByRole('button', { name: 'I am safe' }).click()
  await page.getByRole('heading', { name: 'is coming' }).waitFor({ state: 'hidden' })
}
if (wanted('resident')) {
  const r = await seat('resident', PHONE)
  const shots = []
  for (const path of ['/resident', '/resident/complaints', '/resident/bills', '/resident/society']) {
    await r.open(path)
    shots.push(await r.shot())
  }
  await lay('resident', shots)
}
if (wanted('crew')) {
  const c = await seat('crew', PHONE, 'hi')
  const shots = []
  const page = await c.open('/crew')
  shots.push(await c.shot())
  await page.locator('main a[href*="/crew/jobs/"], main a[href*="/crew/complaints/"]').first().click()
  await page.waitForTimeout(2200)
  shots.push(await c.shot())
  await c.open('/crew/upkeep')
  shots.push(await c.shot())
  await c.open('/crew/duty')
  shots.push(await c.shot())
  await lay('crew', shots)
}
for (const [name, persona, path] of [['admin', 'admin', '/admin'], ['board', 'supervisor', '/supervisor/complaints'], ['accounts', 'accountant', '/accounts'], ['head-office', 'hq', '/hq']]) {
  if (!wanted(name)) continue
  const d = await seat(persona, DESK)
  await d.open(path)
  await d.page.waitForTimeout(1500)
  await lay(name, [await d.shot()], true)
}
await browser.close()
