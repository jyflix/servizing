import type { Page } from '@playwright/test'
import { expect, test } from './people'

/** The name of whatever has the focus, as it would be read out. Empty when the focus is nowhere. */
const focused = (page: Page) =>
  page.evaluate(() => {
    const at = document.activeElement as HTMLInputElement | null
    if (!at || at === document.body) return ''
    return (at.getAttribute('aria-label') || at.labels?.[0]?.innerText || at.innerText || '').replace(/\s+/g, ' ').trim()
  })

/** Goes on with one key until the focus is on something with this name. */
async function walk(page: Page, name: RegExp, key = 'Tab', most = 60): Promise<void> {
  for (let i = 0; i < most && !name.test(await focused(page)); i++) await page.keyboard.press(key)
  expect(await focused(page), `never got there with ${key}`).toMatch(name)
}

async function choose(page: Page, name: RegExp, key = 'Enter'): Promise<void> {
  await walk(page, name)
  await page.keyboard.press(key)
}

/** A panel that comes up by itself is read first. For that moment none of its buttons listens, and no key gets there. */
const listens = (page: Page) => expect(page.locator('dialog[open] [inert]')).toHaveCount(0)

/**
 * How much of the ring around what has the focus can be made out: for each pixel of the way around it, how many stand out against what is there
 * without the focus. The ring is two pixels thick. Measured in two pictures, because a ring that the edge of a card cuts off, or that is
 * blue on blue, is there for every other way of asking.
 */
async function ringSeen(page: Page): Promise<number> {
  const at = await page.evaluateHandle(() => document.activeElement as HTMLElement)
  const box = await at.evaluate((e) => e.getBoundingClientRect().toJSON() as DOMRect)
  const { width, height } = page.viewportSize()!
  const [x, y] = [Math.max(0, box.x - 8), Math.max(0, box.y - 8)]
  const clip = { x, y, width: Math.min(width, box.x + box.width + 8) - x, height: Math.min(height, box.y + box.height + 8) - y }
  const look = async () => (await page.screenshot({ clip })).toString('base64')
  const here = await look()
  await at.evaluate((e) => e.blur())
  const nowhere = await look()
  await at.evaluate((e) => e.focus({ preventScroll: true }))
  const strong = await page.evaluate(
    async (pictures) => {
      const [a, b] = await Promise.all(
        pictures.map(async (p) => {
          const image = await createImageBitmap(new Blob([Uint8Array.from(atob(p), (c) => c.charCodeAt(0))]))
          const brush = new OffscreenCanvas(image.width, image.height).getContext('2d')!
          brush.drawImage(image, 0, 0)
          const { data } = brush.getImageData(0, 0, image.width, image.height)
          const part = (v: number) => (v <= 10 ? v / 3294.6 : ((v / 255 + 0.055) / 1.055) ** 2.4)
          return Array.from({ length: data.length / 4 }, (_, i) => 0.05 + 0.2126 * part(data[i * 4]!) + 0.7152 * part(data[i * 4 + 1]!) + 0.0722 * part(data[i * 4 + 2]!))
        }),
      )
      return a!.filter((light, i) => Math.max(light, b![i]!) / Math.min(light, b![i]!) >= 3).length
    },
    [here, nowhere],
  )
  return strong / (2 * (box.width + box.height))
}

test('the guard rings a flat and the flat answers, both with the keyboard alone', async ({ as }) => {
  const guard = await as('guard')
  const resident = await as('resident')
  await resident.open('/resident')
  await guard.open('/guard')
  const g = guard.page
  await choose(g, /^Delivery$/)
  // A new page is told by its heading.
  await expect(g.getByRole('heading', { level: 1, name: 'Delivery' })).toBeFocused()
  await expect(g).toHaveTitle(/^Delivery · /)
  await choose(g, /^Zomato$/, 'Space')
  // The towers are one stop for the Tab key and so are the windows. The arrows go on from there.
  await walk(g, /^A$/)
  await walk(g, /^B$/, 'ArrowRight', 3)
  await g.keyboard.press('Tab')
  await walk(g, /^B-90\d,/, 'ArrowDown', 14)
  await walk(g, /^B-904,/, 'ArrowRight', 3)
  await g.keyboard.press('Enter')
  await choose(g, /^Ring B-904/)

  const ring = resident.page.getByRole('dialog', { name: 'Someone is at the gate' })
  await expect(ring).toBeVisible()
  await listens(resident.page)
  await choose(resident.page, /^Let in$/)
  const verdict = g.getByRole('dialog', { name: 'Let in' })
  // No key answers it that was meant for the page below. After a moment to read it, it is the next stop.
  await expect(verdict.getByRole('button', { name: 'Open the gate' })).toBeEnabled()
  await choose(g, /^Open the gate$/)
  await expect(verdict).toBeHidden()
  await expect(ring).toBeHidden()
  expect(await focused(g), 'the focus is lost after the answer').not.toBe('')
})

