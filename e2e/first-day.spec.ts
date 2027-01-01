import { spawn, type ChildProcess } from 'node:child_process'
import { createServer, type Server } from 'node:http'
import type { Browser, BrowserContext, Page } from '@playwright/test'
import { expect, follow, ringFlat, test } from './people'

/** Servers of their own: no sample data, nobody in them. The way every real installation begins. */
const PORT = Number(process.env.E2E_PORT ?? 8797) + 1
const URL_ = `http://localhost:${PORT}`
const KEY = 'the-first-key'
let server: ChildProcess | undefined

async function start(more: Record<string, string> = {}) {
  server = spawn(process.execPath, [process.env.E2E_SERVER ?? 'dist/server/index.mjs'], {
    env: { PATH: process.env.PATH, NODE_ENV: 'production', PORT: String(PORT), APP_URL: URL_, DEMO: '0', DATA_DIR: 'memory:', SETUP_KEY: KEY, ...more },
    stdio: ['ignore', 'ignore', 'inherit'],
  })
  await expect.poll(() => fetch(`${URL_}/api/health`).then((r) => r.ok, () => false), { timeout: 60_000 }).toBe(true)
}
test.afterEach(async () => {
  const gone = server && new Promise((done) => server!.once('exit', done))
  server?.kill()
  await gone
  server = undefined
})

const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }
const DESK = { viewport: { width: 1366, height: 860 } }

/** The address in a text to be sent on WhatsApp, or on a card with a code to scan. */
const linkIn = async (page: Page) => /https?:\/\/\S+\/join\/\w+/.exec(await page.locator('main, dialog[open]').last().innerText())![0]

/** Somebody opens their joining link and says that it is them. */
async function come(browser: Browser, link: string, size: typeof PHONE | typeof DESK) {
  const page = await (await browser.newContext({ baseURL: URL_, ...size })).newPage()
  await page.goto(link)
  await page.getByRole('button', { name: 'Yes, that is me' }).click()
  return page
}
async function choosePin(page: Page) {
  const pin = page.getByRole('dialog', { name: 'Your PIN' })
  for (const ask of ['Choose a PIN', 'Type it once more']) {
    await pin.getByLabel(ask).click()
    await page.keyboard.type('4826')
  }
  await expect(pin).toBeHidden()
}
/** And chooses a PIN. */
async function join(browser: Browser, link: string, size: typeof PHONE | typeof DESK) {
  const page = await come(browser, link, size)
  await choosePin(page)
  return page
}
/** What the pages do is not always what a journey is about. This asks the server itself, as whoever is signed in there. */
const asking = (office: BrowserContext, headers: Record<string, string> = {}) =>
  async function call<T>(name: string, json: unknown): Promise<T> {
    const res = await office.request.post(`/api/trpc/${name}`, { data: { json }, headers: { origin: URL_, ...headers } })
    if (!res.ok()) throw new Error(`${name}: ${await res.text()}`)
    return (await res.json()).result.data.json
  }

