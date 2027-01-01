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
