import superjson from 'superjson'
import { expect, test as base, type Browser, type BrowserContext, type Page } from '@playwright/test'
import { personaById } from '../shared/personas'
import { roleInfo } from '../shared/roles'

export type Who = 'resident' | 'guard' | 'crew' | 'supervisor' | 'helpdesk' | 'accountant' | 'admin' | 'hq'
export const EVERYONE: Who[] = ['resident', 'guard', 'crew', 'supervisor', 'helpdesk', 'accountant', 'admin', 'hq']
export const homeOf = (who: Who): string => roleInfo[personaById(who)!.role].home

const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }
const DESK = { viewport: { width: 1366, height: 860 } }

export interface Person {
  who: Who
  page: Page
  context: BrowserContext
  /** Everything that went wrong in this person's browser. Checked empty at the end of every test. */
  trouble: string[]
  /** Changes something through the API as this person, for setting a scene that is not what the test is about. */
  call: <T = unknown>(name: string, input?: unknown) => Promise<T>
  /** Reads something through the API as this person. */
  read: <T = unknown>(name: string, input?: unknown) => Promise<T>
  open: (path: string) => Promise<void>
}

/** Things a browser reports that are not faults of ours. */
const HARMLESS = [/vibrate/i, /ResizeObserver loop/i]

async function signIn(browser: Browser, baseURL: string, who: Who, size: 'phone' | 'desk'): Promise<Person> {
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
  await call('auth.demoLogin', { persona: who })
  // The guard and the crew start in Hindi. The words these tests look for are English.
  await call('me.update', { lang: 'en' })
  const page = await context.newPage()
  const trouble: string[] = []
  const note = (text: string) => {
    if (!HARMLESS.some((h) => h.test(text))) trouble.push(text)
  }
  page.on('pageerror', (e) => note(`crash: ${e.message}`))
  page.on('console', (m) => m.type() === 'error' && note(`console: ${m.text()}`))
  page.on('response', (r) => r.status() >= 500 && note(`${r.status()} ${r.url()}`))
  const open = async (path: string) => {
    await page.goto(path.startsWith('/') ? path : `${homeOf(who)}/${path}`)
    await settled(page)
  }
  return { who, page, context, trouble, call, read, open }
}

/** Waits until the page has something to say and nothing is loading any more. A page is blank for a moment before its skeleton shows. */
export async function settled(page: Page): Promise<void> {
  const main = page.locator('main')
  await expect(main).toBeVisible()
  await expect.poll(async () => (await main.innerText()).trim().length, { message: `${new URL(page.url()).pathname} stays empty` }).toBeGreaterThan(20)
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0)
}

export const test = base.extend<{ as: (who: Who, size?: 'phone' | 'desk') => Promise<Person> }>({
  as: async ({ browser, baseURL }, use) => {
    const people: Person[] = []
    await use(async (who, size = ['helpdesk', 'accountant', 'admin', 'hq'].includes(who) ? 'desk' : 'phone') => {
      const person = await signIn(browser, baseURL!, who, size)
      people.push(person)
      return person
    })
    const trouble = people.flatMap((p) => p.trouble.map((t) => `${p.who}: ${t}`))
    for (const p of people) await p.context.close()
    expect(trouble, 'errors in the browser').toEqual([])
  },
})
export { expect }