test('an empty installation becomes a society with a guard, a family and its first visitor', async ({ browser }) => {
  test.setTimeout(120_000)
  await start()
  const owner = await (await browser.newContext({ baseURL: URL_, ...DESK })).newPage()

  await test.step('the setup key makes the head office, and only the right one does', async () => {
    await owner.goto('/')
    await owner.getByLabel('Setup key').fill('a-guess')
    await owner.getByLabel('Company name').fill('Saral Homes')
    await owner.getByLabel('Your name').fill('Anita Rao')
    await owner.getByLabel('Your mobile number').fill('5000000001')
    await owner.getByLabel('Choose a 4-digit PIN').fill('4826')
    await owner.getByRole('button', { name: 'Create head office' }).click()
    await expect(owner.getByText('That setup key is not right.')).toBeVisible()
    await owner.getByLabel('Setup key').fill(KEY)
    await owner.getByRole('button', { name: 'Create head office' }).click()
    await expect(owner.getByRole('heading', { name: 'Your first society goes here' })).toBeVisible()
  })

  const adminLink = await test.step('head office draws the society and gets a link for its admin', async () => {
    await owner.getByRole('link', { name: 'Set up a society' }).click()
    await owner.getByLabel('Name', { exact: true }).fill('Neem Court')
    await owner.getByRole('radiogroup', { name: 'Tree' }).getByRole('radio').first().click()
    await owner.getByLabel('City').fill('Jaipur')
    await owner.getByLabel('State').selectOption('Rajasthan')
    await owner.getByRole('button', { name: 'Now the towers' }).click()
    for (const [field, value] of [['How many towers', '1'], ['Floors', '4'], ['Flats on a floor', '2'], ['Area of a flat', '1100']] as const) await owner.getByLabel(field, { exact: true }).fill(value)
    await owner.getByRole('radio', { name: '2 BHK' }).or(owner.getByRole('button', { name: '2 BHK' })).click()
    await owner.getByRole('button', { name: 'Now the admin' }).click()
    await owner.getByLabel('Mobile number').fill('5000000002')
    await owner.getByLabel('Name', { exact: true }).fill('Asha Verma')
    await owner.getByRole('button', { name: 'Check it all' }).click()
    await owner.getByRole('button', { name: 'Create Neem Court' }).click()
    await expect(owner.getByRole('heading', { name: 'Neem Court is on the map' })).toBeVisible()
    return linkIn(owner)
  })

  const admin = await join(browser, adminLink, DESK)
  await expect(admin.getByRole('heading', { name: /things left before Neem Court can open/ })).toBeVisible()

  await test.step('the admin pastes the families from a sheet', async () => {
    await admin.goto('/admin/people')
    await admin.getByRole('link', { name: 'Import a sheet' }).or(admin.getByRole('button', { name: 'Import a sheet' })).click()
    const sheet = ['Flat\tName\tMobile\tType', '101 A\tMeera Kapoor\t50000 00021\tOwner', 'A-901\tNobody Here\t5000000022\tOwner'].join('\n')
    await admin.locator('textarea').first().evaluate((field, text) => {
      const clipboardData = new DataTransfer()
      clipboardData.setData('text/plain', text)
      field.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }))
    }, sheet)
    await expect(admin.getByText('There is no flat A-901')).toBeVisible()
    await admin.getByRole('button', { name: /^Add 1 person/ }).click()
    await expect(admin.getByText('1 person added to 1 flat')).toBeVisible()
  })

  const guardLink = await test.step('and adds a guard', async () => {
    await admin.goto('/admin/team')
    await admin.getByRole('button', { name: 'Add someone' }).click()
    const form = admin.getByRole('dialog', { name: 'Add someone to the team' })
    await form.getByLabel('Full name').fill('Ram Singh')
    await form.getByLabel('Mobile number').fill('5000000011')
    await form.getByRole('button', { name: 'Add to the team' }).click()
    await expect(admin.getByRole('dialog', { name: 'Ram is on the team' })).toBeVisible()
    return linkIn(admin)
  })
  const gate = await join(browser, guardLink, PHONE)

  await test.step('head office opens it', async () => {
    await owner.goto('/hq')
    await owner.getByRole('button', { name: 'Open it to residents' }).click()
    await owner.getByRole('dialog').getByRole('button', { name: 'Open it', exact: true }).click()
    await expect(owner.getByRole('button', { name: 'Open it to residents' })).toBeHidden()
  })

  await admin.goto('/admin/people')
  await admin.getByText('Meera Kapoor').first().click()
  await admin.getByRole('button', { name: 'Joining link' }).click()
  await expect(admin.getByRole('dialog', { name: 'Send this to Meera' })).toBeVisible()
  const phone = await join(browser, await linkIn(admin), PHONE)

  await test.step('the first visitor is rung up, answered and let in', async () => {
    await ringFlat(gate, 'A-101', 'Amazon')
    await phone.getByRole('dialog').getByRole('button', { name: 'Let in' }).click()
    await expect(gate.getByText('Meera answered').or(gate.getByText('Meera says yes')).first()).toBeVisible()
  })

  await test.step('head office does not stay alone, and takes off again whoever leaves', async () => {
    await owner.goto('/hq/people')
    const alone = owner.getByRole('heading', { name: 'Only you can open head office' })
    await expect(alone).toBeVisible()
    await owner.getByRole('button', { name: 'Add a colleague' }).click()
    const form = owner.getByRole('dialog', { name: 'Someone for head office' })
    await form.getByLabel('Mobile number').fill('5000000003')
    await form.getByLabel('Name', { exact: true }).fill('Ravi Menon')
    await form.getByRole('button', { name: 'Add to head office' }).click()
    await expect(owner.getByRole('dialog', { name: 'Ravi is at head office now' })).toBeVisible()
    const colleague = await join(browser, await linkIn(owner), PHONE)
    await owner.getByRole('button', { name: 'Done' }).click()
    await expect(alone).toBeHidden()
    await colleague.goto('/hq/people')
    await expect(colleague.getByRole('button', { name: /^Anita Rao/ })).toBeVisible()
    await expect(colleague.getByText('Head office, you')).toBeVisible()

    await owner.getByRole('button', { name: /^Ravi Menon/ }).click()
    await owner.getByRole('button', { name: /^Take them off head office/ }).click()
    await owner.getByRole('dialog', { name: 'Take Ravi Menon off head office?' }).getByRole('button', { name: 'Take them off' }).click()
    await expect(alone).toBeVisible()
    await expect(colleague.getByLabel('Mobile number')).toBeVisible()
  })
})

