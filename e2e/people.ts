import { fileURLToPath } from 'node:url'
import superjson from 'superjson'
import { expect, test as base, type Browser, type BrowserContext, type Page } from '@playwright/test'
import { personaById } from '../shared/personas'
import { roleInfo } from '../shared/roles'

export type Who = 'resident' | 'guard' | 'crew' | 'supervisor' | 'helpdesk' | 'accountant' | 'admin' | 'hq'
export const EVERYONE: Who[] = ['resident', 'guard', 'crew', 'supervisor', 'helpdesk', 'accountant', 'admin', 'hq']
export const homeOf = (who: Who): string => roleInfo[personaById(who)!.role].home

const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }
const DESK = { viewport: { width: 1366, height: 860 } }

type Size = 'phone' | 'desk'
export interface Person {
  who: Who | 'stranger'
  page: Page
  context: BrowserContext
  /** Everything that went wrong in this person's browser. Checked empty at the end of every test. */
  trouble: string[]
  /** Changes something through the API as this person, for setting a scene that is not what the test is about. */
  call: <T = unknown>(name: string, input?: unknown) => Promise<T>
  /** Reads something through the API as this person. */
  read: <T = unknown>(name: string, input?: unknown) => Promise<T>
  open: (path: string) => Promise<void>
  /** The server said no, and was meant to. Browsers note every refusal as an error, so this takes that one off the list of trouble. */
  refused: () => Promise<void>
  /** Nobody is signed in here from now on, so being told so is no trouble any more. */
  signedOut: () => void
  /** The next change of this name reaches the server, and its answer never comes back. Resolves once that has happened. */
  loseAnswer: (name: string) => Promise<() => Promise<void>>
  /** The next change of this name reaches the server at once, and its answer is on its way until the returned function is called. */
  holdAnswer: (name: string) => Promise<() => Promise<void>>
  /** Takes this phone's signal away, or gives it back. What its browser notes about that is no trouble. */
  signal: (on: boolean) => Promise<void>
}

/** Things a browser reports that are not faults of ours. */
const HARMLESS = [/vibrate/i, /ResizeObserver loop/i]
/** What a browser notes when it asks for something and nobody is signed in. */
const NOBODY = /the server responded with a status of 401/

/** A phone or a desk with nobody signed in yet. Everything that goes wrong in its browser is written down. */
async function arrive(browser: Browser, baseURL: string, who: Person['who'], size: Size): Promise<Person> {
  const context = await browser.newContext({ baseURL, ...(size === 'phone' ? PHONE : DESK) })
  const call = async <T,>(name: string, input?: unknown): Promise<T> => {
    const res = await context.request.post(`/api/trpc/${name}`, { data: superjson.serialize(input ?? null), headers: { origin: baseURL } })
    const body = await res.json()
    if (!res.ok()) throw new Error(`${name}: ${body.error?.json?.message ?? res.status()}`)
    return superjson.deserialize(body.result.data) as T
  }
  const read = async <T,>(name: string, input?: unknown): Promise<T> => {
    const res = await context.request.get(`/api/trpc/${name}?input=${encodeURIComponent(JSON.stringify(superjson.serialize(input ?? null)))}`)
    const body = await res.json()
    if (!res.ok()) throw new Error(`${name}: ${body.error?.json?.message ?? res.status()}`)
    return superjson.deserialize(body.result.data) as T
  }
  const page = await context.newPage()
  const trouble: string[] = []
  let nobody = who === 'stranger'
  let dead = false
  const note = (text: string) => {
    if (!HARMLESS.some((h) => h.test(text)) && !(nobody && NOBODY.test(text)) && !(dead && /net::/.test(text))) trouble.push(text)
  }
  page.on('pageerror', (e) => note(`crash: ${e.message}`))
  page.on('console', (m) => m.type() === 'error' && note(`console: ${m.text()} ${m.location().url}`))
  page.on('response', (r) => r.status() >= 500 && note(`${r.status()} ${r.url()}`))
  const open = async (path: string) => {
    await page.goto(path)
    await settled(page)
  }
  const refused = async () => {
    const no = () => trouble.findIndex((t) => /Failed to load resource: the server responded with a status of 4\d\d/.test(t))
    await expect.poll(no, { message: 'nothing was refused' }).toBeGreaterThanOrEqual(0)
    trouble.splice(no(), 1)
  }
  const signedOut = () => {
    nobody = true
  }
  const loseAnswer = async (name: string) => {
    let lost = () => {}
    const gone = new Promise<void>((resolve) => (lost = resolve))
    await page.route(`**/api/trpc/${name}`, async (route) => {
      await route.fetch()
      await route.abort('connectionreset')
      lost()
    }, { times: 1 })
    return async () => {
      await gone
      const no = () => trouble.findIndex((t) => /net::ERR_CONNECTION_RESET/.test(t))
      await expect.poll(no).toBeGreaterThanOrEqual(0)
      trouble.splice(no(), 1)
    }
  }
  const holdAnswer = async (name: string) => {
    let arrive = () => {}
    const now = new Promise<void>((resolve) => (arrive = resolve))
    let sent = () => {}
    const done = new Promise<void>((resolve) => (sent = resolve))
    await page.route(`**/api/trpc/${name}`, async (route) => {
      const response = await route.fetch()
      sent()
      await now
      await route.fulfill({ response })
    }, { times: 1 })
    return async () => {
      await done
      const here = page.waitForResponse((r) => r.url().includes(`/api/trpc/${name}`))
      arrive()
      await (await here).finished()
    }
  }
  const signal = async (on: boolean) => {
    dead = true
    // Just before a page is loaded again, the browser tells the old one that it is online. It would use that moment, and its last request would get out.
    await page.evaluate((deaf) => {
      const w = window as Window & { deaf?: (e: Event) => void }
      w.deaf ??= (e) => e.stopImmediatePropagation()
      if (deaf) w.addEventListener('online', w.deaf, true)
      else w.removeEventListener('online', w.deaf, true)
    }, !on)
    await context.setOffline(!on)
    if (on) setTimeout(() => (dead = false), 500)
  }
  return { who, page, context, trouble, call, read, open, refused, signedOut, loseAnswer, holdAnswer, signal }
}