test('a resident reports a leak with the keyboard alone, and hears every question', async ({ as }) => {
  const { page, open } = await as('resident')
  await open('/resident')
  await choose(page, /^Complain$/)
  await expect(page.getByRole('heading', { name: 'Where is the problem?' })).toBeFocused()
  // The next question takes the focus as soon as it is there. Keys that are pressed before that go to the one that is leaving.
  const asks = (question: string) => expect(page.getByRole('group', { name: question })).toBeFocused()
  await choose(page, /^B-904/)
  await asks('What is it about?')
  await choose(page, /^Plumbing/)
  await asks('Plumbing')
  await choose(page, /leak/i)
  await asks('Add a photo and send')
  await choose(page, /^Send/)
  await expect(page.getByRole('heading', { level: 1, name: /^Complaint #\d+$/ })).toBeFocused()
})

test('a panel keeps the focus, and gives it back to what opened it', async ({ as }) => {
  const { page, open } = await as('admin')
  await open('/admin/team')
  // From the top of the page past the whole menu.
  await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: 'Go to the page' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { level: 1, name: 'Team' })).toBeFocused()
  await choose(page, /^Add/)
  const panel = page.getByRole('dialog', { name: 'Add someone to the team' })
  await expect(panel).toBeVisible()
  for (let i = 0; i < 25; i++) {
    await page.keyboard.press('Tab')
    expect(await page.evaluate(() => document.activeElement === document.body || Boolean(document.activeElement!.closest('dialog[open]'))), 'the focus has left the panel').toBe(true)
  }
  await page.keyboard.press('Escape')
  await expect(panel).toBeHidden()
  expect(await focused(page)).toMatch(/^Add/)
})

test('whoever goes by keyboard can see where they are: on blue, in an alarm, at the edge of a card, at the end of a strip', async ({ as }) => {
  const guard = await as('guard')
  const resident = await as('resident')
  await guard.open('/guard')
  await walk(guard.page, /Inside/)
  expect(await ringSeen(guard.page), 'on the blue of the post').toBeGreaterThan(0.9)

  const { id } = await resident.call<{ id: string }>('care.raiseSos', { kind: 'medical' })
  await expect(guard.page.getByRole('dialog', { name: 'SOS' })).toBeVisible()
  await listens(guard.page)
  await walk(guard.page, /^I am going$/)
  expect(await ringSeen(guard.page), 'on the red of an alarm').toBeGreaterThan(0.9)
  await guard.call('care.resolveSos', { alertId: id, outcome: 'Person is safe' })

  await resident.open('/resident/bills')
  await walk(resident.page, /^Where the money goes/)
  expect(await ringSeen(resident.page), 'around the only row of a card').toBeGreaterThan(0.9)

  const office = await as('hq', 'phone')
  await office.open('/hq')
  const chips = office.page.getByRole('group', { name: 'What the windows show' }).getByRole('button')
  await expect(chips.last()).not.toBeInViewport({ ratio: 0.9 })
  await walk(office.page, new RegExp(`^${await chips.last().innerText()}$`))
  await expect(chips.last()).toBeInViewport({ ratio: 1 })
  expect(await ringSeen(office.page), 'around the last of a strip').toBeGreaterThan(0.9)

  // By day the crew on duty need more room than this window has, at night they do not. Their last one can be seen either way.
  const { page, open } = await as('supervisor', 'desk')
  await page.setViewportSize({ width: 1100, height: 800 })
  await open('/supervisor')
  const last = page.getByRole('list', { name: 'On duty now' }).getByRole('button').last()
  await walk(page, new RegExp(`^${(await last.innerText()).replace(/\s+/g, ' ')}$`), 'Tab', 90)
  await expect(last).toBeInViewport({ ratio: 1 })
  expect(await ringSeen(page), 'around the last of the crew').toBeGreaterThan(0.9)
})