test('where no codes are sent, neither signing out nor a second role shuts anybody out', async ({ browser }) => {
  await start()
  const office = await browser.newContext({ baseURL: URL_, ...DESK })
  const { societyId, admin } = await test.step('a builder with one society', async () => {
    await asking(office)('auth.setup', { setupKey: KEY, orgName: 'Saral Homes', name: 'Anita Rao', phone: '5000000001', pin: '4826' })
    return asking(office)<{ societyId: string; admin: { token: string } }>('org.createSociety', {
      name: 'Neem Court', code: 'NEE', kind: 'family', tree: 'neem', city: 'Jaipur', state: 'Rajasthan',
      towers: [{ name: 'A', floors: 4, perFloor: 2, layout: '2 BHK', area: 1100 }], admin: { name: 'Asha Verma', phone: '5000000002' },
    })
  })
  const call = asking(office, { 'x-society': societyId })
  const flats = await (await office.request.get(`/api/trpc/people.flats?input=${encodeURIComponent('{"json":{}}')}`, { headers: { 'x-society': societyId } })).text()
  const [hisFlat, hers] = [...flats.matchAll(/"id":"(unt_\w+)"/g)].map((m) => m[1]!)
  const ram = { name: 'Ram Singh', phone: '5000000011' }
  const { id, token } = await call<{ id: string; token: string }>('team.invite', { ...ram, role: 'guard' })
  const first = await come(browser, `${URL_}/join/${token}`, PHONE)
  const pin = first.getByRole('dialog', { name: 'Your PIN' })
  await pin.getByRole('button', { name: 'Close' }).click()
  await expect(pin).toBeHidden()

  await test.step('a guard who never chose a PIN hears what signing out would mean', async () => {
    await first.getByRole('button', { name: 'Your account' }).click()
    await first.getByRole('button', { name: 'Sign out', exact: true }).click()
    const ask = first.getByRole('dialog', { name: 'You have no PIN yet' })
    await expect(ask).toContainText('Only a new joining link from the office would let you in again.')
    await ask.getByRole('button', { name: 'Go back' }).click()
  })

  await test.step('he moves in as well, and what he came in with is for the gate alone', async () => {
    await call('people.addResident', { ...ram, unitId: hisFlat, relation: 'owner' })
    await first.reload()
    await first.getByRole('button', { name: 'Your account' }).click()
    await first.getByRole('button', { name: /^Set a 4-digit PIN/ }).click()
    await expect(first.getByText('Your joining link was for one role only. Ask the office for a new one that opens everything you do.')).toBeVisible()
  })

  await test.step('a new link from the office opens both, and then he can choose one', async () => {
    const { token: again } = await call<{ token: string }>('team.reinvite', { id })
    const second = await join(browser, `${URL_}/join/${again}`, PHONE)
    await expect(first.getByLabel('Mobile number')).toBeVisible()
    await second.getByRole('button', { name: 'Your account' }).click()
    await second.getByRole('button', { name: /^Neem Court\s*Resident/ }).click()
    await expect(second.getByRole('link', { name: 'Bills' })).toBeVisible()
    await second.getByRole('button', { name: 'Your account' }).click()
    await second.getByRole('button', { name: 'Sign out', exact: true }).click()
    await second.getByLabel('Mobile number').fill(ram.phone)
    await expect(second.getByRole('button', { name: /PIN/ }).first()).toBeVisible()
  })

  await test.step('a family adds somebody, the office hears that they need a link and sends it, and they are in', async () => {
    const meera = await call<{ id: string }>('people.addResident', { name: 'Meera Rao', phone: '5000000021', unitId: hers, relation: 'owner' })
    const home = await join(browser, `${URL_}/join/${(await call<{ token: string }>('people.inviteResident', { residentId: meera.id })).token}`, PHONE)
    await home.goto('/resident/home')
    await home.getByRole('button', { name: 'Add', exact: true }).first().click()
    const sheet = home.getByRole('dialog')
    await sheet.getByLabel('Their name').fill('Dev Rao')
    await sheet.getByLabel(/^Their mobile number/).fill('5000000022')
    await sheet.getByRole('button', { name: /^Add to / }).click()
    await expect(home.getByRole('dialog', { name: 'Dev is added' })).toContainText('The office has been told, and sends Dev a joining link.')

    const desk = await join(browser, `${URL_}/join/${admin.token}`, DESK)
    await follow(desk, /^Dev Rao needs a joining link/)
    await desk.getByRole('button', { name: 'Joining link' }).click()
    await expect(desk.getByRole('dialog', { name: 'Send this to Dev' })).toBeVisible()
    const dev = await join(browser, await linkIn(desk), PHONE)
    await dev.goto('/resident/home')
    await expect(dev.getByText('Dev Rao (you)')).toBeVisible()
  })
})