/** Waits until the page has something to say and nothing is loading any more. A page is blank for a moment before its skeleton shows. */
export async function settled(page: Page): Promise<void> {
  const ready = () => {
    const main = document.querySelector('main')
    return Boolean(main && main.innerText.trim().length > 20 && !document.querySelector('[aria-busy="true"]'))
  }
  // Asked inside the page, twenty times a second. `expect` waits longer after every look, which adds up over a hundred pages; here it only says what is missing.
  await page.waitForFunction(ready, undefined, { polling: 50, timeout: 8000 }).catch(() => undefined)
  const main = page.locator('main')
  await expect(main).toBeVisible()
  await expect.poll(async () => (await main.innerText()).trim().length, { message: `${new URL(page.url()).pathname} stays empty`, timeout: 1000 }).toBeGreaterThan(20)
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0, { timeout: 1000 })
}

/** A number no earlier run has used, for things that must be told apart when a test runs twice on the same data. */
export const fresh = (): string => String(Date.now()).slice(-7)

let calls = 0
/** A mobile number nobody has. Sample numbers start with a 5, which no real one does. */
export const newPhone = (): string => `5${String(Date.now() + calls++).slice(-9)}`

/** Any picture will do. This one is part of the app. */
const PICTURE = fileURLToPath(new URL('../web/public/icon-512.png', import.meta.url))

/** Takes a photo with the button of this name, and waits until it is there to be seen. */
export async function addPhoto(page: Page, button: string | RegExp): Promise<void> {
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: button }).click()])
  await chooser.setFiles(PICTURE)
  await expect(page.getByRole('button', { name: /^(Remove photo|फ़ोटो हटाएं)$/ })).toBeVisible()
}

/** Counts the sounds of this phone, from the next page it opens. */
export async function listenIn(page: Page): Promise<() => Promise<number>> {
  await page.addInitScript(() => {
    const w = window as Window & { sounds?: number }
    w.sounds = 0
    const make = AudioContext.prototype.createOscillator
    AudioContext.prototype.createOscillator = function () {
      w.sounds!++
      return make.call(this)
    }
  })
  return () => page.evaluate(() => (window as Window & { sounds?: number }).sounds ?? 0)
}

/** Opens the messages and goes where the newest one with this title leads. */
export async function follow(page: Page, title: string | RegExp): Promise<void> {
  await page.getByRole('button', { name: /^Messages/ }).click()
  await page.getByRole('dialog', { name: 'Messages' }).getByRole('button', { name: title }).first().click()
}

/**
 * Somebody who works here moves into an empty flat as well, and so has two roles. The app stays on the one it was on.
 * `leave` takes the flat away again and puts them back to work, for the tests that come after.
 */
export async function movesIn(admin: Person, who: Person): Promise<{ flat: string; home: string; leave: () => Promise<void> }> {
  const { user, active } = await who.read<{ user: { name: string; phone: string }; active: { id: string } }>('me.get')
  const flat = (await admin.read<{ id: string; label: string; occupancy: string; primary: unknown }[]>('people.flats')).find((f) => f.occupancy === 'vacant' && !f.primary)!
  const { id } = await admin.call<{ id: string }>('people.addResident', { unitId: flat.id, name: user.name, phone: user.phone, relation: 'owner' })
  const { hats } = await who.read<{ hats: { id: string; role: string }[] }>('me.get')
  const leave = async () => {
    await who.call('me.switchTo', { membershipId: active.id })
    await admin.call('people.moveOut', { unitId: flat.id, residentIds: [id] })
  }
  return { flat: flat.label, home: hats.find((h) => h.role === 'resident')!.id, leave }
}

/** The guard rings a flat about a delivery: what it is, who sent it, the tower, the window. */
export async function ringFlat(guard: Page, flat: string, company: string): Promise<void> {
  await guard.getByRole('button', { name: 'Delivery', exact: true }).click()
  await guard.getByRole('button', { name: company }).click()
  await guard.getByRole('tab', { name: flat.split('-')[0]!, exact: true }).click()
  await guard.getByRole('button', { name: new RegExp(`^${flat},`) }).click()
  await guard.getByRole('button', { name: `Ring ${flat}` }).click()
}

export const sosButton = (page: Page) => page.getByRole('button', { name: 'Press and hold to call for help' })
/** Holds the SOS button until the seconds begin to run. */
export async function press(page: Page): Promise<void> {
  await expect(sosButton(page)).toBeVisible()
  const box = (await sosButton(page).boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await expect(page.getByText('Calling for help in')).toBeVisible()
  await page.mouse.up()
}
/** Every alert that is still open is closed: by a test that is done, and before one that counts. */
export async function closeAll(guard: Person): Promise<void> {
  const { alerts } = await guard.read<{ alerts: { id: string }[] }>('care.active')
  for (const a of alerts) await guard.call('care.resolveSos', { alertId: a.id, outcome: 'Person is safe' })
}

/** Pulls a slider all the way to the other side, as a thumb does. */
export async function slide(page: Page, name: string | RegExp): Promise<void> {
  const knob = page.getByRole('button', { name })
  // Waits until it has come to rest under the pointer.
  await knob.hover()
  const { x, y, width, height } = (await knob.boundingBox())!
  await page.mouse.down()
  await page.mouse.move(x + width / 2 + page.viewportSize()!.width, y + height / 2, { steps: 6 })
  await page.mouse.up()
}

const OFFICE: Who[] = ['helpdesk', 'accountant', 'admin', 'hq']

/** Where the phone at the gate keeps which answers of flats have been read on it. */
const READ_AT_GATE = 'gate-dealt-with'

export const test = base.extend<{
  /** Signs in as one of the people of the sample society, on the kind of screen they use. In English, because that is what the tests look for. */
  as: (who: Who, size?: Size, lang?: 'en' | 'hi') => Promise<Person>
  /** Somebody the app has never seen. */
  stranger: (size?: Size) => Promise<Person>
  everyone: Person[]
}>({
  // eslint-disable-next-line no-empty-pattern -- Playwright reads from this pattern that nothing else is needed first
  everyone: async ({}, use) => {
    const people: Person[] = []
    await use(people)
    const trouble = people.flatMap((p) => p.trouble.map((t) => `${p.who}: ${t}`))
    for (const p of people) await p.context.close()
    expect(trouble, 'errors in the browser').toEqual([])
  },
  as: async ({ browser, baseURL, everyone }, use) => {
    const began = Date.now()
    await use(async (who, size = OFFICE.includes(who) ? 'desk' : 'phone', lang = 'en') => {
      const person = await arrive(browser, baseURL!, who, size)
      everyone.push(person)
      await person.call('auth.demoLogin', { persona: who })
      await person.call('me.update', { lang })
      if (who === 'guard') {
        // It is the same phone in every test. What flats have said in the ones before was read on it, and a refusal does not fill its screen once more.
        const { waiting } = await person.read<{ waiting: { id: string; decidedAt: Date | null }[] }>('gate.board')
        const read = JSON.stringify(Object.fromEntries(waiting.filter((v) => v.decidedAt && v.decidedAt.getTime() < began).map((v) => [v.id, began])))
        await person.context.addInitScript(([key, value]) => localStorage.getItem(key) ?? localStorage.setItem(key, value), [READ_AT_GATE, read] as const)
      }
      return person
    })
  },
  stranger: async ({ browser, baseURL, everyone }, use) => {
    await use(async (size = 'phone') => {
      const person = await arrive(browser, baseURL!, 'stranger', size)
      everyone.push(person)
      return person
    })
  },
})
export { expect }