test('a stranger signs in with a code from an SMS, names a flat in their own way, and is in when the office says yes', async ({ browser }) => {
  test.setTimeout(120_000)
  // Stands in for the SMS service, and keeps what it was asked to send.
  const sent: { phone: string; code: string }[] = []
  const sms: Server = createServer((req, res) => {
    let body = ''
    req.on('data', (part) => (body += part))
    req.on('end', () => {
      sent.push(JSON.parse(body))
      res.end('ok')
    })
  }).listen(PORT + 1, '127.0.0.1')
  try {
    await start({ SMS_PROVIDER: 'webhook', SMS_WEBHOOK_URL: `http://127.0.0.1:${PORT + 1}/send` })
    const codeFor = async (phone: string) => {
      await expect.poll(() => sent.some((s) => s.phone.endsWith(phone))).toBe(true)
      return sent.findLast((s) => s.phone.endsWith(phone))!.code
    }
    const office = await browser.newContext({ baseURL: URL_, ...DESK })
    const call = asking(office)
    // The same person runs head office and the society, which is how a small builder begins.
    const owner = '5000000001'
    await call('auth.setup', { setupKey: KEY, orgName: 'Saral Homes', name: 'Anita Rao', phone: owner, pin: '4826' })
    const { societyId } = await call<{ societyId: string }>('org.createSociety', {
      name: 'Neem Court', code: 'NEE', kind: 'family', tree: 'neem', city: 'Jaipur', state: 'Rajasthan',
      towers: [{ name: 'A', floors: 4, perFloor: 2, layout: '2 BHK', area: 1100 }], admin: { name: 'Anita Rao', phone: owner },
    })
    await call('org.goLive', { societyId })

    const phone = await (await browser.newContext({ baseURL: URL_, ...PHONE })).newPage()
    await phone.goto('/')
    // Sample numbers begin with a 5 and are never sent anything. This one is ordinary, and goes no further than the stand-in.
    await phone.getByLabel('Mobile number').fill('90000 00031')
    await phone.getByRole('button', { name: 'Send me a code' }).click()
    const code = await codeFor('9000000031')
    await phone.getByLabel('Code').click()
    await phone.keyboard.type(code === '111111' ? '222222' : '111111')
    await expect(phone.getByText('That code is not right.')).toBeVisible()
    await phone.getByLabel('Code').click()
    await phone.keyboard.type(code)
    await phone.getByPlaceholder('Society name').fill('neem')
    await phone.getByRole('button', { name: /^Neem Court/ }).click()
    await phone.getByLabel('Flat number').fill('flat 301 a')
    await phone.getByLabel('Your name').fill('Nisha Batra')
    await phone.getByRole('button', { name: 'Ask to join' }).click()
    await expect(phone.getByText('A-301').first()).toBeVisible()

    const desk = await office.newPage()
    await desk.goto(`/hq/society/${societyId}/requests`)
    await desk.getByRole('article').filter({ hasText: 'Nisha Batra' }).getByRole('button', { name: 'Approve' }).click()
    // Nobody touches the phone: it moves on by itself.
    await expect(phone.getByRole('link', { name: 'Bills' })).toBeVisible()
    await expect(phone.getByText('A-301').first()).toBeVisible()
  } finally {
    sms.close()
  }
})
